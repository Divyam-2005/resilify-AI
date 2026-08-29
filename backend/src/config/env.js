/**
 * Resilify AI — Environment Variable Validator
 * Called at startup to fail-fast if required vars are missing.
 */
const REQUIRED_VARS = [
  'MONGODB_URI',
  'JWT_SECRET',
  'LLM_BASE_URL',
  'LLM_MODEL',
];

const validateEnv = () => {
  const missing = REQUIRED_VARS.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.error(
      `\n❌ STARTUP ERROR: Missing required environment variables:\n   ${missing.join(', ')}\n`
    );
    console.error('   → Copy backend/.env.example to backend/.env and fill in the values.\n');
    process.exit(1);
  }
};

module.exports = { validateEnv };
