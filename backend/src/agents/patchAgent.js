/**
 * Resilify AI — Patch Synthesis Agent (Phase 1 Stub)
 * Phase 2: Sends structured prompt to local LLM (qwen2.5-coder) to generate code fix.
 *
 * Outputs: side-by-side code blocks (originalCode vs proposedPatch)
 *          + terminal verification commands.
 */

/**
 * synthesizePatch - Stub implementation for Phase 1.
 * @param {object} rcaResult  - Output from rcaAgent.analyzeRootCause()
 * @param {string} rawLog     - Original raw log string
 * @returns {{ proposedPatch, originalCode, verificationCommands }}
 */
const synthesizePatch = async (rcaResult, rawLog) => {
  // TODO Phase 2: Build structured system prompt and call localAiService.streamCompletion()
  return {
    proposedPatch: '// Phase 2: AI-generated patch will appear here.',
    originalCode: '// Phase 2: Extracted original code will appear here.',
    verificationCommands: ['npm test', 'npm run lint'],
  };
};

module.exports = { synthesizePatch };
