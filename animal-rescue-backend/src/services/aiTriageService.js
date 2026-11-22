/**
 * AI Urgency Triage Service
 * Uses Google Gemini API with a strict 5-second timeout and rule-based fallback.
 * Strictly adheres to safety guardrails:
 * - Urgency: LOW, MEDIUM, HIGH
 * - Safe waiting guidance for citizens
 * - NEVER diagnoses diseases, recommends medicine, or predicts survival.
 */

// The model name comes from .env (GEMINI_MODEL) so it can be changed without touching code when Google retires a model.
const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
const TIMEOUT_MS = 6500;
const OVERALL_DEADLINE_MS = 14000;
const RETRY_DELAY_MS = process.env.NODE_ENV === 'test' ? 0 : 400;
const RETRYABLE_STATUSES = [429, 500, 502, 503, 504];

/**
 * Heuristic rule-based fallback when Gemini API is unavailable or times out
 */
function getRuleBasedFallback(animalType, description) {
  const text = (description || '').toLowerCase();
  let urgency = 'MEDIUM';

  const highUrgencyWords = [
    'bleed',
    'blood',
    'unconscious',
    'severe',
    'badly injured',
    'not breathing',
    'accident',
    'hit by car',
    'fracture',
    'broken bone',
    'mangled',
    'paralyzed',
    'seizure',
  ];

  const lowUrgencyWords = [
    'minor',
    'small cut',
    'slight limp',
    'walking fine',
    'active',
    'alert',
    'scratch',
  ];

  if (highUrgencyWords.some((word) => text.includes(word))) {
    urgency = 'HIGH';
  } else if (lowUrgencyWords.some((word) => text.includes(word))) {
    urgency = 'LOW';
  }

  const guidanceMap = {
    HIGH: 'Keep a safe distance. Do not move the animal unless in immediate road danger. A trained responder is being contacted immediately.',
    MEDIUM: 'Keep the animal in sight from a safe distance. Avoid crowding or sudden loud noises while a responder is alerted.',
    LOW: 'Keep the animal in a safe, shaded area if possible. Avoid feeding or handling until a rescuer arrives.',
  };

  return {
    urgency,
    guidance: guidanceMap[urgency],
    isFallback: true,
    source: 'fallback',
    manualOverrideAllowed: true,
  };
}

async function requestTriageOnce({ apiKey, model, payload }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  try {
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      console.warn(`[GEMINI API] Request failed with status ${response.status}.`);
      return {
        ok: false,
        retryable: RETRYABLE_STATUSES.includes(response.status),
      };
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return { ok: false, retryable: false };
    }

    const cleanJson = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(cleanJson);
    const validUrgencies = ['LOW', 'MEDIUM', 'HIGH'];
    const urgency = validUrgencies.includes(String(parsed.urgency || '').toUpperCase())
      ? String(parsed.urgency).toUpperCase()
      : 'MEDIUM';

    return {
      ok: true,
      result: {
        urgency,
        guidance: parsed.guidance || 'Keep the animal in a safe location while waiting for rescue support.',
        isFallback: false,
        source: 'gemini',
        manualOverrideAllowed: true,
      },
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      console.warn(`[GEMINI API] Request timed out (>${TIMEOUT_MS}ms).`);
      return { ok: false, retryable: true };
    }
    console.warn('[GEMINI API] Error during triage:', err.message);
    return { ok: false, retryable: err instanceof TypeError };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Assess urgency and safety guidance using Gemini API with retry and safe rule-based fallback
 */
async function assessUrgency({ animalType = 'animal', description = '', photoUrl = '' }) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return getRuleBasedFallback(animalType, description);
  }

  const systemInstruction = `You are an emergency triage assistant for animal rescues in India.
Your job is to assess the emergency urgency level based on the citizen's report and give safe, non-medical citizen guidance while waiting for the rescuer.

STRICT SAFETY RULES:
1. Urgency MUST be strictly one of: "LOW", "MEDIUM", "HIGH".
2. You MUST NOT diagnose diseases or conditions.
3. You MUST NOT recommend or suggest any medicines, drugs, or medical treatments.
4. You MUST NOT predict recovery or survival chances.
5. Provide 1 to 2 short sentences of safe guidance for the citizen (e.g., keep distance, do not move unless in active traffic, keep area shaded, avoid handling).

Format your response strictly as valid JSON with no markdown formatting:
{"urgency": "LOW" | "MEDIUM" | "HIGH", "guidance": "string"}`;

  const userPrompt = `Animal Type: ${animalType}
Description: ${description || 'No description provided'}
${photoUrl ? `Photo URL: ${photoUrl}` : ''}

Assess urgency and provide short safe guidance.`;

  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const payload = {
    contents: [
      {
        role: 'user',
        parts: [{ text: `${systemInstruction}\n\n${userPrompt}` }],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 300,
      responseMimeType: 'application/json',
    },
  };

  let deadlineTimer;
  const deadlinePromise = new Promise((resolve) => {
    deadlineTimer = setTimeout(
      () => resolve({ ok: false, timedOut: true }),
      OVERALL_DEADLINE_MS
    );
  });

  try {
    const attempt = await Promise.race([
      (async () => {
        let res = await requestTriageOnce({ apiKey, model, payload });
        if (!res.ok && res.retryable) {
          if (RETRY_DELAY_MS > 0) {
            await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
          }
          res = await requestTriageOnce({ apiKey, model, payload });
        }
        return res;
      })(),
      deadlinePromise,
    ]);

    if (attempt.ok) {
      return attempt.result;
    }
    return getRuleBasedFallback(animalType, description);
  } finally {
    clearTimeout(deadlineTimer);
  }
}

module.exports = {
  assessUrgency,
  getRuleBasedFallback,
};
