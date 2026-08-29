/**
 * Resilify AI — Phase 4 Webhook Verification Script
 * Sends a mock incident/crash payload to the webhook endpoint.
 * Run with: node test-webhook.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const PORT = process.env.PORT || 5000;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET;

const MOCK_PAYLOADS = [
  {
    service: 'payment-service',
    error: `UnhandledPromiseRejectionWarning: TypeError: Cannot read properties of undefined (reading 'userId')
    at processPayment (/app/src/services/paymentService.js:45:23)
    at async PaymentController.charge (/app/src/controllers/paymentController.js:28:5)`,
  },
  {
    serviceName: 'auth-service',
    rawLog: `JsonWebTokenError: TokenExpiredError: jwt expired
    at /jwt/sign.js:89:21
    at /app/src/middleware/auth.js:14:5
    at Layer.handle [as handle_request] (express/lib/router/layer.js:95:5)`,
  },
  {
    app: 'user-service',
    stack: `MongooseServerSelectionError: connect ETIMEDOUT
    at new MongooseServerSelectionError (node_modules/mongoose/lib/error/serverSelection.js:22:11)
    at Connection.openUri (node_modules/mongoose/lib/connection.js:825:32)
    at /app/src/config/db.js:12:18`,
  }
];

async function runTest() {
  console.log('🧪 Starting Resilify AI Webhook Verification Test...');
  console.log(`🔗 Target URL: http://localhost:${PORT}/api/webhooks`);

  // 1. Attempt to register a default test user first (so there's always a user in the database)
  try {
    const registerUrl = `http://localhost:${PORT}/api/auth/register`;
    const regRes = await fetch(registerUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test SRE User',
        email: 'test-sre@resilify.ai',
        password: 'Password123!',
      }),
    });
    const regData = await regRes.json();
    if (regRes.ok && regData.success) {
      console.log('👤 Created default test SRE user account.');
    } else {
      console.log('ℹ️  Default test SRE user registration skipped (probably already exists or validation failed).');
    }
  } catch (err) {
    console.log('ℹ️  Default test SRE user registration skipped:', err.message);
  }

  // 2. Select a payload to test (e.g. the first one)
  const payload = MOCK_PAYLOADS[0];
  console.log('\n📦 Testing Payload:', JSON.stringify(payload, null, 2));

  const headers = {
    'Content-Type': 'application/json',
  };

  // Attach webhook secret if defined in .env
  if (WEBHOOK_SECRET) {
    console.log(`🔐 Attaching WEBHOOK_SECRET: ${WEBHOOK_SECRET.slice(0, 4)}...`);
    headers['x-webhook-secret'] = WEBHOOK_SECRET;
  } else {
    console.log('🔓 No WEBHOOK_SECRET configured in .env. Sending request without authorization header.');
  }

  try {
    const url = `http://localhost:${PORT}/api/webhooks`;
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const data = await response.json();

    console.log(`\n📨 Response Status: ${response.status} ${response.statusText}`);
    console.log('📄 Response Body:', JSON.stringify(data, null, 2));

    if (response.ok && data.success) {
      console.log('\n✅ SUCCESS: Ingestion and AI diagnostic pipeline triggered successfully.');
      console.log(`📂 Saved Incident ID: ${data.data._id}`);
      console.log(`🏷️  Title: ${data.data.title}`);
      console.log(`🔴 Severity: ${data.data.severity}`);
      console.log(`⚠️  Root Cause: ${data.data.rootCause || 'No root cause identified'}`);
    } else {
      console.error('\n❌ FAILED: Webhook request returned an error response.');
      process.exit(1);
    }
  } catch (error) {
    console.error('\n❌ FAILED: Unable to send request to webhook endpoint.', error.message);
    console.error('Make sure the backend server is running on the correct port and MongoDB is connected.');
    process.exit(1);
  }
}

runTest();
