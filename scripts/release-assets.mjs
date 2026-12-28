// Each runner stages uniquely named files. Only the final job writes release metadata.
import { copyFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';

const variants = {
  'macos-arm64': { installers: ['.dmg'], update: '.app.tar.gz', platform: 'darwin-aarch64', format: 'app' },
  'macos-x64': { installers: ['.dmg'], update: '.app.tar.gz', platform: 'darwin-x86_64', format: 'app' },
  'linux-x64': { installers: ['.AppImage', '.deb'], update: '.AppImage', platform: 'linux-x86_64', format: 'appimage' },
  'windows-x64': { installers: ['-setup.exe'], update: '-setup.exe', platform: 'windows-x86_64', format: 'nsis' },
};
const output = 'release-files';
const name = (variant, suffix) => `PerplexiCode-Desktop-${variant}${suffix}`;
const path = (file) => join(output, file);
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const { productName } = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
if (process.env.GITHUB_REF_NAME !== 'v' + version) throw new Error('Tag must match v + package.json version');

function stage(variant, target, signed) {
  const { installers, update } = variants[variant];
  const dir = join('src-tauri', 'target', target, 'release', 'bundle');
  const list = readdirSync(dir, { recursive: true });
  mkdirSync(output, { recursive: true });
  for (const suffix of new Set([...installers, ...(signed ? [update] : [])])) {
    // Only <format>/<product>_<version>_*: the bundler also leaves tools and unpacked directories behind.
    const prefix = suffix === '.app.tar.gz' ? productName + suffix : `${productName}_${version}_`;
    const matches = list.filter((file) => file.endsWith(suffix) && dirname(dirname(file)) === '.' && basename(file).startsWith(prefix));
    if (matches.length !== 1) throw new Error(`Expected one ${suffix} in ${dir}, found ${matches.length}: ${matches.join(', ')}`);
    const source = join(dir, matches[0]);
    const asset = path(name(variant, suffix));
    copyFileSync(source, asset);
    if (signed && (suffix === update || existsSync(source + '.sig'))) copyFileSync(source + '.sig', asset + '.sig');
  }
}

async function finalize() {
  const signed = readdirSync(output).some((file) => file.endsWith('.sig'));
  const platforms = {};
  const add = (platform, file) => {
    const signature = readFileSync(path(file + '.sig'), 'utf8').trim();
    if (!signature || !existsSync(path(file))) throw new Error('Missing signed asset: ' + file);
    platforms[platform] = { signature, url: `https://github.com/${process.env.GITHUB_REPOSITORY}/releases/download/v${version}/${file}` };
  };
  for (const [variant, { installers, update, platform, format }] of Object.entries(variants)) {
    for (const suffix of installers) {
      if (!existsSync(path(name(variant, suffix)))) throw new Error('Missing installer: ' + name(variant, suffix));
    }
    if (signed) {
      add(platform, name(variant, update));
      platforms[platform + '-' + format] = platforms[platform];
      if (variant === 'linux-x64' && existsSync(path(name(variant, '.deb.sig')))) add(platform + '-deb', name(variant, '.deb'));
    }
  }
  if (signed) writeFileSync(path('latest.json'), JSON.stringify({ version, pub_date: new Date().toISOString(), platforms }, null, 2) + '\n');
  const checksums = [];
  for (const file of readdirSync(output).sort()) {
    if (file === 'SHA256SUMS.txt') continue;
    const hash = createHash('sha256');
    await pipeline(createReadStream(path(file)), hash);
    checksums.push(hash.digest('hex') + '  ' + file);
  }
  writeFileSync(path('SHA256SUMS.txt'), checksums.join('\n') + '\n');
}

const [, , command, variant, target, signing] = process.argv;
if (command === 'stage') stage(variant, target, signing === 'true');
else if (command === 'finalize') await finalize();
else throw new Error('Use stage <variant> <target> <true|false> or finalize');
