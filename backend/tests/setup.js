const fs = require('fs');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-for-jest';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1h';
process.env.FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
process.env.LLM_MODEL = process.env.LLM_MODEL || 'gemini-2.5-flash';
process.env.LLM_API_KEY = process.env.LLM_API_KEY || 'test-fake-llm-key';

const systemMongodPath = 'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe';
if (!process.env.MONGOMS_SYSTEM_BINARY && fs.existsSync(systemMongodPath)) {
  process.env.MONGOMS_SYSTEM_BINARY = systemMongodPath;
}
