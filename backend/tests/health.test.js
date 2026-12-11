const request = require('supertest');
const { z } = require('zod');
const { createApp } = require('../src/app');
const { connectRedis, createCache } = require('../src/config/redis');
const { AppError, errorHandler } = require('../src/middleware/errorHandler');

describe('GET /health', () => {
  it('returns 200 with ok status and disconnected services by default', async () => {
    const app = createApp();
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe('disconnected');
    expect(res.body.redis).toBe('disconnected');
    expect(typeof res.body.timestamp).toBe('string');
  });

  it('reports redis as connected when injected cache is ready', async () => {
    const fakeCache = {
      isReady: () => true,
      get: async () => null,
      set: async () => true,
      del: async () => true,
    };
    const app = createApp({ cache: fakeCache });
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.redis).toBe('connected');
  });
});

describe('Not found & error handling', () => {
  it('returns 404 with { error: { message, code } } for unknown routes', async () => {
    const app = createApp();
    const res = await request(app).get('/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        message: 'Route not found',
        code: 'NOT_FOUND',
      },
    });
  });

  it('formats unexpected errors without leaking stack traces', () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    errorHandler(new Error('secret internal detail'), {}, res, () => {});

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        message: 'Internal server error',
        code: 'INTERNAL_ERROR',
      },
    });
    const payload = JSON.stringify(res.json.mock.calls[0][0]);
    expect(payload).not.toContain('secret internal detail');
    expect(payload).not.toContain('stack');
    consoleSpy.mockRestore();
  });

  it('formats AppError and ZodError cleanly', () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res1 = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    errorHandler(new AppError('Invalid token', 401, 'UNAUTHORIZED'), {}, res1, () => {});
    expect(res1.status).toHaveBeenCalledWith(401);
    expect(res1.json).toHaveBeenCalledWith({
      error: { message: 'Invalid token', code: 'UNAUTHORIZED' },
    });

    const parsed = z.object({ email: z.string().email() }).safeParse({ email: 'bad' });
    const res2 = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    errorHandler(parsed.error, {}, res2, () => {});
    expect(res2.status).toHaveBeenCalledWith(400);
    expect(res2.json.mock.calls[0][0].error.code).toBe('VALIDATION_ERROR');
    consoleSpy.mockRestore();
  });
});

describe('Redis graceful fallback', () => {
  it('returns null when REDIS_URL is unset and cache no-ops safely', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const client = await connectRedis('');
    expect(client).toBeNull();

    const cache = createCache(client);
    expect(cache.isReady()).toBe(false);
    expect(await cache.get('k')).toBeNull();
    expect(await cache.set('k', 'v', 10)).toBe(false);
    expect(await cache.del('k')).toBe(false);
    warnSpy.mockRestore();
  });

  it('returns null instead of throwing when Redis host is unreachable', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const client = await connectRedis('redis://127.0.0.1:6399');
    expect(client).toBeNull();
    warnSpy.mockRestore();
    errSpy.mockRestore();
  });
});
