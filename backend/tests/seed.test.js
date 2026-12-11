const mongoose = require('mongoose');
const { env } = require('../src/config/env');
const { seed, buildSyntheticFeedbackDocs, PRODUCTS, CATEGORIES, ASPECTS } = require('../src/scripts/seed');
const User = require('../src/models/User');
const Feedback = require('../src/models/Feedback');

describe('seed script', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    delete env.SEED_ADMIN_PASSWORD;
  });

  it('generates 80 synthetic feedback docs across 4 products, 3 categories, and 7 aspects', () => {
    const userId = new mongoose.Types.ObjectId();
    const docs = buildSyntheticFeedbackDocs(userId, 80);

    expect(docs).toHaveLength(80);
    const products = new Set(docs.map((d) => d.product));
    const categories = new Set(docs.map((d) => d.category));
    const aspects = new Set(docs.flatMap((d) => d.aspects.map((a) => a.aspect)));

    expect(products).toEqual(new Set(PRODUCTS));
    expect(categories).toEqual(new Set(CATEGORIES));
    for (const aspect of aspects) {
      expect(ASPECTS).toContain(aspect);
    }
    expect(docs.every((d) => d.status === 'analyzed')).toBe(true);
  });

  it('creates demo user and skips admin user when SEED_ADMIN_PASSWORD is not set', async () => {
    delete env.SEED_ADMIN_PASSWORD;
    const createdEmails = [];

    jest.spyOn(User, 'findOne').mockResolvedValue(null);
    jest.spyOn(User, 'create').mockImplementation(async (doc) => {
      createdEmails.push(doc.email);
      return { _id: new mongoose.Types.ObjectId(), ...doc };
    });
    jest.spyOn(Feedback, 'deleteMany').mockResolvedValue({ deletedCount: 0 });
    jest.spyOn(Feedback, 'insertMany').mockImplementation(async (docs) => docs);

    const result = await seed();

    expect(result).toEqual({
      demoUserEmail: 'demo@aspectlens.dev',
      adminCreated: false,
      feedbackInserted: 80,
    });
    expect(createdEmails).toEqual(['demo@aspectlens.dev']);
  });

  it('creates admin user when SEED_ADMIN_PASSWORD is set', async () => {
    env.SEED_ADMIN_PASSWORD = 'SeedAdminPassword123!';
    const createdEmails = [];

    jest.spyOn(User, 'findOne').mockResolvedValue(null);
    jest.spyOn(User, 'create').mockImplementation(async (doc) => {
      createdEmails.push(doc.email);
      return { _id: new mongoose.Types.ObjectId(), ...doc };
    });
    jest.spyOn(Feedback, 'deleteMany').mockResolvedValue({ deletedCount: 0 });
    jest.spyOn(Feedback, 'insertMany').mockImplementation(async (docs) => docs);

    const result = await seed();

    expect(result).toEqual({
      demoUserEmail: 'demo@aspectlens.dev',
      adminCreated: true,
      feedbackInserted: 80,
    });
    expect(createdEmails).toEqual(['demo@aspectlens.dev', 'admin@aspectlens.dev']);
  });
});
