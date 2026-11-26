/**
 * Deterministic Unit Tests for Animal Photo Verification Service (Mocked Gemini Vision)
 *
 * Uses valid binary JPEG/PNG fixtures generated in-memory and mocks `global.fetch` so
 * Gemini is never called over the network here. Real Gemini API tests live separately in
 * `tests/imageValidationLive.test.js`.
 */

const assert = require('assert');
const { createMinimalJpeg, createValidPng } = require('./helpers/imageFixtures');

process.env.GEMINI_API_KEY = 'test-key-not-real';
process.env.NODE_ENV = 'test';

const {
  validateAnimalPhoto,
  applyVerificationPolicy,
  RESPONSE_JSON_SCHEMA,
} = require('../src/services/imageValidationService');

const validJpeg = { buffer: createMinimalJpeg({ width: 256, height: 192 }), mimeType: 'image/jpeg' };
const validPng = { buffer: createValidPng({ width: 128, height: 128 }), mimeType: 'image/png' };
const originalFetch = global.fetch;

const makeAssessment = (overrides = {}) => ({
  animal_detected: true,
  animal_type: 'dog',
  animal_count: 1,
  photographic_image: true,
  illustration_detected: false,
  ai_generation_suspicion: 'none',
  image_integrity: 'valid',
  decision: 'ACCEPT',
  requires_manual_review: false,
  reason: 'A real dog is visibly present on a street.',
  ...overrides,
});

const geminiSaysJson = (payload, extraParts = []) => ({
  ok: true,
  status: 200,
  json: async () => ({
    candidates: [
      {
        finishReason: 'STOP',
        content: {
          parts: [
            ...extraParts,
            { text: typeof payload === 'string' ? payload : JSON.stringify(payload) },
          ],
        },
      },
    ],
  }),
});

async function run() {
  console.log('--- RUNNING HARDENED PHOTO VERIFICATION UNIT TESTS (MOCKED GEMINI) ---\n');

  try {
    // 1. Genuine animal photograph -> ACCEPT (valid), and structured request payload includes schema & real bytes
    let sent = null;
    global.fetch = async (url, options) => {
      sent = { url, options, body: JSON.parse(options.body) };
      return geminiSaysJson(makeAssessment({ animal_type: 'dog', reason: 'Genuine street dog photo.' }));
    };
    const accepted = await validateAnimalPhoto(validJpeg);
    assert.strictEqual(accepted.status, 'valid');
    assert.strictEqual(accepted.decision, 'ACCEPT');
    assert.strictEqual(accepted.requiresManualReview, false);
    assert.strictEqual(accepted.assessment.animal_type, 'dog');
    const parts = sent.body.contents[0].parts;
    assert.strictEqual(parts[1].inlineData.mimeType, 'image/jpeg');
    assert.strictEqual(parts[1].inlineData.data, validJpeg.buffer.toString('base64'));
    assert.ok(!sent.url.includes('test-key-not-real'), 'API key stays out of URL');
    assert.strictEqual(sent.body.generationConfig.responseMimeType, 'application/json');
    assert.deepStrictEqual(sent.body.generationConfig.responseJsonSchema, RESPONSE_JSON_SCHEMA);
    console.log('✔ Genuine animal photo -> ACCEPT + strict structured schema sent');

    // 1b. Android "image/jpg" non-standard MIME alias normalized cleanly to "image/jpeg"
    global.fetch = async (url, options) => {
      sent = { body: JSON.parse(options.body) };
      return geminiSaysJson(makeAssessment({ animal_type: 'cat' }));
    };
    const jpgAlias = await validateAnimalPhoto({ buffer: validJpeg.buffer, mimeType: 'image/jpg' });
    assert.strictEqual(jpgAlias.status, 'valid');
    assert.strictEqual(sent.body.contents[0].parts[1].inlineData.mimeType, 'image/jpeg');
    console.log('✔ image/jpg MIME normalized cleanly -> valid');

    // 1c. Thought parts before JSON answer (Gemini 3.x thinking models) are skipped cleanly
    global.fetch = async () =>
      geminiSaysJson(makeAssessment({ animal_type: 'cow' }), [
        { thought: true, text: 'Let me check if this cow looks genuine...' },
      ]);
    const withThought = await validateAnimalPhoto(validPng);
    assert.strictEqual(withThought.status, 'valid');
    assert.strictEqual(withThought.assessment.animal_type, 'cow');
    console.log('✔ Thinking parts filtered before JSON parsing');

    // 1d. Blurry yet identifiable genuine animal photograph -> ACCEPT
    global.fetch = async () =>
      geminiSaysJson(
        makeAssessment({
          animal_type: 'cat',
          ai_generation_suspicion: 'none',
          reason: 'Slightly out-of-focus photograph of a real tabby cat.',
        })
      );
    const blurryRes = await validateAnimalPhoto(validJpeg);
    assert.strictEqual(blurryRes.status, 'valid');
    assert.strictEqual(blurryRes.decision, 'ACCEPT');
    console.log('✔ Blurry identifiable genuine animal photo -> ACCEPT');

    // 2. Non-animal photograph -> REJECT (invalid)
    global.fetch = async () =>
      geminiSaysJson(
        makeAssessment({
          animal_detected: false,
          animal_type: 'none',
          animal_count: 0,
          decision: 'REJECT',
          reason: 'Photograph of a parked car with no animal visible.',
        })
      );
    const nonAnimal = await validateAnimalPhoto(validJpeg);
    assert.strictEqual(nonAnimal.status, 'invalid');
    assert.strictEqual(nonAnimal.decision, 'REJECT');
    console.log('✔ Non-animal photo -> REJECT');

    // 3. Illustration, cartoon, watercolor, and 3D render -> REJECT even if animal_detected=true AND even if Gemini tried decision=ACCEPT
    for (const artCase of [
      makeAssessment({
        photographic_image: false,
        illustration_detected: true,
        decision: 'REJECT',
        reason: 'Pencil drawing of a dog.',
      }),
      makeAssessment({
        photographic_image: false,
        illustration_detected: true,
        decision: 'ACCEPT', // contradicts illustration_detected=true -> backend policy overrides!
        reason: 'Cartoon cat illustration.',
      }),
      makeAssessment({
        photographic_image: false,
        illustration_detected: false,
        decision: 'ACCEPT', // contradicts photographic_image=false -> backend policy overrides!
        reason: '3D CGI render or screenshot framing.',
      }),
    ]) {
      global.fetch = async () => geminiSaysJson(artCase);
      const res = await validateAnimalPhoto(validJpeg);
      assert.strictEqual(res.status, 'invalid', 'Backend policy must reject non-photographic art');
      assert.strictEqual(res.decision, 'REJECT');
    }
    console.log('✔ Illustrations, cartoons, 3D renders, screenshots -> REJECT (backend policy enforced)');

    // 4. Obvious AI artwork (high suspicion) -> REJECT; Photorealistic AI uncertainty (medium) -> MANUAL_REVIEW
    global.fetch = async () =>
      geminiSaysJson(
        makeAssessment({
          ai_generation_suspicion: 'high',
          photographic_image: false,
          decision: 'REJECT',
          reason: 'Synthetic AI texture and deformed limbs.',
        })
      );
    assert.strictEqual((await validateAnimalPhoto(validJpeg)).status, 'invalid');

    global.fetch = async () =>
      geminiSaysJson(
        makeAssessment({
          ai_generation_suspicion: 'medium',
          photographic_image: true,
          illustration_detected: false,
          decision: 'MANUAL_REVIEW',
          requires_manual_review: true,
          reason: 'Photorealistic dog image shows minor ambiguous synthetic lighting cues.',
        })
      );
    const uncertain = await validateAnimalPhoto(validJpeg);
    assert.strictEqual(uncertain.status, 'manual_review');
    assert.strictEqual(uncertain.decision, 'MANUAL_REVIEW');
    assert.strictEqual(uncertain.requiresManualReview, true);

    // Policy invariant: even if model said ACCEPT with suspicion=medium, backend promotes to MANUAL_REVIEW
    const promoted = applyVerificationPolicy(makeAssessment({ ai_generation_suspicion: 'medium', decision: 'ACCEPT' }));
    assert.strictEqual(promoted.status, 'manual_review');
    assert.strictEqual(promoted.requiresManualReview, true);
    console.log('✔ High-suspicion AI -> REJECT; uncertain photorealistic -> MANUAL_REVIEW');

    // 5. Missing/malformed schema fields & bad JSON -> NEVER auto-accepted (fail closed -> unavailable)
    for (const broken of [
      '{"reason": "no fields"}',
      '{"animal_detected": "true", "decision": "ACCEPT"}',
      JSON.stringify({ ...makeAssessment(), animal_detected: undefined }),
      JSON.stringify({ ...makeAssessment(), ai_generation_suspicion: 'certainly_real' }),
      JSON.stringify({ ...makeAssessment(), decision: 'ALLOW_ANYWAY' }),
      'this is not json',
    ]) {
      global.fetch = async () => geminiSaysJson(broken);
      const res = await validateAnimalPhoto(validJpeg);
      assert.notStrictEqual(res.status, 'valid', `Malformed payload must never be valid: ${broken}`);
      assert.strictEqual(res.status, 'unavailable');
      assert.strictEqual(res.decision, 'UNAVAILABLE');
    }

    // Markdown fences tolerated ONLY when all required structured fields are valid
    global.fetch = async () => geminiSaysJson('```json\n' + JSON.stringify(makeAssessment()) + '\n```');
    assert.strictEqual((await validateAnimalPhoto(validJpeg)).status, 'valid');
    console.log('✔ Incomplete / malformed / non-JSON responses fail closed safely (never ACCEPT)');

    // 6. Binary integrity & MIME spoofing BEFORE Gemini call
    let geminiCalled = false;
    global.fetch = async () => {
      geminiCalled = true;
      return geminiSaysJson(makeAssessment());
    };

    const corrupt = await validateAnimalPhoto({ buffer: Buffer.from('not-real-jpeg-data'), mimeType: 'image/jpeg' });
    assert.strictEqual(corrupt.status, 'invalid');

    const truncatedJpeg = await validateAnimalPhoto({ buffer: validJpeg.buffer.subarray(0, 20), mimeType: 'image/jpeg' });
    assert.strictEqual(truncatedJpeg.status, 'invalid');

    const empty = await validateAnimalPhoto({ buffer: Buffer.alloc(0), mimeType: 'image/png' });
    assert.strictEqual(empty.status, 'invalid');

    const gif = await validateAnimalPhoto({ buffer: Buffer.from('GIF89a......00000'), mimeType: 'image/gif' });
    assert.strictEqual(gif.status, 'invalid');

    const pdfAsJpg = await validateAnimalPhoto({ buffer: Buffer.from('%PDF-1.4\nfake-pdf-doc'), mimeType: 'image/jpeg' });
    assert.strictEqual(pdfAsJpg.status, 'invalid');

    const pngAsJpg = await validateAnimalPhoto({ buffer: validPng.buffer, mimeType: 'image/jpeg' });
    assert.strictEqual(pngAsJpg.status, 'invalid');

    // Embedded AI generator metadata in PNG chunk rejected locally
    const aiPng = createValidPng({
      width: 128,
      height: 128,
      textChunks: [{ keyword: 'parameters', value: 'stray dog\nSteps: 30, Sampler: Euler a, Model: ComfyUI' }],
    });
    const aiMetaRes = await validateAnimalPhoto({ buffer: aiPng, mimeType: 'image/png' });
    assert.strictEqual(aiMetaRes.status, 'invalid');
    assert.strictEqual(geminiCalled, false, 'Invalid/corrupt/MIME-spoofed/AI-tagged files must NOT hit Gemini');
    console.log('✔ Corrupted, empty, GIF, PDF-as-JPG, PNG-as-JPG, and AI-metadata files rejected locally without calling Gemini');

    // 7. Rate limit (429), 503 retry, network down, timeout, safety block, hung deadline, missing API key
    let calls = 0;
    global.fetch = async () => {
      calls += 1;
      return { ok: false, status: 429, json: async () => ({}) };
    };
    const rateLimited = await validateAnimalPhoto(validJpeg);
    assert.strictEqual(rateLimited.status, 'unavailable');
    assert.strictEqual(calls, 2, '429 rate-limit retried once then fails closed as unavailable');

    calls = 0;
    global.fetch = async () => {
      calls += 1;
      return calls === 1 ? { ok: false, status: 503, json: async () => ({}) } : geminiSaysJson(makeAssessment());
    };
    assert.strictEqual((await validateAnimalPhoto(validJpeg)).status, 'valid');
    assert.strictEqual(calls, 2);

    global.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    assert.strictEqual((await validateAnimalPhoto(validJpeg)).status, 'unavailable');

    calls = 0;
    global.fetch = async () => {
      calls += 1;
      const timeoutErr = new Error('aborted');
      timeoutErr.name = 'AbortError';
      throw timeoutErr;
    };
    assert.strictEqual((await validateAnimalPhoto(validJpeg)).status, 'unavailable');
    assert.strictEqual(calls, 2);

    global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ promptFeedback: { blockReason: 'SAFETY' } }) });
    assert.strictEqual((await validateAnimalPhoto(validJpeg)).status, 'invalid');

    // Deadline abort cancels cleanly with no orphaned retry
    {
      const realSetTimeout = global.setTimeout;
      global.setTimeout = (fn, ms, ...rest) => realSetTimeout(fn, ms === 24000 ? 15 : ms, ...rest);
      let hungCalls = 0;
      global.fetch = (url, opts) => {
        hungCalls += 1;
        return new Promise(() => {});
      };
      try {
        const started = Date.now();
        const stuck = await validateAnimalPhoto(validJpeg);
        assert.strictEqual(stuck.status, 'unavailable');
        assert.ok(Date.now() - started < 1500);
        assert.strictEqual(hungCalls, 1, 'Deadline abort must stop hung check without orphaned retry');
      } finally {
        global.setTimeout = realSetTimeout;
      }
    }

    delete process.env.GEMINI_API_KEY;
    assert.strictEqual((await validateAnimalPhoto(validJpeg)).status, 'unavailable');
    console.log('✔ Rate limit (429), 503 retries, AbortError, overall deadline, safety block, and missing key handled safely');

    console.log('\n✅ ALL HARDENED PHOTO VERIFICATION UNIT TESTS PASSED!\n');
  } finally {
    global.fetch = originalFetch;
  }
}

run().catch((err) => {
  console.error('❌ Photo verification test failed:', err);
  process.exit(1);
});
