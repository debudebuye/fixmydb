const express = require('express');
const request = require('supertest');
const historyRoutes = require('./routes');

const app = express();
app.use(express.json());
app.use('/api/history', historyRoutes);

const DEVICE_A = '11111111-1111-4111-8111-111111111111';
const DEVICE_B = '22222222-2222-4222-8222-222222222222';

describe('history routes', () => {
  const sampleEntry = {
    healthScore: 85,
    tablesFound: 3,
    issuesCount: 2,
    recommendationsCount: 4,
    sqlPreview: 'CREATE TABLE users (id SERIAL PRIMARY KEY);',
    dialect: 'postgresql',
  };

  it('rejects requests without an X-Device-Id header', async () => {
    const res = await request(app).get('/api/history');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('DEVICE_ID_REQUIRED');
  });

  it('rejects a malformed X-Device-Id header', async () => {
    const res = await request(app).get('/api/history').set('X-Device-Id', 'bad id!');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('DEVICE_ID_REQUIRED');
  });

  it('GET /api/history returns paginated list', async () => {
    const res = await request(app).get('/api/history').set('X-Device-Id', DEVICE_A);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.meta.pagination).toBeDefined();
    expect(res.body.meta.pagination.page).toBe(1);
    expect(res.body.meta.pagination.limit).toBe(20);
  });

  it('POST /api/history saves a new entry', async () => {
    const res = await request(app)
      .post('/api/history')
      .set('X-Device-Id', DEVICE_A)
      .send(sampleEntry);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.timestamp).toBeDefined();
    expect(res.body.data.healthScore).toBe(85);
    expect(res.body.data.deviceId).toBeUndefined();
  });

  it('POST /api/history accepts empty body (all fields optional)', async () => {
    const res = await request(app)
      .post('/api/history')
      .set('X-Device-Id', DEVICE_A)
      .send({});
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
  });

  it('does not show one device\'s entries to another device', async () => {
    const saved = await request(app)
      .post('/api/history')
      .set('X-Device-Id', DEVICE_A)
      .send(sampleEntry);
    const id = saved.body.data.id;

    const ownList = await request(app).get('/api/history').set('X-Device-Id', DEVICE_A);
    expect(ownList.body.data.some(e => e.id === id)).toBe(true);

    const otherList = await request(app).get('/api/history').set('X-Device-Id', DEVICE_B);
    expect(otherList.body.data.some(e => e.id === id)).toBe(false);

    const otherGet = await request(app).get(`/api/history/${id}`).set('X-Device-Id', DEVICE_B);
    expect(otherGet.status).toBe(404);

    const ownGet = await request(app).get(`/api/history/${id}`).set('X-Device-Id', DEVICE_A);
    expect(ownGet.status).toBe(200);
    expect(ownGet.body.data.deviceId).toBeUndefined();
  });

  it('GET /api/history/:id returns 404 for nonexistent id', async () => {
    const res = await request(app)
      .get('/api/history/00000000-0000-0000-0000-000000000000')
      .set('X-Device-Id', DEVICE_A);
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('GET /api/history/:id validates UUID format', async () => {
    const res = await request(app)
      .get('/api/history/invalid-uuid')
      .set('X-Device-Id', DEVICE_A);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toContain('Invalid history ID');
  });

  it('DELETE /api/history clears only the calling device\'s entries', async () => {
    await request(app).post('/api/history').set('X-Device-Id', DEVICE_A).send(sampleEntry);
    await request(app).post('/api/history').set('X-Device-Id', DEVICE_B).send(sampleEntry);

    const res = await request(app).delete('/api/history').set('X-Device-Id', DEVICE_B);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const listB = await request(app).get('/api/history').set('X-Device-Id', DEVICE_B);
    expect(listB.body.data).toHaveLength(0);

    const listA = await request(app).get('/api/history').set('X-Device-Id', DEVICE_A);
    expect(listA.body.data.length).toBeGreaterThan(0);
  });
});
