/**
 * Resilify AI — Patch Synthesis Agent (Phase 2 — Full Implementation)
 *
 * Prompts qwen2.5-coder to generate a clean, safe code fix.
 * Support streaming via Socket.IO directly to the frontend.
 */

'use strict';

const { streamCompletion } = require('../services/localAiService');

const SYSTEM_PROMPT = `You are a world-class SRE agent and software patch developer.
Analyze the incident root cause and the stack trace.
Produce a code-level patch.
You MUST output your response in this exact block-tag format:

[ORIGINAL_CODE]
// Paste the original broken code here. Keep it short.
[PROPOSED_PATCH]
// Paste the suggested fixed code here. Keep it clean and safe.
[VERIFICATION]
// Provide one or more terminal commands to verify the patch, one command per line.

Rules:
- Make sure to use the exact labels: [ORIGINAL_CODE], [PROPOSED_PATCH], and [VERIFICATION].
- Do not add conversational intro or outro text outside these tags.
- The proposed patch should specifically resolve the identified error.`;

/**
 * Fallback patch synthesis when LLM is offline or fails.
 */
const ruleBasedPatch = (rcaResult, rawLog) => {
  return {
    originalCode: `// Original code could not be loaded. Refer to raw stack trace.\n// Line containing error details: ${rcaResult.rootCause}`,
    proposedPatch: `// Fallback Resolution Path:\n// Please verify your environment configurations.\n// Check MONGODB_URI/JWT_SECRET values in your .env file.`,
    verificationCommands: ['npm run test', 'node -v'],
    usedFallback: true,
  };
};

/**
 * Parse the structured output from the LLM.
 */
const parsePatchResponse = (text) => {
  const originalMatch = text.match(/\[ORIGINAL_CODE\]\s*([\s\S]*?)(?=\[PROPOSED_PATCH\]|$)/i);
  const patchMatch = text.match(/\[PROPOSED_PATCH\]\s*([\s\S]*?)(?=\[VERIFICATION\]|$)/i);
  const verificationMatch = text.match(/\[VERIFICATION\]\s*([\s\S]*)$/i);

  const originalCode = originalMatch ? originalMatch[1].trim() : '// Original code section not found.';
  const proposedPatch = patchMatch ? patchMatch[1].trim() : '// Proposed patch section not found.';
  
  const verificationText = verificationMatch ? verificationMatch[1].trim() : 'npm test';
  const verificationCommands = verificationText
    .split('\n')
    .map(cmd => cmd.replace(/^\/\//, '').trim())
    .filter(cmd => cmd.length > 0);

  return { originalCode, proposedPatch, verificationCommands };
};

/**
 * synthesizePatch
 * Main entry point.
 */
const synthesizePatch = async ({ rcaResult, rawLog, llmOnline = true, io, socketRoom }) => {
  if (llmOnline) {
    try {
      const userPrompt = `Root Cause: ${rcaResult.rootCause}
Affected Function: ${rcaResult.affectedFunction}
Fix Hint: ${rcaResult.fixHint || 'Check input validation and environment configs'}

Raw Stack Trace:
${rawLog.slice(0, 1500)}

Synthesize the original broken code, proposed patch, and verification commands.`;

      // Use streamCompletion so frontend gets real-time tokens
      const fullText = await streamCompletion({
        systemPrompt: SYSTEM_PROMPT,
        userPrompt,
        maxTokens: 1024,
        temperature: 0.2,
        io,
        socketRoom,
        socketEvent: 'agent:patch:chunk',
      });

      const parsed = parsePatchResponse(fullText);
      return {
        ...parsed,
        usedFallback: false,
      };
    } catch (err) {
      console.warn('[PatchAgent] LLM streaming call failed, using rule-based fallback:', err.message);
    }
  }

  console.log('[PatchAgent] Using rule-based fallback patch synthesis.');
  return ruleBasedPatch(rcaResult, rawLog);
};

module.exports = { synthesizePatch, parsePatchResponse };
