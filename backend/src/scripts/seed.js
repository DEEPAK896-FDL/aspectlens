const bcrypt = require('bcryptjs');
const { env, requireEnv } = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Feedback = require('../models/Feedback');

const BCRYPT_COST = 10;
const PRODUCTS = ['Phone X', 'Laptop Pro', 'Earbuds Air', 'Smartwatch S'];
const CATEGORIES = ['Hardware', 'Software', 'Service'];
const ASPECTS = [
  'battery',
  'camera',
  'delivery',
  'price',
  'display',
  'support',
  'build quality',
];

const TEMPLATES = [
  {
    sentiment: 'positive',
    rating: 5,
    text: (product, aspect) => `Loving the ${product}! The ${aspect} exceeded my expectations.`,
    aspectSentiment: 'positive',
    issue: '',
  },
  {
    sentiment: 'positive',
    rating: 4,
    text: (product, aspect) => `${product} is solid overall; ${aspect} works very reliably.`,
    aspectSentiment: 'positive',
    issue: '',
  },
  {
    sentiment: 'neutral',
    rating: 3,
    text: (product, aspect) => `${product} is decent, though the ${aspect} is just average.`,
    aspectSentiment: 'neutral',
    issue: (product, aspect) => `${product} ${aspect} feels average for the price`,
  },
  {
    sentiment: 'negative',
    rating: 2,
    text: (product, aspect) => `Disappointed with ${product} because of ${aspect} problems.`,
    aspectSentiment: 'negative',
    issue: (product, aspect) => `${aspect} underperforming on ${product}`,
  },
  {
    sentiment: 'negative',
    rating: 1,
    text: (product, aspect) => `Frustrated with ${product}: ${aspect} failed within the first week.`,
    aspectSentiment: 'negative',
    issue: (product, aspect) => `Frequent ${aspect} failure on ${product}`,
  },
];

function buildSyntheticFeedbackDocs(demoUserId, count = 80) {
  const docs = [];
  const now = Date.now();

  for (let i = 0; i < count; i += 1) {
    const product = PRODUCTS[i % PRODUCTS.length];
    const category = CATEGORIES[Math.floor(i / PRODUCTS.length) % CATEGORIES.length];
    const primaryAspect = ASPECTS[i % ASPECTS.length];
    const secondaryAspect = ASPECTS[(i + 3) % ASPECTS.length];
    const template = TEMPLATES[i % TEMPLATES.length];

    const issue =
      typeof template.issue === 'function'
        ? template.issue(product, primaryAspect)
        : template.issue;

    const aspects = [
      { aspect: primaryAspect, sentiment: template.aspectSentiment },
      {
        aspect: secondaryAspect,
        sentiment: i % 2 === 0 ? 'positive' : template.aspectSentiment,
      },
    ];

    docs.push({
      userId: demoUserId,
      product,
      category,
      text: template.text(product, primaryAspect),
      rating: template.rating,
      status: 'analyzed',
      sentiment: template.sentiment,
      aspects,
      issue,
      createdAt: new Date(now - i * 3600 * 1000),
    });
  }

  return docs;
}

async function upsertUser({ email, password, role }) {
  const normalizedEmail = email.toLowerCase().trim();
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    existing.passwordHash = passwordHash;
    existing.role = role;
    await existing.save();
    return existing;
  }

  return User.create({
    email: normalizedEmail,
    passwordHash,
    role,
  });
}

async function seed() {
  const demoUser = await upsertUser({
    email: 'demo@aspectlens.dev',
    password: 'Demo@12345',
    role: 'user',
  });

  let adminCreated = false;
  if (env.SEED_ADMIN_PASSWORD && env.SEED_ADMIN_PASSWORD.trim() !== '') {
    await upsertUser({
      email: 'admin@aspectlens.dev',
      password: env.SEED_ADMIN_PASSWORD,
      role: 'admin',
    });
    adminCreated = true;
  }

  await Feedback.deleteMany({ userId: demoUser._id });
  const syntheticDocs = buildSyntheticFeedbackDocs(demoUser._id, 80);
  await Feedback.insertMany(syntheticDocs);

  return {
    demoUserEmail: demoUser.email,
    adminCreated,
    feedbackInserted: syntheticDocs.length,
  };
}

async function main() {
  requireEnv(['MONGO_URI']);
  await connectDB(env.MONGO_URI);

  try {
    const result = await seed();
    console.log('Seed completed:', result);
  } finally {
    await disconnectDB();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}

module.exports = { seed, buildSyntheticFeedbackDocs, PRODUCTS, CATEGORIES, ASPECTS };
