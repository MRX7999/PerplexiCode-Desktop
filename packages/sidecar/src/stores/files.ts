import * as fs from 'node:fs';
import * as path from 'node:path';

/** Reads a JSON object; anything unreadable (missing, BOM, garbage, array) yields {}. */
export function readJsonObject(file: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function readJson<T>(file: string): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as T;
  } catch {
    return undefined;
  }
}

let tmpCounter = 0;

/** Atomic write: temp file in the same folder, fsync, rename (retried briefly for Windows locks). */
export function atomicWriteFile(file: string, content: string, mode = 0o600): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  tmpCounter += 1;
  const tmp = `${file}.${process.pid}.${tmpCounter}.tmp`;
  const fd = fs.openSync(tmp, 'w', mode);
  try {
    fs.writeSync(fd, content);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  let lastError: unknown;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      fs.renameSync(tmp, file);
      lastError = undefined;
      break;
    } catch (error) {
      lastError = error;
      const until = Date.now() + 20 * (attempt + 1);
      while (Date.now() < until) {
        // short synchronous back-off: Windows antivirus / indexer locks clear within milliseconds
      }
    }
  }
  if (lastError) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      // already gone
    }
    throw lastError;
  }
  try {
    fs.chmodSync(file, mode);
  } catch {
    // Windows ignores POSIX modes.
  }
}

export function atomicWriteJson(file: string, data: unknown, mode = 0o600): void {
  atomicWriteFile(file, JSON.stringify(data, null, 2), mode);
}
