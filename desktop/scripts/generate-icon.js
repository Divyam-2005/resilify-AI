/**
 * Resilify AI Desktop — Pure-JS Anti-Aliased PNG & Windows ICO Generator
 *
 * Generates `desktop/assets/icon.png` (256x256 RGBA) and `desktop/assets/icon.ico`
 * (256x256 + 64x64 + 32x32 PNG-in-ICO frames) using only Node.js built-ins (`zlib`, `fs`).
 * Zero native addons or external image tools required.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    sig,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Renders the Resilify AI orbital halo + 4-point spark emblem on a midnight-slate rounded tile.
 */
function renderResilifyIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const half = size * 0.5;
  const cornerR = size * 0.22;
  const boxHalf = size * 0.465;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5 - half;
      const py = y + 0.5 - half;

      // Signed distance to rounded square background tile
      const qx = Math.abs(px) - (boxHalf - cornerR);
      const qy = Math.abs(py) - (boxHalf - cornerR);
      const sdBox =
        Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - cornerR;
      const tileAlpha = 1 - smoothstep(-1.1, 1.1, sdBox);

      if (tileAlpha <= 0.001) {
        continue;
      }

      // Normalized coords in [-1, 1]
      const nx = px / half;
      const ny = py / half;
      const dist = Math.hypot(nx, ny);
      const angle = Math.atan2(ny, nx);

      // Midnight slate canvas gradient (#07090F -> #101A2C)
      const bgGrad = clamp01((nx * -0.35 + ny * -0.45 + 0.75) * 0.75);
      let r = mix(7, 20, bgGrad);
      let g = mix(10, 31, bgGrad);
      let b = mix(17, 50, bgGrad);

      // Subtle inner tile rim highlight
      const rim = Math.exp(-Math.abs(sdBox + 1.5) * 0.75) * 0.22;
      r += 140 * rim;
      g += 170 * rim;
      b += 220 * rim;

      // Interlocking luminous orbital ring (radius ~0.58)
      const ringR = 0.57 + 0.032 * Math.sin(angle * 2 - 0.5);
      const dRing = Math.abs(dist - ringR);
      const wave = 0.5 + 0.5 * Math.sin(angle * 2 + 0.65);

      // Blend eucalyptus-teal (#5EC4B6) <-> mist-periwinkle (#7B96E8)
      const auraR = mix(94, 123, wave);
      const auraG = mix(196, 150, wave);
      const auraB = mix(182, 232, wave);

      const outerGlow = Math.exp(-dRing * dRing * 32) * 0.48;
      const coreBand = 1 - smoothstep(0.055, 0.095, dRing);
      const specLine = Math.exp(-dRing * 28) * 0.65;

      r = mix(r, auraR, clamp01(outerGlow));
      g = mix(g, auraG, clamp01(outerGlow));
      b = mix(b, auraB, clamp01(outerGlow));

      r = mix(r, mix(auraR, 238, 0.28), coreBand * 0.92);
      g = mix(g, mix(auraG, 246, 0.28), coreBand * 0.92);
      b = mix(b, mix(auraB, 255, 0.28), coreBand * 0.92);

      r += (242 - r) * specLine * 0.55;
      g += (248 - g) * specLine * 0.55;
      b += (255 - b) * specLine * 0.55;

      // Central 4-point Astroid spark (|x|^0.58 + |y|^0.58 <= R)
      const starMetric = Math.pow(Math.abs(nx), 0.58) + Math.pow(Math.abs(ny), 0.58);
      const outerStar = 1 - smoothstep(0.46, 0.505, starMetric);
      const innerCut = 1 - smoothstep(0.30, 0.34, starMetric);
      const starGlow = Math.exp(-Math.max(0, starMetric - 0.45) * 9) * 0.25;

      r += (230 - r) * starGlow;
      g += (245 - g) * starGlow;
      b += (255 - b) * starGlow;

      // Pearl white outer star
      r = mix(r, 242, outerStar * 0.95);
      g = mix(g, 248, outerStar * 0.95);
      b = mix(b, 255, outerStar * 0.95);

      // Deep slate inner diamond core
      r = mix(r, 17, innerCut * 0.92);
      g = mix(g, 29, innerCut * 0.92);
      b = mix(b, 48, innerCut * 0.92);

      const idx = (y * size + x) * 4;
      buf[idx] = Math.min(255, Math.max(0, Math.round(r)));
      buf[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
      buf[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
      buf[idx + 3] = Math.min(255, Math.max(0, Math.round(tileAlpha * 255)));
    }
  }

  return buf;
}

function buildIcoFromPngFrames(frames) {
  const count = frames.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, png } of frames) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // color palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...frames.map((f) => f.png)]);
}

function generateIcons() {
  const assetsDir = path.resolve(__dirname, '../assets');
  fs.mkdirSync(assetsDir, { recursive: true });

  const sizes = [256, 64, 32];
  const frames = sizes.map((size) => ({
    size,
    png: encodeRgbaToPng(size, size, renderResilifyIconRgba(size)),
  }));

  const pngPath = path.join(assetsDir, 'icon.png');
  const icoPath = path.join(assetsDir, 'icon.ico');

  fs.writeFileSync(pngPath, frames[0].png);
  fs.writeFileSync(icoPath, buildIcoFromPngFrames(frames));

  console.log(`Generated desktop icons: ${pngPath} (${frames[0].png.length}B), ${icoPath}`);
}

if (require.main === module) {
  generateIcons();
}

module.exports = { generateIcons };
