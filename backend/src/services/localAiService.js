/**
 * Resilify AI — Local AI Service (Phase 1 Stub)
 * Phase 2: Full implementation targeting Ollama / LM Studio via OpenAI SDK.
 *
 * Critical Rules (spec section 2):
 * - Timeout: 90 seconds (CPU-bound local inference)
 * - Fallback: rule-based parser if LLM is offline or times out
 * - Streaming: real-time Socket.IO events for each token chunk
 */
const OpenAI = require('openai');

let client = null;

const getClient = () => {
  if (!client) {
    client = new OpenAI({
      baseURL: process.env.LLM_BASE_URL || 'http://localhost:11434/v1',
      apiKey: process.env.LLM_API_KEY || 'ollama',
      timeout: parseInt(process.env.LLM_TIMEOUT_MS, 10) || 90000,
    });
  }
  return client;
};

/**
 * checkLLMHealth - Ping the local LLM to see if it is online.
 * @returns {boolean}
 */
const checkLLMHealth = async () => {
  try {
    const ai = getClient();
    await ai.models.list();
    return true;
  } catch {
    return false;
  }
};

/**
 * streamCompletion - Phase 2 stub.
 * Will stream token chunks and emit Socket.IO events for live UI updates.
 */
const streamCompletion = async ({ prompt, systemPrompt, socketRoom, eventName, io }) => {
  // TODO Phase 2: Implement streaming with OpenAI SDK + Socket.IO emission
  throw new Error('streamCompletion not yet implemented. Arriving in Phase 2.');
};

module.exports = { getClient, checkLLMHealth, streamCompletion };
