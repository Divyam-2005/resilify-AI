/**
 * Resilify AI Desktop — Minimal Context-Isolated Preload Bridge
 * Exposes read-only desktop metadata and safe native titlebar theme syncing.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld(
  '__RESILIFY_DESKTOP__',
  Object.freeze({
    isDesktop: true,
    platform: process.platform,
    versions: Object.freeze({
      electron: process.versions.electron || '',
      node: process.versions.node || '',
    }),
    setTheme: (theme) => {
      const normalized = theme === 'light' ? 'light' : 'dark';
      ipcRenderer.send('resilify:set-theme', normalized);
    },
  })
);
