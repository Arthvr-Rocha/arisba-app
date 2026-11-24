// Gera os ícones PNG do PWA em public/icons/ com Node puro (zlib), sem libs nativas.
// Uso: node scripts/generate-icons.mjs   (não faz parte do bundle do app)
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const BACKGROUND = [0x14, 0x53, 0x2d]; // #14532d verde escuro
const FOREGROUND = [0xf8, 0xfa, 0xfc]; // #f8fafc
const ACCENT = [0x14, 0x53, 0x2d];
const SUPERSAMPLE = 4;

// ---------- PNG ----------
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(size, rgb) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB (sem transparência: iOS preenche alfa com preto)
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // filtro "none"
    rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------- Desenho (SDF em coordenadas 0..1) ----------
function roundedRect(x, y, cx, cy, w, h, r) {
  const qx = Math.abs(x - cx) - w / 2 + r;
  const qy = Math.abs(y - cy) - h / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function capsule(x, y, ax, ay, bx, by, r) {
  const pax = x - ax;
  const pay = y - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const t = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * t, pay - bay * t) - r;
}

/** Embalagem (galão) com um "check" de devolução: cor do ponto (u, v) em 0..1. */
function shade(u, v, scale) {
  // Leva o desenho para o centro com a escala da área segura.
  const x = (u - 0.5) / scale + 0.5;
  const y = (v - 0.5) / scale + 0.5;

  const body = roundedRect(x, y, 0.5, 0.6, 0.56, 0.6, 0.1);
  const neck = roundedRect(x, y, 0.5, 0.27, 0.2, 0.12, 0.02);
  const cap = roundedRect(x, y, 0.5, 0.2, 0.28, 0.08, 0.025);
  const jug = Math.min(body, neck, cap);

  const check = Math.min(
    capsule(x, y, 0.36, 0.6, 0.46, 0.7, 0.045),
    capsule(x, y, 0.46, 0.7, 0.66, 0.5, 0.045),
  );

  if (check < 0) return ACCENT;
  if (jug < 0) return FOREGROUND;
  return BACKGROUND;
}

function render(size, scale) {
  const rgb = Buffer.alloc(size * size * 3);
  const samples = SUPERSAMPLE * SUPERSAMPLE;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const [cr, cg, cb] = shade(
            (px + (sx + 0.5) / SUPERSAMPLE) / size,
            (py + (sy + 0.5) / SUPERSAMPLE) / size,
            scale,
          );
          r += cr;
          g += cg;
          b += cb;
        }
      }
      const i = (py * size + px) * 3;
      rgb[i] = Math.round(r / samples);
      rgb[i + 1] = Math.round(g / samples);
      rgb[i + 2] = Math.round(b / samples);
    }
  }
  return encodePng(size, rgb);
}

// "any": desenho ocupa ~78%; "maskable": cabe no círculo seguro (80% central).
const ICONS = [
  { file: "icon-192.png", size: 192, scale: 0.78 },
  { file: "icon-512.png", size: 512, scale: 0.78 },
  { file: "icon-512-maskable.png", size: 512, scale: 0.62 },
  { file: "apple-touch-icon.png", size: 180, scale: 0.72 },
];

for (const { file, size, scale } of ICONS) {
  const png = render(size, scale);
  writeFileSync(new URL(`../public/icons/${file}`, import.meta.url), png);
  console.log(`public/icons/${file} ${size}x${size} (${png.length} bytes)`);
}
