// @vitest-environment jsdom
// DOMPurify needs a DOM: these tests run in jsdom (a devDependency of @devella/web only).

import { describe, expect, test } from 'vitest';
import { defaultSvgSanitizer, domPurifySvgSanitizer } from '../src/images/sanitize';
import { cleanCss, onlyLocalUrls } from '../src/images/svg-css';

const sanitize = defaultSvgSanitizer as (svg: string) => string;

const NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';
const wrap = (body: string, attrs = '') =>
  `<svg ${NS} viewBox="0 0 10 10"${attrs}><rect width="10" height="10" fill="#111"/>${body}</svg>`;

const parse = (text: string) => new DOMParser().parseFromString(text, 'image/svg+xml');

/** Every attribute value and text in the result, to look for anything that reaches outside. */
function everything(text: string): string {
  const doc = parse(text);
  const parts: string[] = [];
  for (const el of doc.querySelectorAll('*')) {
    parts.push(el.localName);
    for (const attr of el.attributes) parts.push(`${attr.name}=${attr.value}`);
  }
  parts.push(doc.documentElement.textContent ?? '');
  return parts.join('\n');
}

describe('malicious SVG', () => {
  test('scripts are removed', () => {
    const out = sanitize(wrap('<script>window.__pwned = 1</script><script href="x.js"/>'));
    expect(out).not.toMatch(/script|__pwned/i);
    expect(parse(out).querySelector('rect')).not.toBeNull();
  });

  test('event handlers are removed', () => {
    const out = sanitize(
      wrap('<circle r="2" onclick="alert(1)" onmouseover="alert(2)"/>', ' onload="alert(3)"'),
    );
    expect(out).not.toMatch(/\bon[a-z]+\s*=|alert/i);
    expect(parse(out).querySelector('circle')).not.toBeNull();
  });

  test('foreignObject and the HTML inside it are removed', () => {
    const out = sanitize(
      wrap(
        '<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml"><iframe src="https://evil.example/"></iframe>hi</div></foreignObject>',
      ),
    );
    expect(out).not.toMatch(/foreignObject|iframe|div|evil/i);
  });

  test('an outside picture is unlinked; a raster data URL stays, an SVG data URL does not', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const out = sanitize(
      wrap(
        `<image xlink:href="https://evil.example/x.png"/><image href="${png}"/><image href="data:image/svg+xml;base64,PHN2Zy8+"/><feImage href="http://evil.example/f"/>`,
      ),
    );
    expect(out).not.toMatch(/evil|svg\+xml/);
    expect(out).toContain(png);
  });

  test('<use> pointing at another file is removed', () => {
    const out = sanitize(
      wrap(
        '<use href="https://evil.example/sprite.svg#x"/><use xlink:href="sprite.svg#y"/><use href="//evil.example/z#z"/>',
      ),
    );
    expect(out).not.toMatch(/<use|evil|sprite/);
  });

  test('<style> loses @import and outside url(), keeps the rest', () => {
    const out = sanitize(
      wrap(
        '<style>@import url(https://evil.example/a.css); @import "https://evil.example/b.css"; rect { fill: red; background: url(http://evil.example/c) } .g { fill: url(#grad) }</style>',
      ),
    );
    expect(out).not.toMatch(/@import|evil/);
    expect(out).toContain('fill: red');
    expect(out).toContain('url(#grad)');
  });

  test('a style attribute with an outside url() loses it', () => {
    const out = sanitize(
      wrap(
        '<rect style="background:url(http://evil.example/t.png)"/><rect style="fill: URL( \'https://evil.example/u\' ); stroke: blue"/>',
      ),
    );
    expect(out).not.toMatch(/evil/);
    expect(out).toContain('stroke: blue');
  });

  test('CSS that could hide a reference is dropped whole', () => {
    expect(cleanCss('a { background: u\\72l(http://evil.example) }')).toBe('');
    expect(cleanCss('a { background: image-set("http://evil.example/i.png" 1x) }')).toBe('');
    expect(cleanCss('@im/**/port "http://evil.example/x.css";')).toBe('');
    expect(cleanCss('a { background: url("http://evil.example/unclosed }')).toBe('');
  });

  test('javascript: links are removed', () => {
    const out = sanitize(
      wrap(
        '<a href="javascript:alert(1)"><text y="5">click</text></a><a xlink:href=" java\tscript:alert(2)"><circle r="1"/></a>',
      ),
    );
    expect(out).not.toMatch(/javascript|java\s*script|alert/i);
    expect(out).toContain('click');
  });

  test('<animate> and <set> that would set a link to javascript: are removed', () => {
    const out = sanitize(
      wrap(
        '<a href="#ok"><animate attributeName="href" values="javascript:alert(1)"/><set attributeName="xlink:href" to="javascript:alert(2)"/><text y="5">x</text></a><animateTransform attributeName="transform" type="rotate" from="0" to="javascript:alert(3)"/>',
      ),
    );
    expect(out).not.toMatch(/javascript|alert|<animate\b|<set\b/i);
  });

  test('an external entity (XXE) is never read: the DOCTYPE goes, the reference stays text', () => {
    const out = sanitize(
      `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd"><!ENTITY lol "lol">]><svg ${NS}><text y="5">&xxe;&lol;</text></svg>`,
    );
    expect(out).not.toMatch(/DOCTYPE|ENTITY|passwd|root:/);
    expect(parse(out).querySelector('text')?.textContent).toBe('&xxe;&lol;');
  });

  test('an outside url() in a presentation attribute is removed', () => {
    const out = sanitize(
      wrap('<rect fill="url(https://evil.example/p.svg#g)" filter="url(http://evil.example#f)"/>'),
    );
    expect(out).not.toMatch(/evil/);
  });
});

describe('what is left', () => {
  test('refuses a file with nothing usable left, or no <svg> root', () => {
    const refused = (text: string) => {
      try {
        sanitize(text);
      } catch (error) {
        return (error as { problem?: string }).problem;
      }
      return 'passed';
    };
    expect(refused(`<svg ${NS}><script>alert(1)</script></svg>`)).toBe('svg-unusable');
    expect(refused(`<svg ${NS}><foreignObject><p>hi</p></foreignObject></svg>`)).toBe(
      'svg-unusable',
    );
    expect(refused(`<svg ${NS}><use href="https://evil.example/s.svg#x"/></svg>`)).toBe(
      'svg-unusable',
    );
    expect(refused('<p>not an svg</p>')).toBe('svg-unusable');
    expect(refused('')).toBe('svg-unusable');
    expect(refused(`<svg ${NS}><rect/></svg><svg ${NS}><rect/></svg>`)).toBe('svg-unusable');
    expect(refused(`<svg ${NS}><defs><rect id="r"/></defs><title>t</title></svg>`)).toBe(
      'svg-unusable',
    );
  });

  test('refuses every SVG where there is no DOM, never passing it through', () => {
    const noDom = domPurifySvgSanitizer({} as never);
    expect(() => noDom(wrap(''))).toThrow(expect.objectContaining({ problem: 'no-sanitizer' }));
  });
});

describe('benign SVG', () => {
  test('gradients, url(#id), <use href="#id">, paths and text survive intact', () => {
    const input = `<svg ${NS} width="40" height="20" viewBox="0 0 40 20"><defs><linearGradient id="grad" x1="0" x2="1"><stop offset="0" stop-color="#e5484d"/><stop offset="1" stop-color="#3b7fc4"/></linearGradient><clipPath id="clip"><rect width="40" height="20" rx="4"/></clipPath><filter id="blur"><feGaussianBlur stdDeviation="1"/></filter><symbol id="dot"><circle cx="2" cy="2" r="2"/></symbol></defs><g clip-path="url(#clip)"><rect width="40" height="20" fill="url(#grad)" filter="url(#blur)"/><path d="M0 10 L40 10" stroke="#111" stroke-width="2"/></g><use href="#dot" x="4" y="4"/><use xlink:href="#dot" x="10" y="4"/><text x="20" y="15" font-family="Patrick Hand">Hello &amp; welcome</text></svg>`;
    const out = sanitize(input);
    const doc = parse(out);
    const root = doc.documentElement;
    expect(root.localName).toBe('svg');
    expect(root.getAttribute('viewBox')).toBe('0 0 40 20');
    expect(root.getAttribute('width')).toBe('40');
    expect(doc.querySelectorAll('linearGradient stop')).toHaveLength(2);
    expect(doc.querySelector('rect[fill="url(#grad)"]')?.getAttribute('filter')).toBe('url(#blur)');
    expect(doc.querySelector('g')?.getAttribute('clip-path')).toBe('url(#clip)');
    expect(doc.querySelector('path')?.getAttribute('d')).toBe('M0 10 L40 10');
    const uses = [...doc.querySelectorAll('use')];
    expect(uses).toHaveLength(2);
    expect(uses[0]?.getAttribute('href')).toBe('#dot');
    expect(uses[1]?.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe('#dot');
    expect(doc.querySelector('text')?.textContent).toBe('Hello & welcome');
    expect(doc.querySelector('feGaussianBlur')).not.toBeNull();
  });

  test('a <style> with url(#id) and plain rules stays', () => {
    const out = sanitize(wrap('<style>.a { fill: url(#g); stroke: #333 }</style>'));
    expect(everything(out)).toContain('.a { fill: url(#g); stroke: #333 }');
  });

  test('onlyLocalUrls reads every quoting', () => {
    expect(onlyLocalUrls('url(#a) url("#b") url( \'#c\' )')).toBe(true);
    expect(onlyLocalUrls('url(#a) url("http://x")')).toBe(false);
    expect(onlyLocalUrls('no urls')).toBe(true);
  });
});
