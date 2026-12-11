const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../src/app');
const { AIServiceError } = require('../src/services/aiService');
const { createFakeCache } = require('./helpers/fakeCache');
const Feedback = require('../src/models/Feedback');

let mongoServer;
let fakeAi;
let fakeCache;
let app;

function signUserToken(id, role = 'user') {
  return jwt.sign({ id, role }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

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
  fakeCache = createFakeCache();
  fakeAi = {
    analyzeFeedback: jest.fn().mockResolvedValue({
      sentiment: 'positive',
      aspects: [{ aspect: 'battery', sentiment: 'positive' }],
      issue: '',
    }),
    summarizeIssues: jest.fn().mockResolvedValue({
      summary: 'All good.',
      topIssues: [],
    }),
  };
  app = createApp({ ai: fakeAi, cache: fakeCache });
});

describe('Feedback model schema & indexes', () => {
  it('defines compound index { userId: 1, product: 1, category: 1 }', () => {
    const indexes = Feedback.schema.indexes();
    const hasCompound = indexes.some(
      ([fields]) => fields.userId === 1 && fields.product === 1 && fields.category === 1
    );
    expect(hasCompound).toBe(true);
  });
});

describe('Feedback API (/api/feedback)', () => {
  const userAId = new mongoose.Types.ObjectId().toString();
  const userBId = new mongoose.Types.ObjectId().toString();
  const tokenA = signUserToken(userAId);
  const tokenB = signUserToken(userBId);

  it('requires authentication on all feedback routes (401)', async () => {
    const id = new mongoose.Types.ObjectId().toString();
    expect((await request(app).get('/api/feedback')).status).toBe(401);
    expect((await request(app).post('/api/feedback').send({})).status).toBe(401);
    expect((await request(app).post('/api/feedback/retry-pending').send({})).status).toBe(401);
    expect((await request(app).put(`/api/feedback/${id}`).send({})).status).toBe(401);
    expect((await request(app).delete(`/api/feedback/${id}`)).status).toBe(401);
  });

  it('creates feedback with analyzed status when AI succeeds', async () => {
    const res = await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        product: 'Phone X',
        category: 'Hardware',
        text: 'Battery lasts all day!',
        rating: 5,
      });

    expect(res.status).toBe(201);
    expect(res.body.warning).toBeUndefined();
    expect(res.body.feedback.product).toBe('Phone X');
    expect(res.body.feedback.status).toBe('analyzed');
    expect(res.body.feedback.sentiment).toBe('positive');
    expect(res.body.feedback.rating).toBe(5);
  });

  it('returns 400 on invalid input (missing text, rating 9)', async () => {
    const missingText = await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        product: 'Phone X',
        category: 'Hardware',
      });
    expect(missingText.status).toBe(400);
    expect(missingText.body.error.code).toBe('VALIDATION_ERROR');

    const badRating = await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        product: 'Phone X',
        category: 'Hardware',
        text: 'Solid phone',
        rating: 9,
      });
    expect(badRating.status).toBe(400);
    expect(badRating.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('saves as pending_analysis with warning when fakeAi throws AIServiceError', async () => {
    fakeAi.analyzeFeedback.mockRejectedValueOnce(new AIServiceError('Gemini timeout'));

    const res = await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        product: 'Laptop Pro',
        category: 'Software',
        text: 'App crashes on export',
      });

    expect(res.status).toBe(201);
    expect(res.body.feedback.status).toBe('pending_analysis');
    expect(res.body.warning).toBe('AI unavailable, queued for retry');

    const retryRes = await request(app)
      .post('/api/feedback/retry-pending')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(retryRes.status).toBe(200);
    expect(retryRes.body.totalPending).toBe(1);
    expect(retryRes.body.analyzed).toBe(1);
    expect(retryRes.body.items[0].status).toBe('analyzed');
  });

  it('filters by product and category and scopes to authenticated user', async () => {
    await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ product: 'Phone X', category: 'Hardware', text: 'Fast load' });

    await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ product: 'Phone X', category: 'Software', text: 'Smooth OS' });

    await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ product: 'Laptop Pro', category: 'Software', text: 'Great screen' });

    await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ product: 'Phone X', category: 'Software', text: 'User B feedback' });

    const filtered = await request(app)
      .get('/api/feedback?product=Phone+X&category=Software&page=1&limit=10')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(filtered.status).toBe(200);
    expect(filtered.body.total).toBe(1);
    expect(filtered.body.items).toHaveLength(1);
    expect(filtered.body.items[0].text).toBe('Smooth OS');

    const paginated = await request(app)
      .get('/api/feedback?page=2&limit=2')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(paginated.status).toBe(200);
    expect(paginated.body.total).toBe(3);
    expect(paginated.body.totalPages).toBe(2);
    expect(paginated.body.items).toHaveLength(1);
  });

  it('updates and deletes own feedback, and returns 404 for another user id', async () => {
    const createRes = await request(app)
      .post('/api/feedback')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ product: 'Earbuds Air', category: 'Hardware', text: 'Initial text' });

    const feedbackId = createRes.body.feedback._id;

    const otherUpdate = await request(app)
      .put(`/api/feedback/${feedbackId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ text: 'Hacked' });
    expect(otherUpdate.status).toBe(404);
    expect(otherUpdate.body.error.code).toBe('NOT_FOUND');

    const otherDelete = await request(app)
      .delete(`/api/feedback/${feedbackId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(otherDelete.status).toBe(404);

    const ownUpdate = await request(app)
      .put(`/api/feedback/${feedbackId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ text: 'Updated text', rating: 4 });
    expect(ownUpdate.status).toBe(200);
    expect(ownUpdate.body.text).toBe('Updated text');
    expect(ownUpdate.body.rating).toBe(4);

    const ownDelete = await request(app)
      .delete(`/api/feedback/${feedbackId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(ownDelete.status).toBe(200);
    expect(ownDelete.body).toEqual({ deleted: true, id: feedbackId });
  });
});
