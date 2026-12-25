/**
 * Resilify AI — Electron Desktop Main Process
 *
 * - Auto-generates & persists a local JWT_SECRET in `app.getPath('userData')`.
 * - Boots the bundled Resilify backend + Next.js static export on `127.0.0.1:0`
 *   with zero-config atomic JSON storage (`RESILIFY_STORAGE_MODE=local`).
 * - Opens a frameless-styled dark-ready `BrowserWindow` once `/api/health` is healthy.
 * - Cleanly closes the Express server on quit and routes external links to the OS browser.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
const { startDesktopServer } = require('./server');

let mainWindow = null;
let serverHandle = null;
let activeOrigin = '';
let isQuitting = false;

const THEME_OVERLAYS = {
  dark: { color: '#07090F', symbolColor: '#E6EDF3', height: 32 },
  light: { color: '#EEF2F6', symbolColor: '#0F172A', height: 32 },
};

const resolveBundlePaths = () => {
  if (app.isPackaged) {
    const bundleRoot = path.join(process.resourcesPath, 'bundle');
    return {
      backendDir: path.join(bundleRoot, 'backend'),
      webDir: path.join(bundleRoot, 'web'),
    };
  }

  const localBundleRoot = path.join(__dirname, 'bundle');
  const bundledBackend = path.join(localBundleRoot, 'backend');
  const bundledWeb = path.join(localBundleRoot, 'web');

  return {
    backendDir: fs.existsSync(path.join(bundledBackend, 'src', 'app.js'))
      ? bundledBackend
      : path.resolve(__dirname, '../backend'),
    webDir: fs.existsSync(path.join(bundledWeb, 'index.html'))
      ? bundledWeb
      : path.resolve(__dirname, '../frontend/out'),
  };
};

const waitForHealth = async (origin, timeoutMs = 15000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${origin}/api/health`);
      if (res.ok) return true;
    } catch {
      // retry shortly
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('Local Resilify backend did not become healthy in time.');
};

const isLocalUrl = (urlStr) => {
  if (!urlStr || !activeOrigin) return false;
  return urlStr.startsWith(activeOrigin);
};

const createMainWindow = (origin) => {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  const isWinOrLinux = process.platform === 'win32' || process.platform === 'linux';

  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'Resilify AI',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#07090F',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    ...(isWinOrLinux ? { titleBarOverlay: THEME_OVERLAYS.dark } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });

  Menu.setApplicationMenu(null);

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
  });

  // Route external target="_blank" links to the user's system browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !isLocalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  // Prevent accidental full-window navigation away from local origin
  win.webContents.on('will-navigate', (event, url) => {
    if (/^https?:\/\//i.test(url) && !isLocalUrl(url)) {
      event.preventDefault();
      shell.openExternal(url).catch(() => {});
    }
  });

  win.on('closed', () => {
    mainWindow = null;
  });

  win.loadURL(origin);
  return win;
};

// Keep native Windows titlebar overlay synced with Dark / Light theme toggles
ipcMain.on('resilify:set-theme', (_event, theme) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const palette = theme === 'light' ? THEME_OVERLAYS.light : THEME_OVERLAYS.dark;
  mainWindow.setBackgroundColor(palette.color);
  if (typeof mainWindow.setTitleBarOverlay === 'function') {
    try {
      mainWindow.setTitleBarOverlay(palette);
    } catch {
      // ignore on platforms without titleBarOverlay
    }
  }
});

const shutdownServer = async () => {
  if (!serverHandle) return;
  const handle = serverHandle;
  serverHandle = null;
  try {
    await handle.close();
  } catch {
    // ignore shutdown errors
  }
};

// Enforce single desktop instance
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      const { backendDir, webDir } = resolveBundlePaths();
      const userDataDir = app.getPath('userData');

      serverHandle = await startDesktopServer({
        userDataDir,
        backendDir,
        webDir,
      });
      activeOrigin = serverHandle.origin;

      await waitForHealth(activeOrigin, 15000);
      mainWindow = createMainWindow(activeOrigin);
    } catch (err) {
      dialog.showErrorBox(
        'Resilify AI — Startup Error',
        `Unable to start local Resilify AI runtime:\n\n${err?.message || err}`
      );
      await shutdownServer();
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && activeOrigin) {
      mainWindow = createMainWindow(activeOrigin);
    }
  });

  app.on('before-quit', async (event) => {
    if (isQuitting || !serverHandle) return;
    event.preventDefault();
    isQuitting = true;
    await shutdownServer();
    app.quit();
  });

  app.on('window-all-closed', async () => {
    if (process.platform !== 'darwin') {
      await shutdownServer();
      app.quit();
    }
  });
}
