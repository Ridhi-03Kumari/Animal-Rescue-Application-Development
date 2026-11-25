/**
 * Idempotent adoption seed script for MongoDB Atlas (`animal_rescue.adoptions`).
 *
 * Inserts the 4 canonical Bengaluru adoption profiles (`Bruno`, `Misty`, `Coco`, `Sunny`)
 * ONLY when missing (`$setOnInsert`), leaving all existing database records untouched.
 */

const path = require('path');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Adoption = require('../src/models/Adoption');
const { buildDemoAdoptions } = require('../src/constants/demoAdoptions');

function resolveDbOptions(uri) {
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
  return { serverSelectionTimeoutMS: 8000, ...dbNameOption };
}

async function seedAdoptions() {
  const uri = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/animal_rescue';
  const items = buildDemoAdoptions();

  let lastErr = null;
  for (let attempt = 1; attempt <= 8; attempt += 1) {
    try {
      await mongoose.connect(uri, resolveDbOptions(uri));
      console.log(`Connected to MongoDB (${mongoose.connection.name}) for adoption seeding...`);

      let inserted = 0;
      let skipped = 0;

      for (const item of items) {
        const { _id, ...fields } = item;
        const oid = new mongoose.Types.ObjectId(_id);
        const res = await Adoption.updateOne(
          { _id: oid },
          { $setOnInsert: { _id: oid, ...fields } },
          { upsert: true, timestamps: false }
        );
        if (res.upsertedCount > 0) inserted += 1;
        else skipped += 1;
      }

      const total = await Adoption.countDocuments();
      const available = await Adoption.countDocuments({ status: 'available' });
      console.log(
        `Adoption seed complete: inserted=${inserted}, alreadyPresent=${skipped}, totalAdoptions=${total}, availableAdoptions=${available}`
      );
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < 8) {
        console.warn(`Attempt ${attempt} encountered transient DB/TLS error (${err.message.split('\n')[0]}). Retrying...`);
        await new Promise((r) => setTimeout(r, 1200));
      }
    } finally {
      await mongoose.disconnect().catch(() => {});
    }
  }

  throw lastErr;
}

seedAdoptions()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Adoption seed failed:', err.message);
    process.exit(1);
  });
