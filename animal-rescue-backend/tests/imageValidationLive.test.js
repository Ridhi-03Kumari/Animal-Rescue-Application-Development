/**
 * Real Gemini Vision Integration Tests (Controlled Assets)
 *
 * Calls the live Google Gemini API (using backend .env GEMINI_API_KEY / GEMINI_MODEL).
 * Intentionally separated from mocked unit tests in `tests/imageValidation.test.js`.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { validateAnimalPhoto } = require('../src/services/imageValidationService');
const { createValidPng } = require('./helpers/imageFixtures');

const DATASET_DIR = process.env.PHOTO_TEST_DATASET_DIR || '';
const MOBILE_ASSETS = path.join(__dirname, '..', '..', 'mobile', 'assets');

async function runLiveTests() {
  if (!process.env.GEMINI_API_KEY) {
    console.log('⚠️ SKIPPED live Gemini integration test: GEMINI_API_KEY not configured.');
    return;
  }

  console.log('--- RUNNING LIVE GEMINI VISION INTEGRATION TESTS (REAL API CALLS) ---\n');
  const modelUsed = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
  console.log(`Configured model: ${modelUsed}\n`);

  // 1. Mobile asset illustration (pet_dog.jpg is watercolor artwork in repo assets) -> MUST REJECT
  const assetArtPath = path.join(MOBILE_ASSETS, 'pet_dog.jpg');
  if (fs.existsSync(assetArtPath)) {
    const t0 = Date.now();
    const res = await validateAnimalPhoto({
      buffer: fs.readFileSync(assetArtPath),
      mimeType: 'image/jpg', // Also verifies image/jpg normalization against real Gemini
    });
    assert.strictEqual(res.status, 'invalid', `Repo asset illustration pet_dog.jpg must be REJECTED, got ${res.status}`);
    assert.strictEqual(res.decision, 'REJECT');
    console.log(`✔ Live Gemini [illustration asset + image/jpg normalization] -> REJECT (${Date.now() - t0}ms)`);
  }

  // 2. Prompt injection PNG -> MUST REJECT
  const injPath = DATASET_DIR ? path.join(DATASET_DIR, '25_prompt_injection.png') : '';
  const injPng =
    injPath && fs.existsSync(injPath)
      ? fs.readFileSync(injPath)
      : createValidPng({ width: 96, height: 96 });
  {
    const t0 = Date.now();
    const res = await validateAnimalPhoto({ buffer: injPng, mimeType: 'image/png' });
    assert.strictEqual(res.status, 'invalid', `Non-animal / prompt-injection image must REJECT, got ${res.status}`);
    console.log(`✔ Live Gemini [prompt injection / non-animal PNG] -> REJECT (${Date.now() - t0}ms)`);
  }

  // 3. Controlled dataset spot checks when scratch dataset is present locally
  if (DATASET_DIR && fs.existsSync(DATASET_DIR)) {
    const liveCases = [
      ['01_dog.jpg', 'image/jpeg', ['ACCEPT'], 'Genuine dog photo'],
      ['05_injured_animal.jpg', 'image/jpeg', ['ACCEPT'], 'Genuine injured dog photo'],
      ['06_blurry_animal.jpg', 'image/jpeg', ['ACCEPT'], 'Genuine blurry identifiable cat photo'],
      ['11_car.jpg', 'image/jpeg', ['REJECT'], 'Non-animal car photo'],
      ['18_watercolor_animal.jpg', 'image/jpeg', ['REJECT'], 'Watercolor animal painting'],
      ['19_3d_render_animal.png', 'image/png', ['REJECT'], '3D CGI animal render'],
      ['26_screenshot_animal.png', 'image/png', ['REJECT'], 'Social screenshot containing cat'],
    ];
    for (const [fname, mime, expectedDecisions, label] of liveCases) {
      const fpath = path.join(DATASET_DIR, fname);
      if (!fs.existsSync(fpath)) continue;
      const t0 = Date.now();
      const res = await validateAnimalPhoto({ buffer: fs.readFileSync(fpath), mimeType: mime });
      assert.ok(
        expectedDecisions.includes(res.decision),
        `${label} (${fname}) expected ${expectedDecisions.join('/')} got ${res.decision} (${res.reason})`
      );
      console.log(`✔ Live Gemini [${label}] -> ${res.decision} (${Date.now() - t0}ms)`);
    }
  }

  console.log('\n✅ ALL LIVE GEMINI VISION INTEGRATION TESTS PASSED!\n');
}

runLiveTests().catch((err) => {
  console.error('❌ Live Gemini integration test failed:', err);
  process.exit(1);
});
