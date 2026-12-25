/**
 * Resilify AI Desktop — Staging Bundle Builder
 *
 * 1. Generates valid PNG + Windows ICO icons (`desktop/assets/icon.png`, `icon.ico`).
 * 2. Exports the Next.js frontend statically with `NEXT_DESKTOP_BUILD=1` -> `frontend/out`.
 * 3. Copies `frontend/out` -> `desktop/bundle/web`.
 * 4. Copies `backend/src`, `backend/package.json`, `backend/package-lock.json` -> `desktop/bundle/backend`
 *    (strictly excluding `.env`, `test/`, and devDependencies) and installs production dependencies.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { generateIcons } = require('./generate-icon');

const REPO_ROOT = path.resolve(__dirname, '../..');
const FRONTEND_DIR = path.join(REPO_ROOT, 'frontend');
const BACKEND_DIR = path.join(REPO_ROOT, 'backend');
const DESKTOP_DIR = path.join(REPO_ROOT, 'desktop');
const BUNDLE_DIR = path.join(DESKTOP_DIR, 'bundle');
const WEB_OUT_DIR = path.join(BUNDLE_DIR, 'web');
const BACKEND_OUT_DIR = path.join(BUNDLE_DIR, 'backend');

const runCommand = (cmd, args, opts = {}) => {
  if (cmd === 'npm' && process.env.npm_execpath) {
    console.log(`\n> npm ${args.join(' ')} (cwd: ${opts.cwd || process.cwd()})`);
    const result = spawnSync(process.execPath, [process.env.npm_execpath, ...args], {
      stdio: 'inherit',
      shell: false,
      ...opts,
    });
    if (result.status !== 0) {
      throw new Error(`Command failed (${result.status}): npm ${args.join(' ')}`);
    }
    return;
  }

  const isWin = process.platform === 'win32';
  const executable = isWin && (cmd === 'npm' || cmd === 'npx') ? `${cmd}.cmd` : cmd;
  console.log(`\n> ${executable} ${args.join(' ')} (cwd: ${opts.cwd || process.cwd()})`);
  const result = isWin && executable.endsWith('.cmd')
    ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', executable, ...args], {
        stdio: 'inherit',
        shell: false,
        ...opts,
      })
    : spawnSync(executable, args, {
        stdio: 'inherit',
        shell: false,
        ...opts,
      });
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${executable} ${args.join(' ')}`);
  }
};

const copyRecursive = (src, dest) => {
  fs.cpSync(src, dest, { recursive: true, force: true });
};

function main() {
  const skipBackendInstall = process.argv.includes('--skip-backend-install');
  const skipFrontendBuild = process.argv.includes('--skip-frontend-build');

  // 1. Generate desktop icons
  generateIcons();

  // 2. Build static Next.js desktop export (gated behind NEXT_DESKTOP_BUILD=1)
  if (!skipFrontendBuild) {
    fs.rmSync(path.join(FRONTEND_DIR, '.next'), { recursive: true, force: true });
    fs.rmSync(path.join(FRONTEND_DIR, 'out'), { recursive: true, force: true });

    runCommand('npm', ['run', 'build'], {
      cwd: FRONTEND_DIR,
      env: {
        ...process.env,
        NEXT_DESKTOP_BUILD: '1',
        NEXT_PUBLIC_API_URL: '',
      },
    });
  }

  const frontendExportDir = path.join(FRONTEND_DIR, 'out');
  if (!fs.existsSync(path.join(frontendExportDir, 'index.html'))) {
    throw new Error(`Expected static export at ${frontendExportDir} but index.html was not found.`);
  }

  // 3. Stage clean desktop/bundle/ directory
  fs.rmSync(BUNDLE_DIR, { recursive: true, force: true });
  fs.mkdirSync(WEB_OUT_DIR, { recursive: true });
  fs.mkdirSync(BACKEND_OUT_DIR, { recursive: true });

  copyRecursive(frontendExportDir, WEB_OUT_DIR);

  // Copy only backend runtime files (never .env, tests, or dev tools)
  copyRecursive(path.join(BACKEND_DIR, 'src'), path.join(BACKEND_OUT_DIR, 'src'));
  fs.copyFileSync(
    path.join(BACKEND_DIR, 'package.json'),
    path.join(BACKEND_OUT_DIR, 'package.json')
  );
  const lockfile = path.join(BACKEND_DIR, 'package-lock.json');
  if (fs.existsSync(lockfile)) {
    fs.copyFileSync(lockfile, path.join(BACKEND_OUT_DIR, 'package-lock.json'));
  }

  // 4. Install production-only backend dependencies into desktop/bundle/backend
  if (!skipBackendInstall) {
    const installArgs = fs.existsSync(path.join(BACKEND_OUT_DIR, 'package-lock.json'))
      ? ['ci', '--omit=dev', '--prefer-offline', '--no-audit', '--no-fund']
      : ['install', '--omit=dev', '--prefer-offline', '--no-audit', '--no-fund'];
    runCommand('npm', installArgs, { cwd: BACKEND_OUT_DIR });
  }

  console.log(`\n✅ Desktop bundle prepared cleanly at ${BUNDLE_DIR}`);
}

main();
