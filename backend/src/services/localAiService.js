/**
 * Resilify AI - Local AI Service (Phase 2 - Full Implementation)
 *
 * Targets Ollama (http://localhost:11434/v1) or LM Studio (http://localhost:1234/v1)
 * via the OpenAI Node SDK.
 *
 * Spec Section 2 - Hardware Optimizations:
 *   - Extended timeout: 90 seconds for CPU-bound inference
 *   - Streaming via async iterator → emits Socket.IO events per chunk
 *   - Automatic fallback to rule-based engine if LLM is offline / times out
 */

'use strict';
if (process.env.LLM_MODEL) process.env.LLM_MODEL = process.env.LLM_MODEL.replace(/[\u2013\u2014]/g, '-').trim();
const OpenAI = require('openai');

// ─── Singleton LLM client ─────────────────────────────────────────────────────
let _client = null;

// Helper to strip special Unicode dashes (en-dash/em-dash) from environment strings
const getModelName = () => {
  const model = process.env.LLM_MODEL || 'llama-3.1-8b-instant';
  return model.replace(/[\u2013\u2014]/g, '-').trim();
};

const getClient = () => {
  if (!_client) {
    _client = new OpenAI({
      baseURL: process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1',
      apiKey: process.env.LLM_API_KEY,
      // Extended timeout - critical for 4-core CPU inference (spec §2.2)
      timeout: parseInt(process.env.LLM_TIMEOUT_MS, 10) || 90_000,
      maxRetries: 0, // No retries - let fallback logic handle failures
    });
  }
  return _client;
};

// ─── Health Check ─────────────────────────────────────────────────────────────

/**
 * checkLLMHealth
 * Pings the local LLM endpoint with a 5-second timeout.
 * Used at the start of each agent run to decide: LLM path vs. fallback path.
 * @returns {Promise<boolean>}
 */
const checkLLMHealth = async () => {
  try {
    const ai = getClient();
    // Use a tight 5-second AbortController for the health probe
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5_000);
    await ai.models.list({ signal: controller.signal });
    clearTimeout(timeoutId);
    return true;
  } catch {
    return false;
  }
};

// ─── Non-Streaming Completion ─────────────────────────────────────────────────

/**
 * generateCompletion
 * Sends a prompt to the local LLM and returns the full text response.
 * Used by the Parser Agent and RCA Agent (responses are short and structured).
 *
 * @param {object}  opts
 * @param {string}  opts.systemPrompt   - System-role instruction for the model
 * @param {string}  opts.userPrompt     - User-role content (log, context)
 * @param {string}  [opts.model]        - Model identifier (defaults to env var)
 * @param {number}  [opts.maxTokens]    - Max tokens to generate (default 512)
 * @param {number}  [opts.temperature]  - Sampling temperature (default 0.1 for determinism)
 * @returns {Promise<string>}           - Raw text response from the LLM
 */
const generateCompletion = async ({
  systemPrompt,
  userPrompt,
  model,
  maxTokens = 512,
  temperature = 0.1,
}) => {
  const ai = getClient();
  const chosenModel = (process.env.LLM_MODEL || 'llama-3.1-8b-instant').replace(/[\u2013\u2014]/g, '-').trim();

  const response = await ai.chat.completions.create({
    model: (chosenModel || 'llama-3.1-8b-instant').replace(/[\u2010-\u2015\u2212]/g, '-'),
    temperature,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  });

  return response.choices[0]?.message?.content || '';
};

// ─── Streaming Completion ─────────────────────────────────────────────────────

/**
 * streamCompletion
 * Streams the LLM response token-by-token.
 * Each chunk is passed to `onChunk` callback AND emitted via Socket.IO.
 *
 * @param {object}    opts
 * @param {string}    opts.systemPrompt    - System instruction
 * @param {string}    opts.userPrompt      - User content
 * @param {string}    [opts.model]         - Model identifier
 * @param {number}    [opts.maxTokens]     - Max tokens (default 1024)
 * @param {number}    [opts.temperature]   - Temperature (default 0.2 for patch generation)
 * @param {Function}  [opts.onChunk]       - Callback(chunk: string) for each token delta
 * @param {object}    [opts.io]            - Socket.IO server instance
 * @param {string}    [opts.socketRoom]    - Room to emit to (e.g. "session:abc123")
 * @param {string}    [opts.socketEvent]   - Event name to emit (e.g. "agent:patch:chunk")
 * @returns {Promise<string>}              - Full accumulated response
 */
const streamCompletion = async ({
  systemPrompt,
  userPrompt,
  model,
  maxTokens = 1024,
  temperature = 0.2,
  onChunk,
  io,
  socketRoom,
  socketEvent = 'agent:patch:chunk',
}) => {
  const ai = getClient();
  const chosenModel = (process.env.LLM_MODEL || 'llama-3.1-8b-instant').replace(/[\u2013\u2014]/g, '-').trim();

  const stream = await ai.chat.completions.create({
    model: (chosenModel || 'llama-3.1-8b-instant').replace(/[\u2010-\u2015\u2212]/g, '-'),
    temperature,
    max_tokens: maxTokens,
    stream: true,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  });

  let fullText = '';

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content || '';
    if (!delta) continue;

    fullText += delta;

    // Call the local callback if provided
    if (typeof onChunk === 'function') {
      onChunk(delta);
    }

    // Emit token to connected frontend via Socket.IO
    if (io && socketRoom && delta) {
      io.to(socketRoom).emit(socketEvent, { chunk: delta, accumulated: fullText });
    }
  }

  return fullText;
};

// ─── JSON Extraction Helper ───────────────────────────────────────────────────

/**
 * extractJSON
 * Safely extracts the first JSON object from an LLM text response.
 * LLMs often wrap JSON in markdown code fences - this strips them.
 *
 * @param {string} text - Raw LLM response
 * @returns {object|null}
 */
const extractJSON = (text) => {
  try {
    // Strip markdown code fences
    const cleaned = text
      .replace(/```json\s*/gi, '')
      .replace(/```\s*/g, '')
      .trim();

    // Find the first { ... } block
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;

    return JSON.parse(match[0]);
  } catch {
    return null;
  }
};

module.exports = {
  getClient,
  checkLLMHealth,
  generateCompletion,
  streamCompletion,
  extractJSON,
};
