/**
 * Resilify AI Desktop — Automated Local Host Smoke Test
 *
 * Verifies the packaged desktop host server boots on 127.0.0.1:0 with zero-config
 * local JSON storage, serves the Next.js export (including dynamic `/incidents/[id]`),
 * issues a local workspace session, persists an incident, and cleans up gracefully.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { startDesktopServer } = require('../server');

async function runSmoke() {
  const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'resilify-desktop-smoke-'));
  const bundleRoot = path.resolve(__dirname, '../bundle');
  const backendDir = fs.existsSync(path.join(bundleRoot, 'backend', 'src', 'app.js'))
    ? path.join(bundleRoot, 'backend')
    : path.resolve(__dirname, '../../backend');
  const webDir = fs.existsSync(path.join(bundleRoot, 'web', 'index.html'))
    ? path.join(bundleRoot, 'web')
    : path.resolve(__dirname, '../../frontend/out');

  let handle;
  try {
    handle = await startDesktopServer({
      userDataDir: tempUserData,
      backendDir,
      webDir,
    });

    const { origin } = handle;
    console.log(`Desktop smoke server listening on ${origin}`);

    // 1. Health check reports local-file storage connected
    const healthRes = await fetch(`${origin}/api/system/health`);
    assert.strictEqual(healthRes.status, 200);
    const health = await healthRes.json();
    assert.strictEqual(health.storage.mode, 'local-file');
    assert.strictEqual(health.storage.connected, true);
    assert.strictEqual(health.storage.label, 'Local Workspace');

    // 2. Local workspace session succeeds & JWT secret persisted on disk
    assert.ok(fs.existsSync(path.join(tempUserData, 'jwt.secret')));
    const sessionRes = await fetch(`${origin}/api/auth/local-session`, { method: 'POST' });
    assert.strictEqual(sessionRes.status, 200);
    const session = await sessionRes.json();
    assert.ok(session.token);

    // 3. Static frontend routes (including dynamic /incidents/<id>) serve HTML on same origin
    const homeRes = await fetch(`${origin}/`);
    assert.strictEqual(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.ok(homeHtml.includes('Resilify'));

    const consoleRes = await fetch(`${origin}/console`);
    assert.strictEqual(consoleRes.status, 200);

    const dynamicRes = await fetch(`${origin}/incidents/65a1b2c3d4e5f60708090a1b`);
    assert.strictEqual(dynamicRes.status, 200);

    // 4. Analyze incident in demoMode + verify persistence in workspace-db.json
    const analyzeRes = await fetch(`${origin}/api/incidents/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify({
        serviceName: 'desktop-smoke-service',
        rawLog: 'TypeError: Cannot read properties of undefined (reading id)\n    at charge (/app/src/pay.js:42:9)',
        demoMode: true,
        runSandbox: true,
      }),
    });
    assert.strictEqual(analyzeRes.status, 201);
    const analyzed = await analyzeRes.json();
    assert.ok(analyzed.data._id);
    assert.strictEqual(analyzed.data.verificationResult.success, true);

    const metricsRes = await fetch(`${origin}/api/metrics`);
    const metrics = await metricsRes.json();
    assert.strictEqual(metrics.metrics.totalIncidents, 1);
    assert.strictEqual(metrics.metrics.storageMode, 'local-file');

    console.log('✅ Desktop smoke test passed (health, local-session, static/dynamic routes, persistence, sandbox, metrics).');
  } finally {
    if (handle) await handle.close();
    fs.rmSync(tempUserData, { recursive: true, force: true });
  }
}

runSmoke().catch((err) => {
  console.error('❌ Desktop smoke test failed:', err);
  process.exit(1);
});
