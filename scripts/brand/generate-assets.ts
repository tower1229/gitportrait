import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, "public");
const FAVICON_DIR = path.join(PUBLIC_DIR, "favicon");

const COLORS = {
  bg: "#080b10",
  bgRadial: "#172235",
  ink: "#fcf8ef",
  gold: "#ffac68",
  goldHi: "#ffd6ad",
  muted: "#a4aebe",
};

const OUTER_ANGLES = [0, 90, 180, 270] as const;

function projectorLampElements(small: boolean): string {
  const outerStroke = small ? 5.2 : 4.2;
  const outerArcs = OUTER_ANGLES.map(
    (deg) =>
      `<path d="M 38.0 8.8 A 24 24 0 0 1 55.2 26.0" stroke="${COLORS.ink}" stroke-width="${outerStroke}" stroke-linecap="butt"${deg ? ` transform="rotate(${deg} 32 32)"` : ""}/>`,
  ).join("\n    ");

  const ticks = small
    ? ""
    : `
    <g stroke="${COLORS.ink}" stroke-width="1.2" opacity="0.38">
      <line x1="15.2" y1="15.2" x2="12.2" y2="12.2"/>
      <line x1="48.8" y1="15.2" x2="51.8" y2="12.2"/>
      <line x1="15.2" y1="48.8" x2="12.2" y2="51.8"/>
      <line x1="48.8" y1="48.8" x2="51.8" y2="51.8"/>
    </g>`;

  const fresnel = small
    ? ""
    : OUTER_ANGLES.map(
        (deg) =>
          `<path d="M 36.8 17.6 A 15.2 15.2 0 0 1 46.4 27.2" stroke="${COLORS.ink}" stroke-width="1.9" opacity="0.76" stroke-linecap="butt"${deg ? ` transform="rotate(${deg} 32 32)"` : ""}/>`,
      ).join("\n    ");

  const coreR = small ? 5.6 : 4.8;
  const filamentR = small ? 2.3 : 2.1;

  return `
    ${outerArcs}
    ${ticks}
    ${fresnel}
    <path d="M 32 9.5 Q 32 32 58.5 32 Q 32 32 32 54.5 Q 32 32 5.5 32 Q 32 32 32 9.5 Z" fill="${COLORS.gold}"/>
    <circle cx="32" cy="32" r="${coreR}" fill="${COLORS.gold}"/>
    <circle cx="32" cy="32" r="${filamentR}" fill="${COLORS.ink}"/>`;
}

function buildBadgeSvg(options: {
  size: number;
  radius: number;
  padding: number;
  small?: boolean;
  border?: boolean;
}): string {
  const { size, radius, padding, small = false, border = false } = options;
  const inner = size - padding * 2;
  const scale = inner / 64;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none">
  <defs>
    <radialGradient id="gp-bg" cx="32%" cy="22%" r="82%">
      <stop offset="0%" stop-color="${COLORS.bgRadial}"/>
      <stop offset="100%" stop-color="${COLORS.bg}"/>
    </radialGradient>
    <radialGradient id="gp-glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${COLORS.gold}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="${COLORS.gold}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#gp-bg)"/>
  <circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.36}" fill="url(#gp-glow)"/>
  ${
    border
      ? `<rect x="1.5" y="1.5" width="${size - 3}" height="${size - 3}" rx="${Math.max(0, radius - 1.5)}" stroke="#ffffff" stroke-opacity="0.14" stroke-width="2"/>`
      : ""
  }
  <g transform="translate(${padding} ${padding}) scale(${scale})">
    ${projectorLampElements(small)}
  </g>
</svg>`;
}

function buildOgDefaultSvg(): string {
  const bars = Array.from({ length: 34 }, (_, i) => {
    const val = Math.round(
      14 + Math.abs(Math.sin(i * 0.31) * 34 + Math.cos(i * 0.72) * 16),
    );
    const x = 96 + i * 15;
    const isPeak = i === 18 || i === 19;
    return `<rect x="${x}" y="${540 - val}" width="7" height="${val}" rx="2" fill="${isPeak ? COLORS.gold : COLORS.ink}" fill-opacity="${isPeak ? 0.92 : 0.28 + (i % 4) * 0.1}"/>`;
  }).join("\n    ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" fill="none">
  <defs>
    <radialGradient id="og-sky" cx="76%" cy="28%" r="72%">
      <stop offset="0%" stop-color="#223149"/>
      <stop offset="52%" stop-color="#0d131f"/>
      <stop offset="100%" stop-color="${COLORS.bg}"/>
    </radialGradient>
    <radialGradient id="og-lamp-halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${COLORS.gold}" stop-opacity="0.34"/>
      <stop offset="55%" stop-color="${COLORS.gold}" stop-opacity="0.09"/>
      <stop offset="100%" stop-color="${COLORS.gold}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="og-beam" x1="96" y1="540" x2="610" y2="540" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${COLORS.gold}" stop-opacity="0"/>
      <stop offset="50%" stop-color="${COLORS.gold}" stop-opacity="0.8"/>
      <stop offset="100%" stop-color="${COLORS.gold}" stop-opacity="0"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#og-sky)"/>
  <rect x="28" y="28" width="1144" height="574" rx="8" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.5"/>

  <!-- Right-side Projector Lamp Hero Emblem -->
  <circle cx="910" cy="310" r="245" fill="url(#og-lamp-halo)"/>
  <g transform="translate(744 144) scale(5.18)">
    ${projectorLampElements(false)}
  </g>

  <!-- Left Editorial Cinema Typography -->
  <g>
    <line x1="96" y1="120" x2="146" y2="120" stroke="${COLORS.gold}" stroke-opacity="0.65" stroke-width="1.5"/>
    <text x="164" y="126" fill="${COLORS.gold}" font-family="Songti SC, STSong, Georgia, serif" font-size="20" letter-spacing="8">代码肖像馆</text>

    <text x="96" y="242" fill="${COLORS.ink}" font-family="Didot, Bodoni 72, Baskerville, Georgia, serif" font-size="88" font-weight="600" letter-spacing="-1">GitPortrait</text>

    <text x="96" y="324" fill="${COLORS.goldHi}" font-family="Songti SC, STSong, Georgia, serif" font-size="38" font-weight="600">代码里，藏着怎样的你？</text>

    <text x="96" y="382" fill="${COLORS.muted}" font-family="PingFang SC, Inter, sans-serif" font-size="22">将 GitHub 贡献轨迹与代表作，显影为 1:1.28 电影角色海报</text>
  </g>

  <!-- Bottom 52-week Glass Rhythm Silhouette -->
  <g>
    ${bars}
    <rect x="96" y="540" width="514" height="1.5" fill="url(#og-beam)"/>
    <text x="96" y="576" fill="${COLORS.muted}" font-family="SFMono-Regular, Menlo, monospace" font-size="16" letter-spacing="2">GITPORTRAIT · OPEN SOURCE CINEMA · 1:1.28</text>
  </g>
</svg>`;
}

/**
 * Pack multiple PNG buffers into a standard multi-frame .ico binary.
 * PNG-compressed ICONDIRENTRY is supported by all modern browsers and OSes.
 */
function packIco(entries: { size: number; png: Buffer }[]): Buffer {
  const headerSize = 6;
  const dirEntrySize = 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(entries.length, 4);

  let offset = headerSize + entries.length * dirEntrySize;
  const dirs: Buffer[] = [];
  for (const { size, png } of entries) {
    const dir = Buffer.alloc(dirEntrySize);
    dir.writeUInt8(size >= 256 ? 0 : size, 0);
    dir.writeUInt8(size >= 256 ? 0 : size, 1);
    dir.writeUInt8(0, 2);
    dir.writeUInt8(0, 3);
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirs.push(dir);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirs, ...entries.map((e) => e.png)]);
}

async function renderSvgToPng(svg: string, width: number, height: number): Promise<Buffer> {
  return sharp(Buffer.from(svg), { density: 300 })
    .resize(width, height, { fit: "fill" })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function main() {
  await mkdir(FAVICON_DIR, { recursive: true });

  // 1. Modern vector SVG favicon
  const faviconSvg = buildBadgeSvg({
    size: 64,
    radius: 14,
    padding: 6,
    small: true,
    border: false,
  });
  await writeFile(path.join(FAVICON_DIR, "favicon.svg"), faviconSvg, "utf8");

  // 2. Rasterized Favicons (16, 32, multi-size ICO)
  const smallBadgeSvg = buildBadgeSvg({
    size: 256,
    radius: 56,
    padding: 24,
    small: true,
    border: false,
  });
  const png16 = await renderSvgToPng(smallBadgeSvg, 16, 16);
  const png32 = await renderSvgToPng(smallBadgeSvg, 32, 32);
  const ico = packIco([
    { size: 16, png: png16 },
    { size: 32, png: png32 },
  ]);

  await Promise.all([
    writeFile(path.join(FAVICON_DIR, "favicon-16x16.png"), png16),
    writeFile(path.join(FAVICON_DIR, "favicon-32x32.png"), png32),
    writeFile(path.join(FAVICON_DIR, "favicon.ico"), ico),
  ]);

  // 3. Apple Touch Icon (180x180, full-bleed square per Apple HIG)
  const appleSvg = buildBadgeSvg({
    size: 512,
    radius: 0,
    padding: 64,
    small: false,
    border: false,
  });
  const applePng = await renderSvgToPng(appleSvg, 180, 180);
  await writeFile(path.join(FAVICON_DIR, "apple-touch-icon.png"), applePng);

  // 4. Android / PWA Icons (192x192 & 512x512)
  const pwaSvg = buildBadgeSvg({
    size: 512,
    radius: 96,
    padding: 58,
    small: false,
    border: true,
  });
  const [png192, png512] = await Promise.all([
    renderSvgToPng(pwaSvg, 192, 192),
    renderSvgToPng(pwaSvg, 512, 512),
  ]);
  await Promise.all([
    writeFile(path.join(FAVICON_DIR, "android-chrome-192x192.png"), png192),
    writeFile(path.join(FAVICON_DIR, "android-chrome-512x512.png"), png512),
  ]);

  // 5. Primary Brand Logo PNG (512x512)
  await writeFile(path.join(PUBLIC_DIR, "logo.png"), png512);

  // 6. Default OG / Twitter Share Card (1200x630)
  const ogSvg = buildOgDefaultSvg();
  const ogPng = await renderSvgToPng(ogSvg, 1200, 630);
  await writeFile(path.join(PUBLIC_DIR, "og-default.png"), ogPng);

  console.log("Generated GitPortrait brand assets successfully:");
  console.log("- public/favicon/favicon.svg");
  console.log("- public/favicon/favicon.ico (16x16 + 32x32)");
  console.log("- public/favicon/favicon-16x16.png & favicon-32x32.png");
  console.log("- public/favicon/apple-touch-icon.png (180x180)");
  console.log("- public/favicon/android-chrome-192x192.png & 512x512.png");
  console.log("- public/logo.png (512x512)");
  console.log("- public/og-default.png (1200x630)");
}

void main();
