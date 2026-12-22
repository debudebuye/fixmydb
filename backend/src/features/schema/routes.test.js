const express = require('express');
const request = require('supertest');
const schemaRoutes = require('./routes');

const app = express();
app.use('/api/schema', schemaRoutes);

describe('GET /api/schema/examples', () => {
  it('returns example schemas', async () => {
    const res = await request(app).get('/api/schema/examples');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(3);
  });

  it('each example has required fields', async () => {
    const res = await request(app).get('/api/schema/examples');
    for (const example of res.body.data) {
      expect(example).toHaveProperty('id');
      expect(example).toHaveProperty('name');
      expect(example).toHaveProperty('description');
      expect(example).toHaveProperty('sql');
      expect(typeof example.sql).toBe('string');
      expect(example.sql).toMatch(/CREATE TABLE|^\s*model \w+ \{/m);
    }
  });

  it('every example parses into at least one table', async () => {
    const { parseSQLSchema } = require('../../shared/utils/sqlParser');
    const { isPrismaSchema, parsePrismaSchema } = require('../../shared/utils/prismaParser');
    const res = await request(app).get('/api/schema/examples');
    for (const example of res.body.data) {
      const schema = isPrismaSchema(example.sql) ? parsePrismaSchema(example.sql) : parseSQLSchema(example.sql);
      expect(schema.tables.length, example.id).toBeGreaterThan(0);
    }
  });

  it('includes a Prisma example', async () => {
    const { isPrismaSchema } = require('../../shared/utils/prismaParser');
    const res = await request(app).get('/api/schema/examples');
    expect(res.body.data.some(e => isPrismaSchema(e.sql))).toBe(true);
  });
});
