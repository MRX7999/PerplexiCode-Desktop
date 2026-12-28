/**
 * The vendored core keeps a few VS Code typed modules (AccountManager) that the headless code paths
 * use only through structural `get/update` and `get/store/delete` stores. Nothing here is called at
 * runtime; the shim only lets the bundler resolve `import * as vscode from 'vscode'`.
 */
const unsupported = new Proxy(
  {},
  {
    get(_target, prop) {
      throw new Error(`vscode.${String(prop)} is not available in PerplexiCode Desktop`);
    },
  },
);

module.exports = unsupported;
