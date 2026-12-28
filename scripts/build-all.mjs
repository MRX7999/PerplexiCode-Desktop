import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const steps = ['core:verify', 'typecheck', 'build'];
for (const [i, step] of steps.entries()) {
  console.log(`\n[${i + 1}/${steps.length}] npm run ${step}`);
  const result = spawnSync('npm', ['run', step], { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log('Build complete. See src-tauri/target/release/bundle/');
