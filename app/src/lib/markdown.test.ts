import { describe, expect, it } from 'vitest';
import { ensureLanguage, highlightCode, resolveLanguage } from './highlight';
import { closeOpenFences, renderMarkdown, renderMarkdownDetailed, safeExternalUrl } from './markdown';

function dom(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
}

describe('renderMarkdown: XSS payloads are neutralized', () => {
  const payloads = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)><circle/></svg>',
    '<iframe src="javascript:alert(1)"></iframe>',
    '<a href="javascript:alert(1)">x</a>',
    '[click](javascript:alert(1))',
    '[click](  JaVaScRiPt:alert(1))',
    '[data](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
    '![x](javascript:alert(1))',
    '![x](https://evil.example/pixel.png)',
    '<div style="background:url(javascript:alert(1))">x</div>',
    '<button data-code-action="copy" onclick="alert(1)">fake</button>',
    '<form action="https://evil.example"><input name=a></form>',
    '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
    '[x](https://ok.example "a\\" onmouseover=\\"alert(1)")',
  ];

  for (const payload of payloads) {
    it(`neutralizes ${payload.slice(0, 40)}`, () => {
      const root = dom(renderMarkdown(payload));
      expect(root.querySelector('script, iframe, img, form, style, object, embed')).toBeNull();
      for (const element of root.querySelectorAll('*')) {
        for (const attribute of element.attributes) {
          expect(attribute.name.startsWith('on')).toBe(false);
          expect(attribute.name).not.toBe('style');
          if (attribute.name === 'href') expect(attribute.value).toMatch(/^(https?:|mailto:)/i);
        }
      }
      // No user-written button can impersonate the code toolbar.
      expect(root.querySelector('[data-code-action]')).toBeNull();
    });
  }

  it('shows raw HTML as text', () => {
    const root = dom(renderMarkdown('before <b>bold</b> after'));
    expect(root.querySelector('b')).toBeNull();
    expect(root.textContent).toContain('<b>bold</b>');
  });

  it('turns images into links instead of loading them', () => {
    const root = dom(renderMarkdown('![diagram](https://example.com/a.png)'));
    const link = root.querySelector('a.pc-md-image');
    expect(link?.getAttribute('href')).toBe('https://example.com/a.png');
    expect(link?.textContent).toBe('diagram');
  });
});

describe('renderMarkdown: GFM', () => {
  it('renders tables, task lists and external links', () => {
    const root = dom(renderMarkdown('| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- [ ] todo\n\n[site](https://example.com)'));
    expect(root.querySelectorAll('table td')).toHaveLength(2);
    const boxes = root.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    expect(boxes).toHaveLength(2);
    expect(boxes[0]!.checked).toBe(true);
    const link = root.querySelector('a[data-external]');
    expect(link?.getAttribute('href')).toBe('https://example.com/');
  });

  it('turns [n] into citation chips only when the citation exists', () => {
    const root = dom(renderMarkdown('Fact [1] and [3], see [1](https://x.example).', { citations: ['https://www.wikipedia.org/wiki/A'] }));
    const chips = root.querySelectorAll('a.pc-cite');
    expect(chips).toHaveLength(1);
    expect(chips[0]!.getAttribute('href')).toBe('https://www.wikipedia.org/wiki/A');
    expect(chips[0]!.getAttribute('aria-label')).toBe('[1] wikipedia.org');
    expect(root.textContent).toContain('[3]');
  });

  it('leaves math as text', () => {
    const root = dom(renderMarkdown('Energy $E = m_c^2 * a_b$ and $$\\int_0^1 x_i dx$$'));
    expect(root.querySelector('em')).toBeNull();
    expect(root.textContent).toContain('$E = m_c^2 * a_b$');
    expect(root.querySelectorAll('.pc-math')).toHaveLength(2);
  });

  it('does not treat prices as math', () => {
    const root = dom(renderMarkdown('It costs $5 and $10.'));
    expect(root.querySelector('.pc-math')).toBeNull();
  });
});

describe('code blocks', () => {
  it('renders a toolbar, the language label and escapes code', () => {
    const root = dom(renderMarkdown('```zzz-unknown\n<b>x</b>\n```', { artifactButton: true }));
    const block = root.querySelector('.pc-code')!;
    expect(block.querySelector('.pc-code-lang')?.textContent).toBe('zzz-unknown');
    expect(block.querySelector('pre code')?.textContent).toBe('<b>x</b>');
    expect(block.querySelector('b')).toBeNull();
    expect([...block.querySelectorAll('[data-code-action]')].map((b) => b.getAttribute('data-code-action'))).toEqual(['wrap', 'artifact', 'copy']);
  });

  it('reports missing grammars and highlights after lazy loading', async () => {
    const first = renderMarkdownDetailed('```ts\nconst a: number = 1;\n```');
    expect(first.missingLanguages).toEqual(['typescript']);
    expect(await ensureLanguage('ts')).toBe(true);
    const second = renderMarkdownDetailed('```ts\nconst a: number = 1;\n```');
    expect(second.missingLanguages).toEqual([]);
    expect(dom(second.html).querySelector('.hljs-keyword')?.textContent).toBe('const');
    expect(highlightCode('x', 'unknown-lang')).toBeNull();
    expect(resolveLanguage('sh')).toBe('bash');
  });
});

describe('streaming partial fences', () => {
  it('closes an unterminated fence', () => {
    expect(closeOpenFences('a\n```js\nconst x')).toBe('a\n```js\nconst x\n```');
    expect(closeOpenFences('```\nx\n```\n')).toBe('```\nx\n```\n');
    expect(closeOpenFences('~~~~\nx\n~~~')).toBe('~~~~\nx\n~~~\n~~~~');
    expect(closeOpenFences('inline ```code``` here')).toBe('inline ```code``` here');
  });

  it('keeps the text after a partial fence inside the code block', () => {
    const partial = 'Here:\n\n```python\ndef f():\n    return "**not bold**"';
    const root = dom(renderMarkdown(partial, { streaming: true }));
    expect(root.querySelector('strong')).toBeNull();
    expect(root.querySelector('pre code')?.textContent).toContain('return "**not bold**"');
  });

  it('renders every prefix of a message without throwing', () => {
    const full = '# Title\n\nSome **bold** and a table:\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```ts\nconst x = 1;\n```\n\n- [ ] item [1]';
    for (let i = 0; i <= full.length; i += 3) {
      expect(() => renderMarkdown(full.slice(0, i), { streaming: true, citations: ['https://a.example'] })).not.toThrow();
    }
  });
});

describe('safeExternalUrl', () => {
  it('allows only http(s) and mailto', () => {
    expect(safeExternalUrl('https://a.example/x')).toBe('https://a.example/x');
    expect(safeExternalUrl('mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(safeExternalUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeExternalUrl('file:///etc/passwd')).toBeUndefined();
    expect(safeExternalUrl('/relative')).toBeUndefined();
  });
});
