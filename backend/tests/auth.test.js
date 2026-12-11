const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../src/app');
const { createFakeCache } = require('./helpers/fakeCache');
const User = require('../src/models/User');
const Feedback = require('../src/models/Feedback');

let mongoServer;
let app;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  app = createApp({ cache: createFakeCache() });
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Feedback.deleteMany({})]);
});

describe('POST /api/auth/register', () => {
  it('registers a user, hashes password with bcrypt, and ignores role in body', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'Alice@Example.com',
        password: 'password123',
        role: 'admin',
      });

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: 'alice@example.com',
      role: 'user',
    });

    const decoded = jwt.verify(res.body.token, process.env.JWT_SECRET);
    expect(decoded.id).toBe(res.body.user.id);
    expect(decoded.role).toBe('user');

    const stored = await User.findById(res.body.user.id);
    expect(stored).not.toBeNull();
    expect(stored.passwordHash).not.toBe('password123');
    expect(await bcrypt.compare('password123', stored.passwordHash)).toBe(true);
  });

  it('returns 409 on duplicate email', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ email: 'dup@example.com', password: 'password123' });

    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'DUP@example.com', password: 'password123' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_EMAIL');
  });

  it('returns 400 for invalid email or short password', async () => {
    const res1 = await request(app)
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: 'password123' });
    expect(res1.status).toBe(400);
    expect(res1.body.error.code).toBe('VALIDATION_ERROR');

    const res2 = await request(app)
      .post('/api/auth/register')
      .send({ email: 'valid@example.com', password: 'short' });
    expect(res2.status).toBe(400);
    expect(res2.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ email: 'bob@example.com', password: 'password123' });
  });

  it('logs in with valid credentials and returns token and user', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'BOB@example.com', password: 'password123' });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: 'bob@example.com',
      role: 'user',
    });
  });

  it('returns 401 with generic message for wrong password or unknown email', async () => {
    const resWrongPass = await request(app)
      .post('/api/auth/login')
      .send({ email: 'bob@example.com', password: 'wrongpassword' });

    const resUnknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'password123' });

    expect(resWrongPass.status).toBe(401);
    expect(resUnknown.status).toBe(401);
    expect(resWrongPass.body.error.message).toBe(resUnknown.body.error.message);
    expect(resWrongPass.body.error.code).toBe('INVALID_CREDENTIALS');
  });
});

describe('GET /api/admin/stats & auth/role middleware', () => {
  it('returns 401 when token is missing, tampered, or expired', async () => {
    const noToken = await request(app).get('/api/admin/stats');
    expect(noToken.status).toBe(401);

    const validToken = jwt.sign(
      { id: new mongoose.Types.ObjectId().toString(), role: 'admin' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const tamperedToken = `${validToken.slice(0, -4)}xxxx`;
    const tamperedRes = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${tamperedToken}`);
    expect(tamperedRes.status).toBe(401);

    const expiredToken = jwt.sign(
      { id: new mongoose.Types.ObjectId().toString(), role: 'admin' },
      process.env.JWT_SECRET,
      { expiresIn: -10 }
    );
    const expiredRes = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
  });

  it('returns 403 for non-admin users', async () => {
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({ email: 'user@example.com', password: 'password123' });

    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${regRes.body.token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 200 with user, feedback, and sentiment counts for admin users', async () => {
    const passwordHash = await bcrypt.hash('adminpass123', 10);
    const admin = await User.create({
      email: 'admin@example.com',
      passwordHash,
      role: 'admin',
    });

    await Feedback.create({
      userId: admin._id,
      product: 'Phone X',
      category: 'Hardware',
      text: 'Great battery',
      status: 'analyzed',
      sentiment: 'positive',
      aspects: [{ aspect: 'battery', sentiment: 'positive' }],
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'adminpass123' });

    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${loginRes.body.token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      totalUsers: 1,
      totalFeedback: 1,
      countsBySentiment: {
        positive: 1,
        neutral: 0,
        negative: 0,
      },
    });
  });
});
