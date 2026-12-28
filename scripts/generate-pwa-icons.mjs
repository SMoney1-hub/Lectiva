import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}

function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const primary = [30, 58, 138, 255]; // #1E3A8A
  const white = [255, 255, 255, 255];
  const slate = [226, 232, 240, 255];
  const teal = [45, 212, 191, 255]; // #2DD4BF
  const darkTeal = [15, 118, 110, 255]; // #0F766E

  const setPixel = (x, y, col) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const i = (y * size + x) * 4;
    rgba[i] = col[0];
    rgba[i + 1] = col[1];
    rgba[i + 2] = col[2];
    rgba[i + 3] = col[3];
  };

  const scale = maskable ? 0.68 : 0.92;
  const offset = (size - size * scale) / 2;
  const toNorm = (px) => ((px - offset) / (size * scale)) * 512;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Background fill
      const radius = maskable ? 0 : size * 0.22;
      let insideBg = true;
      if (radius > 0) {
        const cx = x < radius ? radius : x > size - 1 - radius ? size - 1 - radius : x;
        const cy = y < radius ? radius : y > size - 1 - radius ? size - 1 - radius : y;
        insideBg = (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
      }
      if (!insideBg) {
        setPixel(x, y, [0, 0, 0, 0]);
        continue;
      }
      setPixel(x, y, primary);

      const nx = toNorm(x);
      const ny = toNorm(y);

      // Open book left page
      if (nx >= 128 && nx <= 252 && ny >= 166 && ny <= 336) {
        setPixel(x, y, white);
      }
      // Open book right page
      if (nx >= 260 && nx <= 384 && ny >= 166 && ny <= 336) {
        setPixel(x, y, slate);
      }
      // Top diamond cap mark (academic chevron)
      const dx = Math.abs(nx - 256);
      const dy = Math.abs(ny - 150);
      if (dx / 76 + dy / 38 <= 1) {
        setPixel(x, y, teal);
      }
      // Center spine bar
      if (nx >= 242 && nx <= 270 && ny >= 342 && ny <= 376) {
        setPixel(x, y, darkTeal);
      }
    }
  }
  return encodePNG(size, size, rgba);
}

const outDir = path.resolve('public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderIcon(180, true));
console.log('Generated PWA PNG icons in public/');
