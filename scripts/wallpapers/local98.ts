import { Buffer } from "node:buffer";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { digest, imageFormat, MAX_IMAGE_BYTES } from "./release";

// Same immutable evidence index as taste/round3/sample.mjs. Never consult votes.
const evidenceHash = "e8edc6e90105bf0aa0e67f0a953b2642efadacea44fc7585b30af2f5354e3d4b";
const derivativeHash = "4be5016ebed815dabc2c3fcb89900cea3b28a56306869cd70fe153bd3e5ef555";
const methods = new Set(["original", "split", "shift-0.025", "shift-0.045"]);

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error("本机 98 张素材与冻结记录不符");
}

function read(file: string): Buffer {
  check(realpathSync(file) === file && lstatSync(file).isFile());
  return readFileSync(file);
}

function save(file: string, data: Buffer, readOnly: boolean) {
  if (!existsSync(file)) {
    if (readOnly) return;
    writeFileSync(file, data, { flag: "wx", mode: 0o600 });
  }
  check(read(file).equals(data));
}

interface Row {
  key: string;
  sha256: string;
  move: boolean;
  mode: number;
  bytes: number;
}

export async function readLocal98(projectRoot: string, { readOnly = false } = {}) {
  const qa = join(realpathSync(projectRoot), ".wallpaper-refill", "qa");
  const final = join(qa, "final");
  const evidence = read(join(final, "evidence.sha256"));
  check(digest(evidence) === evidenceHash);
  const hashes = new Map(evidence.toString().trim().split("\n").map(line => [line.slice(66), line.slice(0, 64)]));
  function loadRecord(name: string) {
    const data = read(join(final, name));
    check(digest(data) === hashes.get(".wallpaper-refill/qa/final/" + name));
    return JSON.parse(data.toString());
  }

  const files = new Map<string, string | Buffer>();
  const mapping = [];
  const output = join(qa, "integration98", "pool");
  for (const directory of [join(qa, "integration98"), output]) {
    if (!existsSync(directory)) {
      if (readOnly) continue;
      mkdirSync(directory, { mode: 0o700 });
    }
    check(realpathSync(directory) === directory && lstatSync(directory).isDirectory());
  }
  for (const group of "ABCDEF") {
    const { active, rows }: { active: string[]; rows: Row[] } = loadRecord("pool-" + group + ".json");
    const source = "AB".includes(group) ? "holdout" : group === "C" ? "merged" : "final";
    for (const key of active) {
      const row = rows.find(entry => entry.key === key);
      check(row && /^[a-f0-9]{64}$/.test(row.sha256));
      // Only the top-level decision was accepted. C-1-10 also has an unused strict alternative.
      const layout = loadRecord("layout-out/" + key + ".json");
      const { move, method } = layout;
      check(layout.key === key && layout.sha256 === row.sha256 && layout.originalMode === row.mode &&
        typeof move === "boolean" && move === row.move && methods.has(method) &&
        layout.changed === (method !== "original"));

      let file = join(qa, source, "supply", "raw", row.sha256 + ".jpg");
      let data = read(file);
      check(data.length === row.bytes && digest(data) === row.sha256 && imageFormat(data) === "jpg");
      if (key === "E-4-04") {
        file = join(output, derivativeHash + ".jpg");
        if (existsSync(file)) {
          data = read(file);
        } else {
          const { default: sharp } = await import("sharp");
          data = await sharp(data).jpeg({ quality: 70, mozjpeg: true }).toBuffer();
          check(digest(data) === derivativeHash);
          save(file, data, readOnly);
        }
        check(digest(data) === derivativeHash && imageFormat(data) === "jpg");
      }

      const path = "/static/wall/" + digest(data) + ".jpg";
      check(data.length <= MAX_IMAGE_BYTES && !files.has(path));
      // A fresh checkout can verify the derivative without materialising it.
      files.set(path, readOnly && key === "E-4-04" ? data : file);
      mapping.push({ key, path, move, method });
    }
  }

  check(files.size === 98);
  save(join(output, "map.json"), Buffer.from(JSON.stringify(mapping, null, 2) + "\n"), readOnly);
  const items = mapping.map(({ path, move, method }) => ({ path, move, method }));
  return {
    manifest: JSON.stringify({ version: 1, items }),
    load(path: string) {
      const file = files.get(path);
      if (!file) return null;
      try {
        const data = typeof file === "string" ? read(file) : Buffer.from(file);
        return data.length <= MAX_IMAGE_BYTES && "/static/wall/" + digest(data) + ".jpg" === path ? data : null;
      } catch {
        return null;
      }
    },
  };
}
