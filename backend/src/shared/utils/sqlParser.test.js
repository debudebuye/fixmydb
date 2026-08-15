const { parseSQLSchema, parseCreateTable } = require('./sqlParser');

describe('parseSQLSchema', () => {
  it('parses a basic CREATE TABLE statement', () => {
    const sql = `CREATE TABLE users (
      id SERIAL PRIMARY KEY,
      email VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );`;

    const result = parseSQLSchema(sql);
    expect(result.tables).toHaveLength(1);
    expect(result.tables[0].name).toBe('users');
    expect(result.tables[0].columns).toHaveLength(3);
    expect(result.tables[0].primaryKeys).toEqual(['id']);
  });

  it('parses multiple CREATE TABLE statements', () => {
    const sql = `
      CREATE TABLE users (id SERIAL PRIMARY KEY, email VARCHAR(255));
      CREATE TABLE posts (id SERIAL PRIMARY KEY, user_id INTEGER, title VARCHAR(255));
    `;

    const result = parseSQLSchema(sql);
    expect(result.tables).toHaveLength(2);
    expect(result.tables[0].name).toBe('users');
    expect(result.tables[1].name).toBe('posts');
  });

  it('extracts foreign keys from REFERENCES inline', () => {
    const sql = `CREATE TABLE posts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id),
      title VARCHAR(255)
    );`;

    const result = parseSQLSchema(sql);
    expect(result.relationships).toHaveLength(1);
    expect(result.relationships[0]).toMatchObject({
      from: 'posts',
      fromColumn: 'user_id',
      to: 'users',
      toColumn: 'id',
    });
  });

  it('returns empty tables array for non-CREATE TABLE SQL', () => {
    const sql = `SELECT * FROM users;`;
    const result = parseSQLSchema(sql);
    expect(result.tables).toHaveLength(0);
    expect(result.relationships).toHaveLength(0);
  });

  it('strips leading comments before statements', () => {
    const sql = `-- This is a comment
    CREATE TABLE users (id SERIAL PRIMARY KEY);`;

    const result = parseSQLSchema(sql);
    expect(result.tables).toHaveLength(1);
  });

  it('parses multiple CREATE TABLEs on the same line', () => {
    const sql = `CREATE TABLE users (id SERIAL PRIMARY KEY, email VARCHAR(255) NOT NULL); CREATE TABLE posts (id SERIAL PRIMARY KEY, user_id INT, FOREIGN KEY (user_id) REFERENCES users(id));`;

    const result = parseSQLSchema(sql);
    expect(result.tables.map(t => t.name)).toEqual(['users', 'posts']);
    expect(result.relationships).toHaveLength(1);
    expect(result.relationships[0]).toMatchObject({
      from: 'posts',
      fromColumn: 'user_id',
      to: 'users',
      toColumn: 'id',
    });
  });

  it('handles block comments before and between statements', () => {
    const sql = `/* schema dump */
CREATE TABLE users (id SERIAL PRIMARY KEY, email VARCHAR(255));
-- comments between tables are fine too
CREATE TABLE posts (id SERIAL PRIMARY KEY, user_id INT, FOREIGN KEY (user_id) REFERENCES users(id));`;

    const result = parseSQLSchema(sql);
    expect(result.tables.map(t => t.name)).toEqual(['users', 'posts']);
    expect(result.relationships).toHaveLength(1);
  });

  it('handles trailing comments after a statement semicolon', () => {
    const sql = `CREATE TABLE users (id SERIAL PRIMARY KEY); -- users table
CREATE TABLE posts (id SERIAL PRIMARY KEY, user_id INT REFERENCES users(id)); -- posts table`;

    const result = parseSQLSchema(sql);
    expect(result.tables.map(t => t.name)).toEqual(['users', 'posts']);
    expect(result.relationships).toHaveLength(1);
  });

  it('does not split statements on semicolons inside string literals', () => {
    const sql = `CREATE TABLE t1 (id INT PRIMARY KEY, label VARCHAR(50) DEFAULT 'x;y');
CREATE TABLE t2 (id INT PRIMARY KEY, t1_id INT REFERENCES t1(id));`;

    const result = parseSQLSchema(sql);
    expect(result.tables.map(t => t.name)).toEqual(['t1', 't2']);
    expect(result.relationships).toHaveLength(1);
  });

  it('handles quoted table references', () => {
    const sql = `CREATE TABLE "Users" (id SERIAL PRIMARY KEY);
CREATE TABLE posts (id SERIAL PRIMARY KEY, "userId" INT REFERENCES "Users"(id));`;

    const result = parseSQLSchema(sql);
    expect(result.tables.map(t => t.name)).toEqual(['Users', 'posts']);
    expect(result.relationships).toHaveLength(1);
    expect(result.relationships[0]).toMatchObject({ to: 'Users' });
  });
});

describe('parseCreateTable', () => {
  it('returns null for invalid SQL', () => {
    const result = parseCreateTable('INVALID SQL');
    expect(result).toBeNull();
  });

  it('handles IF NOT EXISTS', () => {
    const result = parseCreateTable('CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY);');
    expect(result).not.toBeNull();
    if (result) {
      expect(result.name).toBe('users');
    }
  });
});
