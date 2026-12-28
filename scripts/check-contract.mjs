// Compare the actual packaged registry with the wire contract, not register() calls in dead code.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));
function parse(file) {
  return ts.createSourceFile(file, readFileSync(join(root, file), 'utf8'), ts.ScriptTarget.Latest);
}

function declarations(file, name) {
  const declaration = parse('packages/protocol/src/' + file).statements.find((s) => ts.isInterfaceDeclaration(s) && s.name.text === name);
  if (!declaration?.members.length) throw new Error(`Missing or empty interface: ${name}`);
  return declaration.members.map((member) => {
    if (!member.name || !ts.isStringLiteral(member.name)) throw new Error(`Expected literal RPC name in ${name}`);
    return member.name.text;
  });
}

function runtime() {
  const home = mkdtempSync(join(tmpdir(), 'pcd-contract-'));
  try {
    const env = { HOME: home, USERPROFILE: home, PERPLEXICODE_HOME: join(home, '.perplexicode'), PCD_OFFLINE: '1', PCD_SECRET_BACKEND: 'file' };
    for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR']) if (process.env[key]) env[key] = process.env[key];
    const output = execFileSync(process.execPath, [join(root, 'packages/sidecar/dist/sidecar.cjs'), '--methods'], {
      cwd: home,
      env,
      timeout: 15000,
      encoding: 'utf8',
    });
    return new Set(output.split(/\r?\n/).filter(Boolean));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

const protocol = new Set([...declarations('rpc.ts', 'CoreMethods'), ...declarations('services.ts', 'ServiceMethods')]);
const handlers = runtime();
const literals = new Set();
function visit(node) {
  if (ts.isTypeNode(node)) return;
  if (ts.isStringLiteralLike(node)) literals.add(node.text);
  ts.forEachChild(node, visit);
}
for (const file of readdirSync(join(root, 'app/src'), { recursive: true })) {
  if (!/\.[jt]sx?$/.test(file) || /(?:^|[/\\])(?:__tests__|__mocks__|i18n)(?:[/\\]|$)/.test(file)) continue;
  // The dev transport implements the whole contract. Counting it would hide unused UI methods.
  if (/\.(?:mock|test|spec|fixtures)\.|(?:\.d|\bstrings)\.[jt]sx?$/.test(file)) continue;
  visit(parse(join('app/src', file)));
}

const difference = (a, b) => [...a].filter((method) => !b.has(method)).sort();
const missing = difference(protocol, handlers);
const extra = difference(handlers, protocol);
const unused = difference(handlers, literals);
console.log(`RPC: ${protocol.size} declared, ${handlers.size} registered, ${handlers.size - unused.length} registered names referenced by UI literals.`);
if (missing.length) console.error('Missing handlers:', missing.join(', '));
if (extra.length) console.error('Undeclared handlers:', extra.join(', '));
if (unused.length) console.warn('Review handlers without UI literals (may be dynamic or external):', unused.join(', '));
if (missing.length || extra.length) process.exitCode = 1;
