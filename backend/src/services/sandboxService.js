/**
 * Resilify AI - Hardened Patch Verification Sandbox Service (v2)
 *
 * Security & Correctness Guarantees:
 * - Zero `child_process.exec` and zero `shell: true` (eliminates RCE vulnerability).
 * - Strict command allowlist with shell-metacharacter rejection.
 * - Executes inside an ephemeral isolated temp directory (always cleaned up).
 * - Runs real V8 syntax verification (`node --check`) and Node assertion tests (`node --test`)
 *   against the synthesized patch rather than an unconditional exit-0 stub.
 * - Enforces execution timeouts, output byte caps, and AbortSignal cancellation.
 * - Streams live stdout/stderr chunks via `onStdout` for SSE (`sandbox:stdout`).
 */
'use strict';

const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const AppError = require('../utils/AppError');
const { createAbortError } = require('./localAiService');

const SHELL_METACHAR_REGEX = /[;&|`$><\r\n]/;

const ALLOWED_COMMANDS = Object.freeze({
  'sandbox:verify': { mode: 'sandbox-assertions', label: 'sandbox:verify' },
  'node --check': { mode: 'sandbox-syntax', label: 'node --check' },
  'node --test': { mode: 'sandbox-assertions', label: 'node --test' },
  'node -v': { mode: 'allowlisted-command', label: 'node -v', args: ['-v'] },
  'node --version': { mode: 'allowlisted-command', label: 'node --version', args: ['--version'] },
  // Legacy alias safely remapped to real isolated patch verification (never runs backend stub)
  'npm test': { mode: 'sandbox-assertions', label: 'sandbox:verify (mapped from npm test)' },
});

const getAllowedCommandNames = () => Object.keys(ALLOWED_COMMANDS);

const getSandboxTimeoutMs = () => {
  const parsed = parseInt(process.env.SANDBOX_TIMEOUT_MS, 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 30000) : 10000;
};

const getMaxOutputBytes = () => {
  const parsed = parseInt(process.env.SANDBOX_MAX_OUTPUT_BYTES, 10);
  return Number.isFinite(parsed) && parsed >= 1024 ? Math.min(parsed, 131072) : 32768;
};

/**
 * Validates command against strict allowlist and rejects shell metacharacters.
 */
const resolveAllowedCommand = (rawCommand) => {
  const normalized = String(rawCommand || 'sandbox:verify').trim().replace(/\s+/g, ' ');

  if (SHELL_METACHAR_REGEX.test(normalized)) {
    throw new AppError(
      'Disallowed shell metacharacters detected in verification command.',
      400,
      'COMMAND_NOT_ALLOWED',
      { command: normalized, allowedCommands: getAllowedCommandNames() }
    );
  }

  const entry = ALLOWED_COMMANDS[normalized];
  if (!entry) {
    throw new AppError(
      `Verification command '${normalized}' is not in the sandbox allowlist.`,
      400,
      'COMMAND_NOT_ALLOWED',
      { command: normalized, allowedCommands: getAllowedCommandNames() }
    );
  }

  return { normalized, ...entry };
};

/**
 * Spawns Node with `shell: false`, strict timeout, output size cap, and AbortSignal cancellation.
 */
const spawnBoundedNode = ({ args, cwd, timeoutMs, maxOutputBytes, onStdout, signal }) =>
  new Promise((resolve, reject) => {
    if (signal && signal.aborted) {
      return reject(createAbortError(signal.reason));
    }

    const startTime = Date.now();
    // Inside packaged Electron apps, run process.execPath as pure Node.js so
    // users never need Node.js installed separately on their PC.
    const isElectron = Boolean(
      (process.versions && process.versions.electron) || process.env.RESILIFY_ELECTRON === '1'
    );
    // Minimal sanitized environment (does not expose secrets like MONGODB_URI or JWT_SECRET)
    const safeEnv = {
      PATH: process.env.PATH || '',
      NODE_ENV: 'test',
      SYSTEMROOT: process.env.SYSTEMROOT || '',
      TEMP: os.tmpdir(),
      TMP: os.tmpdir(),
      ...(isElectron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
    };

    const child = spawn(process.execPath, args, {
      cwd,
      env: safeEnv,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let totalBytes = 0;
    let truncated = false;
    let timedOut = false;
    let aborted = false;
    let settled = false;

    const killChild = () => {
      if (!child.killed) {
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
        setTimeout(() => {
          if (!child.killed) {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
          }
        }, 500).unref();
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killChild();
    }, timeoutMs);

    const onAbort = () => {
      aborted = true;
      killChild();
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const handleChunk = (streamName, buf) => {
      if (truncated) return;
      const remaining = maxOutputBytes - totalBytes;
      if (remaining <= 0) {
        truncated = true;
        killChild();
        return;
      }

      let slice = buf;
      if (buf.length > remaining) {
        slice = buf.subarray(0, remaining);
        truncated = true;
      }

      totalBytes += slice.length;
      const text = slice.toString('utf8');

      if (streamName === 'stdout') {
        stdout += text;
      } else {
        stderr += text;
      }

      if (typeof onStdout === 'function' && text) {
        onStdout({ stream: streamName, chunk: text });
      }

      if (truncated) {
        const notice = '\n[sandbox] Output cap exceeded; process terminated.\n';
        stderr += notice;
        if (typeof onStdout === 'function') {
          onStdout({ stream: 'stderr', chunk: notice });
        }
        killChild();
      }
    };

    child.stdout.on('data', (buf) => handleChunk('stdout', buf));
    child.stderr.on('data', (buf) => handleChunk('stderr', buf));

    const cleanup = () => {
      clearTimeout(timer);
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      cleanup();

      if (aborted) {
        return reject(createAbortError(signal?.reason || 'Sandbox execution aborted'));
      }

      const durationMs = Date.now() - startTime;
      const exitCode = timedOut ? 124 : code ?? 1;

      resolve({
        exitCode,
        stdout,
        stderr: timedOut
          ? `${stderr}\n[sandbox] Execution timed out after ${timeoutMs}ms.`.trim()
          : stderr,
        durationMs,
        truncated,
        timedOut,
      });
    });
  });

/**
 * Generates an isolated Node built-in test suite (`node:test` + `node:assert/strict`)
 * that validates real patch syntax, non-trivial diff, absence of broken fallback stubs,
 * and V8 compilation inside `node:vm`.
 */
const buildAssertionTestSource = () => `'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const patchSource = fs.readFileSync(path.join(__dirname, 'patch.js'), 'utf8');
const originalSource = fs.readFileSync(path.join(__dirname, 'original.js'), 'utf8');

test('patch is non-empty and contains executable code', () => {
  const nonCommentLines = patchSource
    .split(/\\r?\\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('//'));
  assert.ok(nonCommentLines.length > 0, 'Proposed patch must contain executable code beyond comments');
});

test('patch does not contain unresolved placeholder markers', () => {
  assert.doesNotMatch(
    patchSource,
    /Proposed patch section not found|Original code section not found|Original code could not be loaded/i,
    'Patch contains unresolved placeholder text'
  );
});

test('patch modifies original failing code', () => {
  if (originalSource.trim().length > 0) {
    assert.notEqual(
      patchSource.trim(),
      originalSource.trim(),
      'Proposed patch is identical to original broken code'
    );
  }
});

test('patch compiles cleanly under V8 parser (vm.Script)', () => {
  // Wrap in async function body fallback if top-level await or return exists; try direct first
  let compiled = false;
  try {
    new vm.Script(patchSource, { filename: 'proposed-patch.js' });
    compiled = true;
  } catch (directErr) {
    try {
      new vm.Script('async function __resilifyWrap__() {\\n' + patchSource + '\\n}', {
        filename: 'proposed-patch.js',
      });
      compiled = true;
    } catch {
      throw directErr;
    }
  }
  assert.equal(compiled, true);
});
`;

/**
 * Parses pass/fail counts from Node's built-in TAP test runner output.
 */
const parseTapSummary = (stdout, exitCode) => {
  const passMatch = stdout.match(/#\s*pass\s+(\d+)/i);
  const failMatch = stdout.match(/#\s*fail\s+(\d+)/i);
  const totalMatch = stdout.match(/#\s*tests\s+(\d+)/i);

  if (passMatch || failMatch || totalMatch) {
    const passed = passMatch ? parseInt(passMatch[1], 10) : 0;
    const failed = failMatch ? parseInt(failMatch[1], 10) : 0;
    const total = totalMatch ? parseInt(totalMatch[1], 10) : passed + failed;
    return { passed, failed, total };
  }

  return exitCode === 0
    ? { passed: 1, failed: 0, total: 1 }
    : { passed: 0, failed: 1, total: 1 };
};

/**
 * Executes allowlisted patch verification in an isolated ephemeral temp directory.
 *
 * @param {object} opts
 * @param {string} [opts.command='sandbox:verify']
 * @param {string} [opts.proposedPatch='']
 * @param {string} [opts.originalCode='']
 * @param {Function} [opts.onStdout]
 * @param {AbortSignal} [opts.signal]
 */
const runVerification = async ({
  command = 'sandbox:verify',
  proposedPatch = '',
  originalCode = '',
  onStdout,
  signal,
} = {}) => {
  const spec = resolveAllowedCommand(command);
  const timeoutMs = getSandboxTimeoutMs();
  const maxOutputBytes = getMaxOutputBytes();
  const overallStart = Date.now();

  if (signal && signal.aborted) {
    throw createAbortError(signal.reason);
  }

  // Simple allowlisted Node info command (e.g. `node -v`)
  if (spec.mode === 'allowlisted-command') {
    const run = await spawnBoundedNode({
      args: spec.args,
      cwd: os.tmpdir(),
      timeoutMs,
      maxOutputBytes,
      onStdout,
      signal,
    });

    const success = run.exitCode === 0 && !run.truncated;
    return {
      success,
      command: spec.label,
      mode: spec.mode,
      exitCode: run.exitCode,
      stdout: run.stdout.trim(),
      stderr: run.stderr.trim(),
      durationMs: run.durationMs,
      duration: `${run.durationMs}ms`,
      truncated: run.truncated,
      assertions: { passed: success ? 1 : 0, failed: success ? 0 : 1, total: 1 },
      message: success ? 'Allowlisted command succeeded.' : 'Allowlisted command failed.',
      verifiedAt: new Date(),
    };
  }

  // Ephemeral isolated directory for patch syntax + assertion verification
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'resilify-sandbox-'));

  try {
    const patchFile = path.join(tempDir, 'patch.js');
    const origFile = path.join(tempDir, 'original.js');
    const testFile = path.join(tempDir, 'verify.test.js');

    await Promise.all([
      fs.writeFile(patchFile, String(proposedPatch || ''), 'utf8'),
      fs.writeFile(origFile, String(originalCode || ''), 'utf8'),
      fs.writeFile(testFile, buildAssertionTestSource(), 'utf8'),
    ]);

    const emit = (stream, chunk) => {
      if (typeof onStdout === 'function') {
        onStdout({ stream, chunk });
      }
    };

    if (spec.mode === 'sandbox-syntax') {
      emit('stdout', `$ node --check patch.js\n`);
      const syntaxRun = await spawnBoundedNode({
        args: ['--check', patchFile],
        cwd: tempDir,
        timeoutMs,
        maxOutputBytes,
        onStdout,
        signal,
      });

      const ok = syntaxRun.exitCode === 0 && String(proposedPatch || '').trim().length > 0 && !syntaxRun.truncated;
      const finalStdout = ok
        ? `${syntaxRun.stdout}[sandbox] V8 syntax check passed (0 syntax errors).`.trim()
        : syntaxRun.stdout.trim();
      const finalStderr =
        !ok && !syntaxRun.stderr && String(proposedPatch || '').trim().length === 0
          ? 'Proposed patch is empty.'
          : syntaxRun.stderr.trim();

      if (ok) emit('stdout', '[sandbox] V8 syntax check passed (0 syntax errors).\n');

      const durationMs = Date.now() - overallStart;
      return {
        success: ok,
        command: spec.label,
        mode: spec.mode,
        exitCode: ok ? 0 : syntaxRun.exitCode || 1,
        stdout: finalStdout,
        stderr: finalStderr,
        durationMs,
        duration: `${durationMs}ms`,
        truncated: syntaxRun.truncated,
        assertions: { passed: ok ? 1 : 0, failed: ok ? 0 : 1, total: 1 },
        message: ok ? 'Patch syntax verification passed.' : 'Patch syntax verification failed.',
        verifiedAt: new Date(),
      };
    }

    // Full isolated sandbox verification: syntax check + Node test runner assertions
    emit('stdout', `$ ${spec.label}\n[sandbox] Step 1/2: Running V8 syntax check (node --check)...\n`);

    const syntaxRun = await spawnBoundedNode({
      args: ['--check', patchFile],
      cwd: tempDir,
      timeoutMs: Math.floor(timeoutMs / 2),
      maxOutputBytes,
      onStdout,
      signal,
    });

    if (syntaxRun.exitCode !== 0 || syntaxRun.truncated) {
      const durationMs = Date.now() - overallStart;
      return {
        success: false,
        command: spec.label,
        mode: spec.mode,
        exitCode: syntaxRun.exitCode || 1,
        stdout: syntaxRun.stdout.trim(),
        stderr: syntaxRun.stderr.trim(),
        durationMs,
        duration: `${durationMs}ms`,
        truncated: syntaxRun.truncated,
        assertions: { passed: 0, failed: 1, total: 1 },
        message: 'Sandbox verification failed during syntax check.',
        verifiedAt: new Date(),
      };
    }

    emit('stdout', '[sandbox] Step 1/2 passed.\n[sandbox] Step 2/2: Executing isolated patch assertions (node --test)...\n');

    const remainingTimeout = Math.max(1500, timeoutMs - (Date.now() - overallStart));
    const testRun = await spawnBoundedNode({
      args: ['--test', '--test-reporter=tap', testFile],
      cwd: tempDir,
      timeoutMs: remainingTimeout,
      maxOutputBytes,
      onStdout,
      signal,
    });

    const assertions = parseTapSummary(testRun.stdout, testRun.exitCode);
    const success = testRun.exitCode === 0 && assertions.failed === 0 && !testRun.truncated;
    const durationMs = Date.now() - overallStart;

    return {
      success,
      command: spec.label,
      mode: spec.mode,
      exitCode: testRun.exitCode,
      stdout: `${syntaxRun.stdout}\n${testRun.stdout}`.trim(),
      stderr: `${syntaxRun.stderr}\n${testRun.stderr}`.trim(),
      durationMs,
      duration: `${durationMs}ms`,
      truncated: syntaxRun.truncated || testRun.truncated,
      assertions,
      message: success
        ? `Sandbox verification passed (${assertions.passed}/${assertions.total} assertions).`
        : `Sandbox verification failed (${assertions.failed}/${assertions.total} assertions failed).`,
      verifiedAt: new Date(),
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
};

module.exports = {
  runVerification,
  resolveAllowedCommand,
  getAllowedCommandNames,
  ALLOWED_COMMANDS,
};
