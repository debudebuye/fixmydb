/**
 * Parse a Prisma schema (.prisma) into FixMyDB's internal schema format
 * ({ tables, relationships }) so the existing analysis pipeline can consume it.
 *
 * The library @loancrate/prisma-schema-parser produces a statically typed AST
 * based on Prisma's official PEG grammar. We walk that AST and emit the exact
 * same shape that shared/utils/sqlParser.js produces for CREATE TABLE SQL.
 */
const { parsePrismaSchema } = require('@loancrate/prisma-schema-parser');

const SCALAR_TYPES = new Set([
  'String', 'Int', 'BigInt', 'Float', 'Decimal', 'Boolean', 'DateTime', 'Json', 'Bytes',
]);

const SCALAR_DEFAULTS = {
  String: 'TEXT',
  Int: 'INTEGER',
  BigInt: 'BIGINT',
  Float: 'DOUBLE PRECISION',
  Decimal: 'DECIMAL',
  Boolean: 'BOOLEAN',
  DateTime: 'TIMESTAMP',
  Json: 'JSONB',
  Bytes: 'BYTEA',
};

const DB_NATIVE_TYPES = {
  VarChar: 'VARCHAR',
  Char: 'CHAR',
  Text: 'TEXT',
  SmallInt: 'SMALLINT',
  Integer: 'INTEGER',
  BigInt: 'BIGINT',
  Oid: 'OID',
  Real: 'REAL',
  DoublePrecision: 'DOUBLE PRECISION',
  Decimal: 'DECIMAL',
  Money: 'MONEY',
  Boolean: 'BOOLEAN',
  Timestamp: 'TIMESTAMP',
  Timestamptz: 'TIMESTAMPTZ',
  Date: 'DATE',
  Time: 'TIME',
  Timetz: 'TIMETZ',
  Json: 'JSON',
  JsonB: 'JSONB',
  ByteA: 'BYTEA',
  Uuid: 'UUID',
  Xml: 'XML',
  Inet: 'INET',
  Citext: 'CITEXT',
  Bit: 'BIT',
  VarBit: 'VARBIT',
};

// Native types that carry a numeric length/scale argument, mapped from the
// db.* attribute name to how its numeric args are interpreted.
const NATIVE_LENGTH_TYPES = new Set(['VarChar', 'Char', 'Timestamp', 'Bit']);
const NATIVE_PRECISION_TYPES = new Set(['Decimal']);

function isPrismaSchema(text) {
  if (!text || typeof text !== 'string') return false;
  if (!text.trim()) return false;
  // Raw SQL should never be treated as a Prisma schema.
  if (/CREATE\s+TABLE/i.test(text)) return false;
  if (/CREATE\s+TYPE/i.test(text)) return false;
  return /\bdatasource\b/.test(text)
    || /\bgenerator\b/.test(text)
    || /^\s*model\s+[A-Za-z_][A-Za-z0-9_]*\s*\{/m.test(text)
    || /^\s*enum\s+[A-Za-z_][A-Za-z0-9_]*\s*\{/m.test(text)
    || /^\s*view\s+[A-Za-z_][A-Za-z0-9_]*\s*\{/m.test(text);
}

function parsePrismaSchemaToSchema(text) {
  const ast = parsePrismaSchema(text);
  const declarations = ast && Array.isArray(ast.declarations) ? ast.declarations : [];

  const enums = {};
  for (const decl of declarations) {
    if (decl.kind === 'enum') {
      enums[decl.name.value] = (decl.members || [])
        .filter(m => m.kind === 'enumValue' && m.name)
        .map(m => m.name.value);
    }
  }

  const raws = [];
  for (const decl of declarations) {
    if (decl.kind === 'model') raws.push(buildRawModel(decl, enums));
  }

  const modelLookup = {};
  for (const raw of raws) modelLookup[raw.modelName] = raw;

  for (const raw of raws) {
    for (const rel of raw.relations) {
      const target = modelLookup[rel.model];
      if (!target) continue;
      const pkField = Object.keys(target.columnMap).find(
        f => target.table.primaryKeys.includes(target.columnMap[f])
      );
      for (let i = 0; i < rel.fields.length; i++) {
        const fkField = rel.fields[i];
        const refField = rel.references[i] || pkField || 'id';
        const fkColumn = raw.columnMap[fkField] || fkField;
        const refColumn = target.columnMap[refField] || refField;
        raw.table.foreignKeys.push({
          column: fkColumn,
          references: { table: target.table.name, column: refColumn },
        });
      }
    }
  }

  const tables = raws.map(r => r.table);
  const relationships = [];
  for (const table of tables) {
    for (const fk of table.foreignKeys) {
      relationships.push({
        from: table.name,
        fromColumn: fk.column,
        to: fk.references.table,
        toColumn: fk.references.column,
        type: 'FOREIGN KEY',
      });
    }
  }

  return { tables, relationships };
}

function buildRawModel(model, enums) {
  const modelName = model.name.value;
  const table = {
    name: modelName,
    columns: [],
    primaryKeys: [],
    foreignKeys: [],
    indexes: [],
    checks: [],
    constraints: [],
  };
  const columnMap = {};
  const relations = [];
  const declaredFields = new Set(
    model.members.filter(m => m.kind === 'field' && m.name).map(m => m.name.value)
  );

  const upsertColumn = (column) => {
    const existing = table.columns.find(c => c.name === column.name);
    if (existing) {
      Object.assign(existing, column);
    } else {
      table.columns.push(column);
    }
    return table.columns.find(c => c.name === column.name);
  };

  for (const member of model.members) {
    if (member.kind !== 'field') continue;

    const fieldName = member.name.value;
    const type = unwrapFieldType(member.type);
    const info = analyzeFieldAttributes(member.attributes || []);
    const mappedName = info.map || fieldName;
    columnMap[fieldName] = mappedName;

    if (info.relation && type.name && !SCALAR_TYPES.has(type.name)) {
      // Owning side of a relation: the relation field itself is not a column,
      // but the scalar FK columns it references may need to be materialized.
      relations.push({
        model: type.name,
        fields: info.relation.fields,
        references: info.relation.references,
      });
      for (const field of info.relation.fields) {
        if (!declaredFields.has(field)) {
          const fkName = field;
          columnMap[fkName] = fkName;
          upsertColumn({
            name: fkName,
            type: 'INTEGER',
            nullable: type.optional,
            default: null,
            isPrimary: false,
            isUnique: false,
            references: null,
            check: null,
            enumValues: null,
          });
        }
      }
      continue;
    }

    const isEnum = Object.prototype.hasOwnProperty.call(enums, type.name);
    const isScalar = SCALAR_TYPES.has(type.name);

    // Virtual back-relations (e.g. `posts Post[]`) or unknown types are not
    // database columns.
    if (!isEnum && !isScalar) continue;

    const resolved = resolveColumnType(type.name, info, enums);

    const column = {
      name: mappedName,
      type: resolved.type,
      nullable: type.optional,
      default: info.default,
      isPrimary: info.isPrimary,
      isUnique: info.isUnique,
      references: null,
      check: resolved.check,
      enumValues: resolved.enumValues,
      length: resolved.length,
      scale: resolved.scale,
    };

    if (info.isPrimary) table.primaryKeys.push(mappedName);
    if (info.isUnique) {
      table.constraints.push({ type: 'unique', columns: [mappedName], sql: `UNIQUE (${mappedName})` });
    }
    upsertColumn(column);

    if (resolved.check) {
      table.checks.push(resolved.check);
      table.constraints.push({ type: 'check', sql: resolved.check });
    }
  }

  applyBlockAttributes(model.members, columnMap, table);

  // De-duplicate keys/arrays built from multiple attribute passes.
  table.primaryKeys = [...new Set(table.primaryKeys)];

  return { table, columnMap, relations, modelName };
}

function unwrapFieldType(t) {
  let name = null;
  let optional = false;
  let cur = t;
  while (cur && (cur.kind === 'optional' || cur.kind === 'list')) {
    if (cur.kind === 'optional') optional = true;
    cur = cur.type;
  }
  if (cur && cur.kind === 'typeId') name = cur.name.value;
  return { name, optional };
}

function analyzeFieldAttributes(attributes) {
  const result = {
    isPrimary: false,
    isUnique: false,
    default: null,
    map: null,
    relation: null,
    native: null,
    nativeArgs: [],
  };
  for (const attr of attributes) {
    const path = (attr.path && attr.path.value) || [];
    const key = path.join('.');
    const args = attr.args || [];
    if (key === 'id') {
      result.isPrimary = true;
    } else if (key === 'unique') {
      result.isUnique = true;
    } else if (key === 'default') {
      if (args[0]) result.default = parseDefaultArg(args[0]);
    } else if (key === 'map') {
      if (args[0] && args[0].kind === 'literal') result.map = String(args[0].value);
    } else if (key === 'relation') {
      result.relation = parseRelationArgs(args);
    } else if (key.startsWith('db.')) {
      result.native = key.slice(3);
      result.nativeArgs = args.map(parseLiteralArgValue).filter(v => v !== null);
    }
  }
  return result;
}

function parseRelationArgs(args) {
  const out = { fields: [], references: [] };
  for (const arg of args) {
    if (arg.kind !== 'namedArgument') continue;
    const name = arg.name && arg.name.value;
    if (name === 'fields') out.fields = pathsFromExpression(arg.expression);
    else if (name === 'references') out.references = pathsFromExpression(arg.expression);
  }
  return out;
}

function pathsFromExpression(expr) {
  if (!expr || expr.kind !== 'array') return [];
  return (expr.items || [])
    .map(item => (item && item.kind === 'path' ? item.value.join('.') : null))
    .filter(Boolean);
}

function parseLiteralArgValue(arg) {
  if (!arg || arg.kind !== 'literal') return null;
  const v = arg.value;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return v;
  return null;
}

function parseDefaultArg(arg) {
  if (arg.kind === 'literal') {
    if (typeof arg.value === 'string') return `'${String(arg.value).replace(/'/g, "''")}'`;
    if (typeof arg.value === 'boolean') return arg.value ? 'TRUE' : 'FALSE';
    return String(arg.value);
  }
  if (arg.kind === 'functionCall') {
    const fn = (arg.path && arg.path.value || []).join('.');
    if (fn === 'autoincrement' || fn === 'uuid' || fn === 'cuid' || fn === 'ulid' || fn === 'nanoid') {
      // Sequence / app-generated defaults are handled implicitly (SERIAL for PKs).
      return null;
    }
    if (fn === 'now') return 'CURRENT_TIMESTAMP';
    if (fn === 'dbgenerated') {
      const inner = arg.args && arg.args[0];
      return inner && inner.kind === 'literal' ? String(inner.value) : null;
    }
    return null;
  }
  if (arg.kind === 'path') {
    // Enum literal default, e.g. @default(USER)
    return `'${(arg.value || []).join('.')}'`;
  }
  return null;
}

function resolveColumnType(typeName, info, enums) {
  const resolved = { type: 'UNKNOWN', length: undefined, scale: undefined, enumValues: null, check: null };

  if (Object.prototype.hasOwnProperty.call(enums, typeName)) {
    resolved.type = 'ENUM';
    resolved.enumValues = enums[typeName];
    return resolved;
  }

  if (info.native) {
    const nativeType = DB_NATIVE_TYPES[info.native] || null;
    if (nativeType) {
      resolved.type = nativeType;
      const nums = info.nativeArgs.filter(v => typeof v === 'number');
      if (NATIVE_LENGTH_TYPES.has(info.native) && nums.length > 0) {
        resolved.length = nums[0];
      }
      if (NATIVE_PRECISION_TYPES.has(info.native)) {
        if (nums.length >= 1) resolved.length = nums[0];
        if (nums.length >= 2) resolved.scale = nums[1];
      }
      if (info.native === 'Check') {
        const checkArg = info.nativeArgs.find(v => typeof v === 'string');
        if (checkArg) resolved.check = `CHECK (${checkArg})`;
      }
      return resolved;
    }
  }

  resolved.type = SCALAR_DEFAULTS[typeName] || typeName;
  return resolved;
}

function applyBlockAttributes(members, columnMap, table) {
  for (const member of members) {
    if (member.kind !== 'blockAttribute') continue;
    const path = (member.path && member.path.value) || [];
    const key = path.join('.');
    const args = member.args || [];

    if (key === 'map') {
      const a = args[0];
      if (a && a.kind === 'literal') table.name = String(a.value);
    } else if (key === 'id') {
      const cols = pathsFromExpression(args[0]).map(c => columnMap[c] || c);
      for (const col of cols) {
        table.primaryKeys.push(col);
        const found = table.columns.find(c => c.name === col);
        if (found) found.isPrimary = true;
      }
    } else if (key === 'unique') {
      const cols = pathsFromExpression(args[0]).map(c => columnMap[c] || c);
      if (cols.length > 0) {
        if (cols.length === 1) {
          const found = table.columns.find(c => c.name === cols[0]);
          if (found) found.isUnique = true;
        }
        table.constraints.push({ type: 'unique', columns: cols, sql: `UNIQUE (${cols.join(', ')})` });
      }
    } else if (key === 'index') {
      const cols = pathsFromExpression(args[0]).map(c => columnMap[c] || c);
      if (cols.length > 0) {
        table.indexes.push({ columns: cols, type: 'INDEX' });
      }
    }
  }
}

module.exports = { isPrismaSchema, parsePrismaSchema: parsePrismaSchemaToSchema };