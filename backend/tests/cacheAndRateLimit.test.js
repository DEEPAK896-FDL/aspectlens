const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../src/app');
const { createCacheService, buildAnalyticsKey } = require('../src/services/cacheService');
const { createFakeCache } = require('./helpers/fakeCache');
const Feedback = require('../src/models/Feedback');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

beforeEach(async () => {
  await Feedback.deleteMany({});
});

describe('cacheService', () => {
  it('builds analytics keys in the expected format', () => {
    expect(
      buildAnalyticsKey({ userId: 'u1', product: 'App', category: 'UI', type: 'heatmap' })
    ).toBe('analytics:u1:App:UI:heatmap');

    expect(
      buildAnalyticsKey({ userId: 'u1', type: 'summary' })
    ).toBe('analytics:u1:all:all:summary');
  });

  it('gets/sets JSON with 300s default TTL and deletes by prefix using SCAN', async () => {
    const fakeCache = createFakeCache();
    const cacheService = createCacheService(fakeCache);

    await cacheService.setJson('analytics:u1:all:all:heatmap', { ok: true });
    await cacheService.setJson('analytics:u1:App:UI:summary', { summary: 'hi' });
    await cacheService.setJson('analytics:u2:all:all:heatmap', { other: true });

    expect(fakeCache.expiries.get('analytics:u1:all:all:heatmap')).toBe(300);
    expect(await cacheService.getJson('analytics:u1:all:all:heatmap')).toEqual({ ok: true });

    const deleted = await cacheService.delByPrefix('u1');
    expect(deleted).toBe(2);
    expect(await cacheService.getJson('analytics:u1:all:all:heatmap')).toBeNull();
    expect(await cacheService.getJson('analytics:u1:App:UI:summary')).toBeNull();
    expect(await cacheService.getJson('analytics:u2:all:all:heatmap')).toEqual({ other: true });
  });

  it('fails open on Redis errors and invalid JSON', async () => {
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const brokenCache = {
      get: jest.fn().mockRejectedValue(new Error('timeout')),
      set: jest.fn().mockRejectedValue(new Error('timeout')),
      scan: jest.fn().mockRejectedValue(new Error('timeout')),
      del: jest.fn(),
    };
    const cacheService = createCacheService(brokenCache);

    expect(await cacheService.getJson('k')).toBeNull();
    expect(await cacheService.setJson('k', { a: 1 })).toBe(false);
    expect(await cacheService.delByPrefix('u1')).toBe(0);
    errSpy.mockRestore();
  });
});

describe('rateLimit middleware & feedback cache invalidation', () => {
  const userId = new mongoose.Types.ObjectId().toString();
  const token = jwt.sign({ id: userId, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });

  it('enforces 10 AI calls/min/user with 429 and Retry-After on 11th call', async () => {
    const fakeCache = createFakeCache();
    const app = createApp({ cache: fakeCache });

    for (let i = 0; i < 10; i += 1) {
      const res = await request(app)
        .post('/api/feedback')
        .set('Authorization', `Bearer ${token}`)
        .send({ product: 'App', category: 'UI', text: `Feedback ${i}` });
      expect(res.status).toBe(201);
    }

    const blocked = await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${token}`)
      .send({ product: 'App', category: 'UI', text: 'Feedback 11' });

    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect(blocked.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('fails open when Redis is down during rate limiting', async () => {
    const app = createApp(); // default noop cache -> incr returns null
    const res = await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${token}`)
      .send({ product: 'App', category: 'UI', text: 'Works without Redis' });

    expect(res.status).toBe(201);
  });

  it('invalidates user analytics cache on feedback create, update, and delete', async () => {
    const fakeCache = createFakeCache();
    const cacheService = createCacheService(fakeCache);
    const app = createApp({ cache: fakeCache });

    await cacheService.setJson(`analytics:${userId}:all:all:heatmap`, { cached: 1 });
    const createRes = await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${token}`)
      .send({ product: 'App', category: 'UI', text: 'Create clears cache' });
    expect(createRes.status).toBe(201);
    expect(await cacheService.getJson(`analytics:${userId}:all:all:heatmap`)).toBeNull();

    const id = createRes.body.feedback._id;

    await cacheService.setJson(`analytics:${userId}:App:UI:summary`, { cached: 2 });
    const updateRes = await request(app)
      .put(`/api/feedback/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Update clears cache' });
    expect(updateRes.status).toBe(200);
    expect(await cacheService.getJson(`analytics:${userId}:App:UI:summary`)).toBeNull();

    await cacheService.setJson(`analytics:${userId}:all:all:summary`, { cached: 3 });
    const deleteRes = await request(app)
      .delete(`/api/feedback/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleteRes.status).toBe(200);
    expect(await cacheService.getJson(`analytics:${userId}:all:all:summary`)).toBeNull();
  });
});
