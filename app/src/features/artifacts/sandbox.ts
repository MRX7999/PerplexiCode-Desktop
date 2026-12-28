/**
 * Strict sandboxed iframe srcdoc builder for HTML and SVG artifact previews.
 *
 * Security invariants:
 *  - `sandbox` attribute NEVER contains `allow-same-origin` (prevents access to
 *    parent window, localStorage, Tauri IPC `__TAURI_INTERNALS__`, or sidecar).
 *  - Strict CSP blocks all network access (`default-src 'none'`, `connect-src 'none'`,
 *    `frame-src 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`).
 *  - Images and fonts are restricted to `data:` URIs only.
 *  - HTML previews allow inline styles/scripts strictly inside the opaque-origin sandbox.
 *  - SVG previews disallow scripts completely (`sandbox=""`, `script-src 'none'`).
 */

export const HTML_SANDBOX_ATTR = 'allow-scripts';
export const SVG_SANDBOX_ATTR = '';

export const HTML_PREVIEW_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';";

export const SVG_PREVIEW_CSP =
  "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';";

export interface SandboxedPreviewDoc {
  sandbox: string;
  csp: string;
  srcDoc: string;
}

function stripDangerousHeadTags(html: string): string {
  // Remove any author-supplied CSP meta or <base> tag so it cannot interfere with our injected CSP
  return html.replace(/<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, '').replace(/<base\b[^>]*>/gi, '');
}

function themeBaseStyles(theme: 'dark' | 'light'): string {
  if (theme === 'light') {
    return 'html,body{background:#ffffff;color:#10131c;font-family:-apple-system,BlinkMacSystemFont,Inter,Segoe UI,sans-serif;margin:0;padding:16px;box-sizing:border-box;}';
  }
  return 'html,body{background:#12141c;color:#f4f6fb;font-family:-apple-system,BlinkMacSystemFont,Inter,Segoe UI,sans-serif;margin:0;padding:16px;box-sizing:border-box;}';
}

/**
 * Builds a strictly sandboxed HTML `srcdoc` string and `sandbox` attribute.
 */
export function buildHtmlSandboxDoc(rawHtml: string, theme: 'dark' | 'light' = 'dark'): SandboxedPreviewDoc {
  const cleaned = stripDangerousHeadTags(rawHtml);
  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${HTML_PREVIEW_CSP}">`;

  const hasDocShell = /<html[\s>]/i.test(cleaned) || /<!doctype\s+html/i.test(cleaned);
  let srcDoc: string;

  if (hasDocShell) {
    if (/<head[\s>]/i.test(cleaned)) {
      srcDoc = cleaned.replace(/<head(\s[^>]*)?>/i, (match) => `${match}\n${cspMeta}`);
    } else if (/<html[\s>]/i.test(cleaned)) {
      srcDoc = cleaned.replace(/<html(\s[^>]*)?>/i, (match) => `${match}\n<head>${cspMeta}</head>`);
    } else {
      srcDoc = `<!DOCTYPE html><html><head>${cspMeta}</head><body>${cleaned}</body></html>`;
    }
  } else {
    srcDoc = [
      '<!DOCTYPE html>',
      '<html>',
      '<head>',
      '<meta charset="utf-8">',
      cspMeta,
      `<style>${themeBaseStyles(theme)}</style>`,
      '</head>',
      '<body>',
      cleaned,
      '</body>',
      '</html>',
    ].join('\n');
  }

  return {
    sandbox: HTML_SANDBOX_ATTR,
    csp: HTML_PREVIEW_CSP,
    srcDoc,
  };
}

/**
 * Builds a strictly sandboxed SVG `srcdoc` string (no scripts allowed).
 */
export function buildSvgSandboxDoc(rawSvg: string, theme: 'dark' | 'light' = 'dark'): SandboxedPreviewDoc {
  // Strip any <script> tags and inline event handlers as defense-in-depth alongside CSP + sandbox=""
  const sanitizedSvg = rawSvg.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  const bg = theme === 'light' ? '#ffffff' : '#12141c';
  const fg = theme === 'light' ? '#10131c' : '#f4f6fb';
  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${SVG_PREVIEW_CSP}">`;

  const srcDoc = [
    '<!DOCTYPE html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8">',
    cspMeta,
    `<style>html,body{margin:0;padding:16px;min-height:100vh;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:${bg};color:${fg};}svg{max-width:100%;max-height:calc(100vh - 32px);height:auto;}</style>`,
    '</head>',
    '<body>',
    sanitizedSvg,
    '</body>',
    '</html>',
  ].join('\n');

  return {
    sandbox: SVG_SANDBOX_ATTR,
    csp: SVG_PREVIEW_CSP,
    srcDoc,
  };
}
