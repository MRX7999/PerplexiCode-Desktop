import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const version = 'v24.24.0';
const base = 'https://nodejs.org/dist/' + version + '/';
// Pin the published digest too, so a replaced archive AND manifest fail closed.
const releases = {
  'aarch64-apple-darwin': ['darwin-arm64', 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14'],
  'x86_64-apple-darwin': ['darwin-x64', '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272'],
  'x86_64-unknown-linux-gnu': ['linux-x64', 'dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937'],
  'x86_64-pc-windows-msvc': ['win-x64', '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'],
};
const target =
  process.argv[2] ||
  process.env.PCD_TARGET ||
  process.env.TAURI_ENV_TARGET_TRIPLE ||
  Object.keys(releases).find((t) => releases[t][0] === process.platform.replace('win32', 'win') + '-' + process.arch);
if (!Object.hasOwn(releases, target)) throw new Error('Unsupported Node target: ' + target);
const [platform, digest] = releases[target];
const windows = platform === 'win-x64';
const name = 'node-' + version + '-' + platform;
const archive = name + (windows ? '.zip' : '.tar.gz');
const output = fileURLToPath(new URL('../src-tauri/binaries/', import.meta.url));
const cache = join(output, version);
mkdirSync(cache, { recursive: true });
const cached = join(cache, archive.replace('/', '-'));
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const temp = mkdtempSync(join(tmpdir(), 'pcd-node-'));
const download = (resource, destination) => execFileSync('curl', ['-fsSL', '--proto', '=https', '--retry', '3', '-o', destination, base + resource]);
try {
  let valid = false;
  try {
    valid = hash(cached) === digest;
  } catch {
    /* cold cache */
  }
  if (!valid) {
    const manifest = join(temp, 'SHASUMS256.txt');
    download('SHASUMS256.txt', manifest);
    if (
      !readFileSync(manifest, 'utf8')
        .split(/\r?\n/)
        .includes(digest + '  ' + archive)
    ) {
      throw new Error('Node checksum manifest differs from pinned release');
    }
    download(archive, cached);
    if (hash(cached) !== digest) throw new Error('Node archive failed SHA-256 verification');
  }
  const destination = join(output, 'pcd-node-' + target + (windows ? '.exe' : ''));
  // Windows 10/11 ship bsdtar with ZIP support. Extract just the runtime and license.
  const binary = name + (windows ? '/node.exe' : '/bin/node');
  execFileSync('tar', ['-xf', cached, '-C', temp, binary, name + '/LICENSE']);
  copyFileSync(join(temp, binary), destination);
  copyFileSync(join(temp, name, 'LICENSE'), join(output, 'NODE-LICENSE.txt'));
  chmodSync(destination, 0o755);
  console.log('Verified Node', version, target);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
