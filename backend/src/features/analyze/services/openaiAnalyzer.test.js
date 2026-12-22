const { buildPrompt, MAX_PROMPT_SCHEMA_CHARS } = require('./openaiAnalyzer');

const analysis = { healthScore: 72, issues: [{}, {}], recommendations: [{}] };

describe('buildPrompt', () => {
  it('labels SQL input as SQL and fills in the local analysis', () => {
    const prompt = buildPrompt('CREATE TABLE users (id INT PRIMARY KEY);', analysis);
    expect(prompt).toContain('Analyze this SQL schema');
    expect(prompt).toContain('CREATE TABLE users');
    expect(prompt).toContain('Health Score: 72/100');
    expect(prompt).toContain('Issues: 2');
    expect(prompt).toContain('Recommendations: 1');
  });

  it('labels Prisma input as Prisma', () => {
    const prisma = 'model User {\n  id Int @id @default(autoincrement())\n  email String @unique\n}';
    const prompt = buildPrompt(prisma, analysis);
    expect(prompt).toContain('Analyze this Prisma schema');
    expect(prompt).toContain('Prisma Schema:');
    expect(prompt).not.toContain('SQL schema');
  });

  it('truncates very large schemas and says so', () => {
    const big = 'CREATE TABLE t (id INT PRIMARY KEY);\n'.repeat(5000);
    expect(big.length).toBeGreaterThan(MAX_PROMPT_SCHEMA_CHARS);
    const prompt = buildPrompt(big, analysis);
    expect(prompt).toContain('schema truncated');
    expect(prompt.length).toBeLessThan(MAX_PROMPT_SCHEMA_CHARS + 2000);
  });

  it('inserts dollar sequences from the schema literally', () => {
    const sql = "CREATE FUNCTION f() RETURNS text AS $$ SELECT '$&' || '$1' $$ LANGUAGE sql;\nCREATE TABLE t (id INT PRIMARY KEY);";
    const prompt = buildPrompt(sql, analysis);
    expect(prompt).toContain("SELECT '$&' || '$1'");
    expect(prompt).not.toContain('__SQL__');
  });
});
