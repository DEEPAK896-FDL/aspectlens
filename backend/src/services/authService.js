const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { env } = require('../config/env');
const { AppError } = require('../middleware/errorHandler');

const BCRYPT_COST = 10;

function getJwtSecret() {
  if (!env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured');
  }
  return env.JWT_SECRET;
}

function signToken(user) {
  return jwt.sign(
    { id: user._id.toString(), role: user.role },
    getJwtSecret(),
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

function formatUserResponse(user) {
  return {
    token: signToken(user),
    user: {
      id: user._id.toString(),
      email: user.email,
      role: user.role,
    },
  };
}

async function register({ email, password }) {
  const normalizedEmail = email.toLowerCase().trim();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new AppError('Email is already registered', 409, 'DUPLICATE_EMAIL');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  try {
    const user = await User.create({
      email: normalizedEmail,
      passwordHash,
      role: 'user',
    });
    return formatUserResponse(user);
  } catch (err) {
    if (err && err.code === 11000) {
      throw new AppError('Email is already registered', 409, 'DUPLICATE_EMAIL');
    }
    throw err;
  }
}

async function login({ email, password }) {
  const normalizedEmail = email.toLowerCase().trim();
  const user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const isValid = await bcrypt.compare(password, user.passwordHash);
  if (!isValid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  return formatUserResponse(user);
}

module.exports = { register, login };
