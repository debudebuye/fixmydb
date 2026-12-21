const { parsePrismaSchema, isPrismaSchema } = require('./prismaParser');

describe('isPrismaSchema', () => {
  it('detects a schema with model blocks', () => {
    expect(isPrismaSchema('model User {\n  id Int @id\n}')).toBe(true);
  });

  it('detects a schema with datasource block only', () => {
    expect(isPrismaSchema('datasource db {\n  provider = "postgresql"\n}')).toBe(true);
  });

  it('detects a schema with enum blocks', () => {
    expect(isPrismaSchema('enum Role { USER ADMIN }')).toBe(true);
  });

  it('rejects raw SQL that contains CREATE TABLE', () => {
    expect(isPrismaSchema('CREATE TABLE users (id SERIAL PRIMARY KEY);')).toBe(false);
  });

  it('rejects non-prisma free text', () => {
    expect(isPrismaSchema('this is just a note')).toBe(false);
  });

  it('rejects empty input', () => {
    expect(isPrismaSchema('')).toBe(false);
    expect(isPrismaSchema(null)).toBe(false);
    expect(isPrismaSchema('   ')).toBe(false);
  });
});

describe('parsePrismaSchema', () => {
  it('parses a basic model with scalar fields', () => {
    const prisma = `
      model User {
        id        Int      @id @default(autoincrement())
        email     String   @unique
        name      String?
        age       Int
        balance   Decimal
        active    Boolean
        createdAt DateTime
      }
    `;
    const result = parsePrismaSchema(prisma);
    expect(result.tables).toHaveLength(1);
    const table = result.tables[0];
    expect(table.name).toBe('User');
    expect(table.columns).toHaveLength(7);
    expect(table.primaryKeys).toEqual(['id']);

    const id = table.columns.find(c => c.name === 'id');
    expect(id).toMatchObject({ type: 'INTEGER', isPrimary: true, nullable: false });

    const email = table.columns.find(c => c.name === 'email');
    expect(email.isUnique).toBe(true);

    const name = table.columns.find(c => c.name === 'name');
    expect(name.nullable).toBe(true);

    expect(table.columns.find(c => c.name === 'age').type).toBe('INTEGER');
    expect(table.columns.find(c => c.name === 'balance').type).toBe('DECIMAL');
    expect(table.columns.find(c => c.name === 'active').type).toBe('BOOLEAN');
    expect(table.columns.find(c => c.name === 'createdAt').type).toBe('TIMESTAMP');
  });

  it('maps @unique to both column flag and constraint', () => {
    const prisma = `
      model User {
        id    Int    @id
        email String @unique
      }
    `;
    const table = parsePrismaSchema(prisma).tables[0];
    const email = table.columns.find(c => c.name === 'email');
    expect(email.isUnique).toBe(true);
    expect(table.constraints).toEqual(
      expect.arrayContaining([{ type: 'unique', columns: ['email'], sql: 'UNIQUE (email)' }])
    );
  });

  it('parses composite primary keys via @@id', () => {
    const prisma = `
      model PostTag {
        postId Int
        tagId  Int
        @@id([postId, tagId])
      }
    `;
    const table = parsePrismaSchema(prisma).tables[0];
    expect(table.primaryKeys).toEqual(['postId', 'tagId']);
    expect(table.columns.find(c => c.name === 'postId').isPrimary).toBe(true);
    expect(table.columns.find(c => c.name === 'tagId').isPrimary).toBe(true);
  });

  it('parses composite unique and indexes', () => {
    const prisma = `
      model User {
        id        Int    @id
        firstName String
        lastName  String
        @@unique([firstName, lastName])
        @@index([lastName])
      }
    `;
    const table = parsePrismaSchema(prisma).tables[0];
    expect(table.constraints).toContainEqual({
      type: 'unique', columns: ['firstName', 'lastName'], sql: 'UNIQUE (firstName, lastName)',
    });
    expect(table.indexes).toEqual([{ columns: ['lastName'], type: 'INDEX' }]);
  });

  it('parses one-to-many relations into foreign keys and relationships', () => {
    const prisma = `
      model User {
        id    Int    @id
        posts Post[]
      }
      model Post {
        id       Int  @id
        author   User @relation(fields: [authorId], references: [id])
        authorId Int
      }
    `;
    const result = parsePrismaSchema(prisma);
    expect(result.tables).toHaveLength(2);
    expect(result.relationships).toHaveLength(1);
    expect(result.relationships[0]).toMatchObject({
      from: 'Post', fromColumn: 'authorId', to: 'User', toColumn: 'id', type: 'FOREIGN KEY',
    });
    const post = result.tables.find(t => t.name === 'Post');
    expect(post.foreignKeys).toContainEqual({
      column: 'authorId', references: { table: 'User', column: 'id' },
    });
  });

  it('parses one-to-one relations (unique FK column)', () => {
    const prisma = `
      model User {
        id      Int      @id
        profile Profile?
      }
      model Profile {
        id     Int  @id
        user   User @relation(fields: [userId], references: [id])
        userId Int  @unique
      }
    `;
    const result = parsePrismaSchema(prisma);
    expect(result.relationships).toHaveLength(1);
    const profile = result.tables.find(t => t.name === 'Profile');
    expect(profile.columns.find(c => c.name === 'userId').isUnique).toBe(true);
  });

  it('parses explicit many-to-many junction models', () => {
    const prisma = `
      model Post {
        id   Int  @id
        tags Tag[]
      }
      model Tag {
        id    Int    @id
        posts Post[]
      }
      model PostTag {
        postId Int
        tagId  Int
        post   Post @relation(fields: [postId], references: [id])
        tag    Tag  @relation(fields: [tagId], references: [id])
        @@id([postId, tagId])
      }
    `;
    const result = parsePrismaSchema(prisma);
    expect(result.tables).toHaveLength(3);
    expect(result.relationships).toHaveLength(2);
    expect(result.tables.find(t => t.name === 'PostTag').primaryKeys).toEqual(['postId', 'tagId']);
  });

  it('parses self-relations', () => {
    const prisma = `
      model Employee {
        id        Int        @id
        manager   Employee?  @relation("Team", fields: [managerId], references: [id])
        managerId Int?
        reports   Employee[] @relation("Team")
      }
    `;
    const result = parsePrismaSchema(prisma);
    expect(result.relationships).toHaveLength(1);
    expect(result.relationships[0]).toMatchObject({
      from: 'Employee', fromColumn: 'managerId', to: 'Employee', toColumn: 'id',
    });
  });

  it('parses enums into ENUM columns with enumValues', () => {
    const prisma = `
      enum Role {
        USER
        ADMIN
      }
      model User {
        id   Int  @id
        role Role
      }
    `;
    const table = parsePrismaSchema(prisma).tables[0];
    const role = table.columns.find(c => c.name === 'role');
    expect(role.type).toBe('ENUM');
    expect(role.enumValues).toEqual(['USER', 'ADMIN']);
  });

  it('applies @@map and @map to physical table and column names', () => {
    const prisma = `
      model User {
        id   Int    @id @map("user_id")
        name String
        @@map("users")
      }
    `;
    const table = parsePrismaSchema(prisma).tables[0];
    expect(table.name).toBe('users');
    expect(table.primaryKeys).toEqual(['user_id']);
    expect(table.columns.find(c => c.name === 'user_id')).toBeTruthy();
  });

  it('resolves relation references through @map of the target table', () => {
    const prisma = `
      model User {
        id    Int    @id
        posts Post[]
        @@map("users")
      }
      model Post {
        id       Int  @id
        author   User @relation(fields: [authorId], references: [id])
        authorId Int
      }
    `;
    const result = parsePrismaSchema(prisma);
    const post = result.tables.find(t => t.name === 'Post');
    expect(post.foreignKeys[0].references).toEqual({ table: 'users', column: 'id' });
  });

  it('applies @db.* native type overrides', () => {
    const prisma = `
      model Product {
        id    Int     @id
        sku   String  @db.VarChar(64)
        price Decimal @db.Decimal(10, 2)
        meta  Json?   @db.JsonB
        tag   String? @db.Uuid
      }
    `;
    const table = parsePrismaSchema(prisma).tables[0];
    const sku = table.columns.find(c => c.name === 'sku');
    expect(sku).toMatchObject({ type: 'VARCHAR', length: 64 });
    const price = table.columns.find(c => c.name === 'price');
    expect(price).toMatchObject({ type: 'DECIMAL', length: 10, scale: 2 });
    expect(table.columns.find(c => c.name === 'meta').type).toBe('JSONB');
    expect(table.columns.find(c => c.name === 'tag').type).toBe('UUID');
  });

  it('handles defaults for literals and functions', () => {
    const prisma = `
      model Widget {
        id        Int      @id @default(autoincrement())
        label     String   @default("none")
        count     Int      @default(0)
        active    Boolean  @default(true)
        createdAt DateTime @default(now())
        code      Int      @default(dbgenerated("gen_random_uuid()"))
      }
    `;
    const table = parsePrismaSchema(prisma).tables[0];
    const col = n => table.columns.find(c => c.name === n);
    // autoincrement / dbgenerated-with-arg are left to the database
    expect(col('id').default).toBeNull();
    expect(col('label').default).toBe("'none'");
    expect(col('count').default).toBe('0');
    expect(col('active').default).toBe('TRUE');
    expect(col('createdAt').default).toBe('CURRENT_TIMESTAMP');
    expect(col('code').default).toBe('gen_random_uuid()');
  });

  it('parses optional (?) and back-relation list fields without creating columns', () => {
    const prisma = `
      model Author {
        id    Int    @id
        books Book[]
      }
      model Book {
        id       Int     @id
        title    String
        authorId Int?
      }
    `;
    const result = parsePrismaSchema(prisma);
    const author = result.tables.find(t => t.name === 'Author');
    // back-relation `books Book[]` is virtual, not a column
    expect(author.columns).toHaveLength(1);
  });

  it('handles empty schema (no models)', () => {
    const prisma = `
      datasource db {
        provider = "postgresql"
        url      = env("DATABASE_URL")
      }
      generator client {
        provider = "prisma-client-js"
      }
    `;
    const result = parsePrismaSchema(prisma);
    expect(result.tables).toHaveLength(0);
    expect(result.relationships).toHaveLength(0);
  });

  it('throws a descriptive error for invalid Prisma syntax', () => {
    expect(() => parsePrismaSchema('model User { id Int @id')).toThrow();
  });

  it('skips view blocks', () => {
    const prisma = `
      view ActiveUsers {
        id Int
      }
      model User {
        id Int @id
      }
    `;
    const result = parsePrismaSchema(prisma);
    expect(result.tables).toHaveLength(1);
    expect(result.tables[0].name).toBe('User');
  });
});