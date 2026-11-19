const mongoose = require('mongoose');

const connectDB = async () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const allowDemoDb = process.env.ALLOW_DEMO_DB === 'true';
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/animal_rescue';

  let dbNameOption = {};
  try {
    const normalized = uri.replace(/^mongodb(\+srv)?:\/\//, 'http://');
    const parsed = new URL(normalized);
    if (!parsed.pathname || parsed.pathname === '/') {
      dbNameOption = { dbName: process.env.MONGO_DB_NAME || 'animal_rescue' };
    }
  } catch {
    if (process.env.MONGO_DB_NAME) {
      dbNameOption = { dbName: process.env.MONGO_DB_NAME };
    }
  }

  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000, // 5s timeout instead of 30s
      ...dbNameOption,
    });
    console.log(`✅ MongoDB connected successfully (database: ${mongoose.connection.name || 'default'})`);
  } catch (err) {
    if (isProduction && !allowDemoDb) {
      console.error(`❌ [FATAL] MongoDB connection failed in production: ${err.message}`);
      throw err;
    }

    // Without a database in development, fail fast instead of letting queries hang for 10s;
    // the controllers use the in-memory store (utils/devStore.js) in this mode.
    mongoose.set('bufferCommands', false);
    console.warn(`⚠️ MongoDB connection warning: ${err.message}`);
    console.warn('👉 Tip: Whitelist your IP or update MONGO_URI in animal-rescue-backend/.env');
    console.warn('👉 Running in demo mode: data is kept in memory and saved to data/dev-store.json.');
  }
};

module.exports = connectDB;
