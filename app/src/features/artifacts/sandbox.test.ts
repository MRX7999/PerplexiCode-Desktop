import { describe, expect, it } from 'vitest';
import { buildHtmlSandboxDoc, buildSvgSandboxDoc, HTML_PREVIEW_CSP, HTML_SANDBOX_ATTR, SVG_PREVIEW_CSP, SVG_SANDBOX_ATTR } from './sandbox';

describe('artifact sandbox srcdoc builder', () => {
  it('sets strict sandbox attribute WITHOUT allow-same-origin for HTML previews', () => {
    const doc = buildHtmlSandboxDoc('<h1>Hello</h1><script>console.log(1)</script>');
    expect(doc.sandbox).toBe(HTML_SANDBOX_ATTR);
    expect(doc.sandbox).toContain('allow-scripts');
    expect(doc.sandbox).not.toContain('allow-same-origin');
    expect(doc.sandbox).not.toContain('allow-top-navigation');
    expect(doc.sandbox).not.toContain('allow-popups');
    expect(doc.sandbox).not.toContain('allow-forms');
  });

  it('injects strict no-network CSP into HTML fragments and full HTML documents', () => {
    const fragment = buildHtmlSandboxDoc('<p>Fragment</p>', 'dark');
    expect(fragment.csp).toBe(HTML_PREVIEW_CSP);
    expect(fragment.srcDoc).toContain(`content="${HTML_PREVIEW_CSP}"`);
    expect(fragment.srcDoc).toContain("default-src 'none'");
    expect(fragment.srcDoc).toContain("connect-src 'none'");
    expect(fragment.srcDoc).toContain('img-src data:');

    const fullDoc = buildHtmlSandboxDoc(
      '<!DOCTYPE html><html><head><title>App</title><base href="https://evil.example/"><meta http-equiv="Content-Security-Policy" content="default-src *"></head><body>Hi</body></html>',
      'light',
    );
    expect(fullDoc.srcDoc).toContain(`content="${HTML_PREVIEW_CSP}"`);
    expect(fullDoc.srcDoc).not.toContain('default-src *');
    expect(fullDoc.srcDoc).not.toContain('<base ');
  });

  it('disables scripts completely for SVG previews', () => {
    const svgDoc = buildSvgSandboxDoc('<svg onload="alert(1)"><script>window.parent.postMessage("x","*")</script><rect width="10" height="10"/></svg>');
    expect(svgDoc.sandbox).toBe(SVG_SANDBOX_ATTR);
    expect(svgDoc.sandbox).toBe('');
    expect(svgDoc.sandbox).not.toContain('allow-same-origin');
    expect(svgDoc.sandbox).not.toContain('allow-scripts');
    expect(svgDoc.csp).toBe(SVG_PREVIEW_CSP);
    expect(svgDoc.srcDoc).toContain("script-src 'none'");
    expect(svgDoc.srcDoc).not.toContain('<script>');
    expect(svgDoc.srcDoc).not.toContain('onload=');
  });

  it('renders an iframe whose sandbox attribute isolates parent window access', () => {
    const doc = buildHtmlSandboxDoc('<div id="x">Test</div>');
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', doc.sandbox);
    iframe.setAttribute('srcdoc', doc.srcDoc);
    document.body.appendChild(iframe);

    const sandboxTokens = (iframe.getAttribute('sandbox') ?? '').split(/\s+/).filter(Boolean);
    expect(sandboxTokens).toEqual(['allow-scripts']);
    expect(sandboxTokens).not.toContain('allow-same-origin');
    expect(iframe.getAttribute('srcdoc')).toContain("default-src 'none'");

    iframe.remove();
  });
});
