// Minimal zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode, Versions 1..10).
// Uses ECC Level M (15%) up to V4 (62 UTF-8 bytes) and automatically switches to
// ECC Level L (7%) for longer WYSIWYG share URLs (up to 271 UTF-8 bytes) to keep
// module density low and scannable on digital posters.

export type QrEccLevel = "M" | "L";

export interface QrMatrix {
  version: number;
  ecc: QrEccLevel;
  size: number;
  /** Row-major module flags (1 = dark, 0 = light), length = size * size. */
  modules: Uint8Array;
}

interface VersionSpec {
  version: number;
  ecc: QrEccLevel;
  totalDataBytes: number;
  ecBytesPerBlock: number;
  blocks: readonly [count: number, dataBytes: number][];
  alignment: readonly number[];
}

// ISO/IEC 18004 Table 9 (ECC Level M for short URLs <= 62 bytes)
const VERSIONS_M: readonly VersionSpec[] = [
  { version: 1, ecc: "M", totalDataBytes: 16, ecBytesPerBlock: 10, blocks: [[1, 16]], alignment: [] },
  { version: 2, ecc: "M", totalDataBytes: 28, ecBytesPerBlock: 16, blocks: [[1, 28]], alignment: [6, 18] },
  { version: 3, ecc: "M", totalDataBytes: 44, ecBytesPerBlock: 26, blocks: [[1, 44]], alignment: [6, 22] },
  { version: 4, ecc: "M", totalDataBytes: 64, ecBytesPerBlock: 18, blocks: [[2, 32]], alignment: [6, 26] },
];

// ISO/IEC 18004 Table 9 (ECC Level L for longer WYSIWYG query URLs up to 271 bytes)
const VERSIONS_L: readonly VersionSpec[] = [
  { version: 4, ecc: "L", totalDataBytes: 80, ecBytesPerBlock: 20, blocks: [[1, 80]], alignment: [6, 26] },
  { version: 5, ecc: "L", totalDataBytes: 108, ecBytesPerBlock: 26, blocks: [[1, 108]], alignment: [6, 30] },
  { version: 6, ecc: "L", totalDataBytes: 136, ecBytesPerBlock: 18, blocks: [[2, 68]], alignment: [6, 34] },
  { version: 7, ecc: "L", totalDataBytes: 156, ecBytesPerBlock: 20, blocks: [[2, 78]], alignment: [6, 22, 38] },
  { version: 8, ecc: "L", totalDataBytes: 194, ecBytesPerBlock: 24, blocks: [[2, 97]], alignment: [6, 24, 42] },
  { version: 9, ecc: "L", totalDataBytes: 232, ecBytesPerBlock: 30, blocks: [[2, 116]], alignment: [6, 26, 46] },
  { version: 10, ecc: "L", totalDataBytes: 274, ecBytesPerBlock: 18, blocks: [[2, 68], [2, 69]], alignment: [6, 28, 50] },
];

// GF(256) lookup tables with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGenerator(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function selectVersion(byteLength: number): VersionSpec {
  for (const spec of [...VERSIONS_M, ...VERSIONS_L]) {
    const headerBits = spec.version <= 9 ? 12 : 20; // 4-bit mode + 8/16-bit byte count
    const capacity = Math.floor((spec.totalDataBytes * 8 - headerBits) / 8);
    if (byteLength <= capacity) return spec;
  }
  throw new Error(`QR 内容超出最大容量 (${byteLength} 字节)`);
}

function buildCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) {
      bits.push((value >>> i) & 1);
    }
  };

  // Byte mode indicator (0100) + character count
  pushBits(0b0100, 4);
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
  for (let i = 0; i < bytes.length; i++) {
    pushBits(bytes[i], 8);
  }

  const totalDataBits = spec.totalDataBytes * 8;
  // Terminator (up to 4 zero bits)
  const terminator = Math.min(4, totalDataBits - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(spec.totalDataBytes);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i++) {
    let b = 0;
    for (let bit = 0; bit < 8; bit++) {
      b = (b << 1) | bits[i * 8 + bit];
    }
    data[i] = b;
  }
  // Alternate pad codewords 0xec, 0x11
  for (let i = byteCount, pad = 0; i < spec.totalDataBytes; i++, pad++) {
    data[i] = pad % 2 === 0 ? 0xec : 0x11;
  }

  // Split into RS blocks & compute EC bytes
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (const [count, blockDataBytes] of spec.blocks) {
    for (let b = 0; b < count; b++) {
      const slice = data.subarray(offset, offset + blockDataBytes);
      offset += blockDataBytes;
      dataBlocks.push(slice);
      ecBlocks.push(rsRemainder(slice, spec.ecBytesPerBlock));
    }
  }

  // Interleave data codewords, then EC codewords
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  const totalBytes =
    spec.totalDataBytes + ecBlocks.length * spec.ecBytesPerBlock;
  const interleaved = new Uint8Array(totalBytes);
  let out = 0;
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) interleaved[out++] = block[i];
    }
  }
  for (let i = 0; i < spec.ecBytesPerBlock; i++) {
    for (const block of ecBlocks) {
      interleaved[out++] = block[i];
    }
  }
  return interleaved;
}

function formatBitsForMask(ecc: QrEccLevel, mask: number): number {
  // ISO/IEC 18004 format indicators: L = 01, M = 00
  const eccBits = ecc === "L" ? 0b01 : 0b00;
  const data = (eccBits << 3) | (mask & 7);
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function versionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

function maskCondition(mask: number, row: number, col: number): boolean {
  switch (mask) {
    case 0: return (row + col) % 2 === 0;
    case 1: return row % 2 === 0;
    case 2: return col % 3 === 0;
    case 3: return (row + col) % 3 === 0;
    case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
    case 5: return ((row * col) % 2) + ((row * col) % 3) === 0;
    case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
    case 7: return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    default: return false;
  }
}

function writeFormatInfo(
  modules: Uint8Array,
  size: number,
  ecc: QrEccLevel,
  mask: number,
) {
  const bits = formatBitsForMask(ecc, mask);
  const bitAt = (i: number) => (bits >>> i) & 1;

  // Copy 1: around top-left finder (bit 14 -> bit 0)
  for (let i = 0; i <= 5; i++) modules[8 * size + i] = bitAt(14 - i);
  modules[8 * size + 7] = bitAt(8);
  modules[8 * size + 8] = bitAt(7);
  modules[7 * size + 8] = bitAt(6);
  for (let i = 0; i <= 5; i++) modules[(5 - i) * size + 8] = bitAt(5 - i);

  // Copy 2: bottom-left (bits 14..8) & top-right (bits 7..0)
  for (let i = 0; i <= 6; i++) modules[(size - 1 - i) * size + 8] = bitAt(14 - i);
  for (let i = 0; i <= 7; i++) modules[8 * size + (size - 8 + i)] = bitAt(7 - i);
}

function penaltyScore(modules: Uint8Array, size: number): number {
  let score = 0;

  // Rule 1: 5+ consecutive same-colored modules in row/col
  for (let r = 0; r < size; r++) {
    let runColor = modules[r * size];
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      const v = modules[r * size + c];
      if (v === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = v;
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c++) {
    let runColor = modules[c];
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      const v = modules[r * size + c];
      if (v === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = v;
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 same-colored blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r * size + c];
      if (
        v === modules[r * size + c + 1] &&
        v === modules[(r + 1) * size + c] &&
        v === modules[(r + 1) * size + c + 1]
      ) {
        score += 3;
      }
    }
  }

  // Rule 3: Finder-like 1:1:3:1:1 patterns with 4 light modules on either side
  const isFinderLike = (arr: Uint8Array, idx: number, step: number) => {
    const a =
      arr[idx] === 1 &&
      arr[idx + step] === 0 &&
      arr[idx + 2 * step] === 1 &&
      arr[idx + 3 * step] === 1 &&
      arr[idx + 4 * step] === 1 &&
      arr[idx + 5 * step] === 0 &&
      arr[idx + 6 * step] === 1 &&
      arr[idx + 7 * step] === 0 &&
      arr[idx + 8 * step] === 0 &&
      arr[idx + 9 * step] === 0 &&
      arr[idx + 10 * step] === 0;
    const b =
      arr[idx] === 0 &&
      arr[idx + step] === 0 &&
      arr[idx + 2 * step] === 0 &&
      arr[idx + 3 * step] === 0 &&
      arr[idx + 4 * step] === 1 &&
      arr[idx + 5 * step] === 0 &&
      arr[idx + 6 * step] === 1 &&
      arr[idx + 7 * step] === 1 &&
      arr[idx + 8 * step] === 1 &&
      arr[idx + 9 * step] === 0 &&
      arr[idx + 10 * step] === 1;
    return a || b;
  };
  for (let r = 0; r < size; r++) {
    for (let c = 0; c <= size - 11; c++) {
      if (isFinderLike(modules, r * size + c, 1)) score += 40;
    }
  }
  for (let c = 0; c < size; c++) {
    for (let r = 0; r <= size - 11; r++) {
      if (isFinderLike(modules, r * size + c, size)) score += 40;
    }
  }

  // Rule 4: Balance of dark vs total modules
  let dark = 0;
  for (let i = 0; i < modules.length; i++) dark += modules[i];
  const pct = (dark * 100) / modules.length;
  const k = Math.floor(Math.abs(pct - 50) / 5);
  score += k * 10;

  return score;
}

const qrCache = new Map<string, QrMatrix>();

export function encodeQr(text: string): QrMatrix {
  const cached = qrCache.get(text);
  if (cached) return cached;

  const bytes = new TextEncoder().encode(text);
  const spec = selectVersion(bytes.length);
  const size = 17 + 4 * spec.version;
  const base = new Uint8Array(size * size);
  const isFunc = new Uint8Array(size * size);

  const setFunc = (r: number, c: number, dark: number) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    base[r * size + c] = dark;
    isFunc[r * size + c] = 1;
  };

  // Finder patterns + 1-module separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onOuterBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(top + dr, left + dc, inOuter && (onOuterBorder || inCore) ? 1 : 0);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0 ? 1 : 0);
    setFunc(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Alignment patterns (skip only the 3 finder corners; patterns on row/col 6 overlap timing)
  for (const r of spec.alignment) {
    for (const c of spec.alignment) {
      const overlapsFinder =
        (r < 9 && c < 9) ||
        (r < 9 && c >= size - 8) ||
        (r >= size - 8 && c < 9);
      if (overlapsFinder) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(r + dr, c + dc, dist === 1 ? 0 : 1);
        }
      }
    }
  }

  // Reserve format info areas & set dark module
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8 * size + i]) setFunc(8, i, 0);
    if (!isFunc[i * size + 8]) setFunc(i, 8, 0);
  }
  for (let i = size - 8; i < size; i++) {
    setFunc(8, i, 0);
    setFunc(i, 8, 0);
  }
  setFunc(size - 8, 8, 1);

  // Version information (Versions 7..10)
  if (spec.version >= 7) {
    const bits = versionBits(spec.version);
    for (let k = 0; k < 18; k++) {
      const dark = (bits >>> k) & 1;
      const r = Math.floor(k / 3);
      const c = size - 11 + (k % 3);
      setFunc(r, c, dark);
      setFunc(c, r, dark);
    }
  }

  // Place interleaved data + EC codewords in zigzag order
  const codewords = buildCodewords(bytes, spec);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        const pos = row * size + c;
        if (isFunc[pos]) continue;
        const bit =
          bitIdx < totalBits
            ? (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1
            : 0;
        base[pos] = bit;
        bitIdx++;
      }
    }
    upward = !upward;
  }

  // Select mask with minimum ISO/IEC 18004 penalty score
  let bestModules = base;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.slice();
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const pos = r * size + c;
        if (!isFunc[pos] && maskCondition(mask, r, c)) {
          candidate[pos] ^= 1;
        }
      }
    }
    writeFormatInfo(candidate, size, spec.ecc, mask);
    const score = penaltyScore(candidate, size);
    if (score < bestScore) {
      bestScore = score;
      bestModules = candidate;
    }
  }

  const result: QrMatrix = {
    version: spec.version,
    ecc: spec.ecc,
    size,
    modules: bestModules,
  };
  if (qrCache.size >= 32) qrCache.clear();
  qrCache.set(text, result);
  return result;
}
