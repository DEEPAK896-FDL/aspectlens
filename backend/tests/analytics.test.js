const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../src/app');
const { AIServiceError } = require('../src/services/aiService');
const { shapeHeatmapRows, shapeSentimentBreakdown } = require('../src/services/analyticsService');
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

afterEach(() => {
  jest.restoreAllMocks();
});

describe('analyticsService pure shaping helpers', () => {
  it('shapes and sorts aspect heatmap rows by total desc', () => {
    const aggRows = [
      { _id: { aspect: 'ui', sentiment: 'positive' }, count: 2 },
      { _id: { aspect: 'ui', sentiment: 'negative' }, count: 1 },
      { _id: { aspect: 'speed', sentiment: 'negative' }, count: 5 },
      { _id: { aspect: 'speed', sentiment: 'neutral' }, count: 1 },
    ];

    expect(shapeHeatmapRows(aggRows)).toEqual([
      { aspect: 'speed', positive: 0, neutral: 1, negative: 5, total: 6 },
      { aspect: 'ui', positive: 2, neutral: 0, negative: 1, total: 3 },
    ]);
  });

  it('shapes sentiment breakdown counts with zero defaults', () => {
    const rows = [
      { _id: 'positive', count: 4 },
      { _id: 'negative', count: 2 },
    ];
    expect(shapeSentimentBreakdown(rows)).toEqual({
      positive: 4,
      neutral: 0,
      negative: 2,
    });
  });
});

describe('Analytics API (/api/analytics)', () => {
  const userAId = new mongoose.Types.ObjectId().toString();
  const userBId = new mongoose.Types.ObjectId().toString();
  const tokenA = jwt.sign({ id: userAId, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const tokenB = jwt.sign({ id: userBId, role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });

  it('requires authentication on heatmap and summary endpoints', async () => {
    const app = createApp({ cache: createFakeCache() });
    expect((await request(app).get('/api/analytics/heatmap')).status).toBe(401);
    expect((await request(app).get('/api/analytics/summary')).status).toBe(401);
  });

  it('caches heatmap on second call, invalidates on feedback create, and isolates users', async () => {
    const fakeCache = createFakeCache();
    const fakeAi = {
      analyzeFeedback: jest.fn().mockResolvedValue({
        sentiment: 'positive',
        aspects: [{ aspect: 'display', sentiment: 'positive' }],
        issue: '',
      }),
    };
    const app = createApp({ ai: fakeAi, cache: fakeCache });

    await Feedback.create([
      {
        userId: new mongoose.Types.ObjectId(userAId),
        product: 'Phone X',
        category: 'Hardware',
        text: 'Battery drains fast',
        status: 'analyzed',
        sentiment: 'negative',
        aspects: [{ aspect: 'battery', sentiment: 'negative' }],
        issue: 'Fast battery drain',
      },
      {
        userId: new mongoose.Types.ObjectId(userAId),
        product: 'Phone X',
        category: 'Hardware',
        text: 'Pending item ignored',
        status: 'pending_analysis',
        sentiment: 'positive',
        aspects: [{ aspect: 'camera', sentiment: 'positive' }],
      },
      {
        userId: new mongoose.Types.ObjectId(userBId),
        product: 'Phone X',
        category: 'Hardware',
        text: 'User B camera is awesome',
        status: 'analyzed',
        sentiment: 'positive',
        aspects: [{ aspect: 'camera', sentiment: 'positive' }],
      },
    ]);

    const aggregateSpy = jest.spyOn(Feedback, 'aggregate');

    // First call for User A -> cache miss, runs Mongo aggregation
    const resA1 = await request(app)
      .get('/api/analytics/heatmap?product=Phone+X&category=Hardware')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(resA1.status).toBe(200);
    expect(resA1.body).toEqual({
      aspects: [{ aspect: 'battery', positive: 0, neutral: 0, negative: 1, total: 1 }],
      sentimentBreakdown: { positive: 0, neutral: 0, negative: 1 },
    });
    expect(aggregateSpy).toHaveBeenCalledTimes(2);

    // Second call for User A -> cache hit, no additional aggregate calls
    const resA2 = await request(app)
      .get('/api/analytics/heatmap?product=Phone+X&category=Hardware')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(resA2.status).toBe(200);
    expect(resA2.body).toEqual(resA1.body);
    expect(aggregateSpy).toHaveBeenCalledTimes(2);

    // User B never receives User A's cached heatmap
    const resB = await request(app)
      .get('/api/analytics/heatmap?product=Phone+X&category=Hardware')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(resB.status).toBe(200);
    expect(resB.body).toEqual({
      aspects: [{ aspect: 'camera', positive: 1, neutral: 0, negative: 0, total: 1 }],
      sentimentBreakdown: { positive: 1, neutral: 0, negative: 0 },
    });
    expect(aggregateSpy).toHaveBeenCalledTimes(4);

    // Creating feedback for User A invalidates User A's heatmap cache
    const createRes = await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ product: 'Phone X', category: 'Hardware', text: 'Bright display!' });
    expect(createRes.status).toBe(201);

    const resA3 = await request(app)
      .get('/api/analytics/heatmap?product=Phone+X&category=Hardware')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(resA3.status).toBe(200);
    expect(resA3.body.aspects).toHaveLength(2);
    expect(resA3.body.sentimentBreakdown).toEqual({ positive: 1, neutral: 0, negative: 1 });
    expect(aggregateSpy).toHaveBeenCalledTimes(6);
  });

  it('GET /api/analytics/summary summarizes latest 30 issues and caches result', async () => {
    const fakeCache = createFakeCache();
    const fakeAi = {
      summarizeIssues: jest.fn().mockResolvedValue({
        summary: 'Main issues center on login timeouts.',
        topIssues: ['Login timeout'],
      }),
    };

    await Feedback.create([
      {
        userId: new mongoose.Types.ObjectId(userAId),
        product: 'Laptop Pro',
        category: 'Software',
        text: 'Login timed out',
        status: 'analyzed',
        sentiment: 'negative',
        aspects: [{ aspect: 'support', sentiment: 'negative' }],
        issue: 'Login timeout',
      },
      {
        userId: new mongoose.Types.ObjectId(userAId),
        product: 'Laptop Pro',
        category: 'Software',
        text: 'Export was slow',
        status: 'analyzed',
        sentiment: 'negative',
        aspects: [{ aspect: 'speed', sentiment: 'negative' }],
        issue: 'Slow export',
      },
    ]);

    const app = createApp({ ai: fakeAi, cache: fakeCache });

    const res1 = await request(app)
      .get('/api/analytics/summary')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res1.status).toBe(200);
    expect(res1.body.summary).toBe('Main issues center on login timeouts.');
    expect(res1.body.topIssues).toEqual(['Login timeout']);
    expect(res1.body.issueCount).toBe(2);
    expect(fakeAi.summarizeIssues).toHaveBeenCalledTimes(1);

    // Second request hits cache
    const res2 = await request(app)
      .get('/api/analytics/summary')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res2.status).toBe(200);
    expect(fakeAi.summarizeIssues).toHaveBeenCalledTimes(1);
  });

  it('GET /api/analytics/summary returns 503 AI_UNAVAILABLE on AI failure', async () => {
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const failingAi = {
      summarizeIssues: jest.fn().mockRejectedValue(new AIServiceError('Gemini down')),
    };

    const app = createApp({ ai: failingAi, cache: createFakeCache() });
    const res = await request(app)
      .get('/api/analytics/summary')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_UNAVAILABLE');
    errSpy.mockRestore();
  });
});
