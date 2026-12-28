import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const css = await readFile(new URL('../../app/src/styles/tokens.css', import.meta.url), 'utf8');
function luminance(hex) {
  const [r, g, b] = hex.match(/[a-f\d]{2}/gi).map((pair) => {
    const value = parseInt(pair, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const theme of ['dark', 'light']) {
  test(`${theme} text tokens meet 4.5:1 on their opaque base surfaces`, () => {
    const block = css.split(`[data-theme='${theme}']`)[1].split('}')[0];
    const colors = Object.fromEntries([...block.matchAll(/--pc-([a-z-]+):\s*(#[a-f\d]{6});/gi)].map((m) => [m[1], m[2]]));
    const failures = [];
    function check(fg, bg) {
      assert.ok(colors[fg] && colors[bg], `Expected opaque hex colors for ${fg}, ${bg}`);
      const a = luminance(colors[fg]);
      const b = luminance(colors[bg]);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) failures.push(`${fg} on ${bg}: ${ratio.toFixed(2)}:1`);
    }
    for (const fg of ['text-primary', 'text-secondary', 'text-muted', 'link']) {
      for (const bg of ['canvas', 'matte-card']) check(fg, bg);
    }
    for (const fg of Object.keys(colors).filter((name) => name.startsWith('tok-'))) check(fg, 'matte-code');
    assert.deepEqual(failures, []);
  });
}
