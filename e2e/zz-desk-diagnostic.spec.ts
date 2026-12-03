// TEMPORARY diagnostic for PR #54: how should the desk be drawn so software WebKit pans cheaply?
// Logs numbers only; removed once the CI numbers are read.
import { test } from '@playwright/test';
import type { DevellaCanvas } from '../packages/web/src/element';
import { example } from './big-document';

const VARIANTS = ['blank', 'svg-paths', 'svg-paths-crisp', 'css-composited', 'css-position'];

test('desk drawing variants while panning (diagnostic)', async ({ page }, info) => {
  await page.goto('/');
  const results: Record<string, { frames: number; p50: number; p95: number }> = {};
  for (const variant of VARIANTS) {
    await page.reload();
    results[variant] = await page.locator('devella-canvas').evaluate(
      async (el: DevellaCanvas, { doc, variant }) => {
        const template = variant.startsWith('svg-paths') ? 'grid' : 'blank';
        el.document = {
          ...doc,
          canvas: { color: null, template },
          viewport: { x: 0, y: 0, zoom: 1 },
        };
        const svg = el.shadowRoot?.querySelector('svg') as SVGSVGElement;
        const next = () => new Promise<number>((r) => requestAnimationFrame(r));
        await next();
        await next();
        if (variant === 'svg-paths-crisp') {
          svg.querySelector('.desk-lines')?.setAttribute('shape-rendering', 'crispEdges');
        }
        let layer: HTMLDivElement | null = null;
        if (variant.startsWith('css')) {
          layer = document.createElement('div');
          const minor = 'rgba(43, 40, 64, 0.045)';
          const major = 'rgba(43, 40, 64, 0.085)';
          layer.style.cssText = [
            'position:absolute',
            variant === 'css-composited' ? 'inset:-120px' : 'inset:0',
            'background-color:#efeef5',
            `background-image:linear-gradient(to right, ${major} 1px, transparent 1px),linear-gradient(to bottom, ${major} 1px, transparent 1px),linear-gradient(to right, ${minor} 1px, transparent 1px),linear-gradient(to bottom, ${minor} 1px, transparent 1px)`,
            'background-size:120px 120px,120px 120px,24px 24px,24px 24px',
            variant === 'css-composited' ? 'will-change:transform' : '',
          ].join(';');
          svg.style.position = 'relative';
          svg.style.background = 'transparent';
          (svg.querySelector('rect.desk') as SVGElement | null)?.setAttribute('fill', 'none');
          (svg.querySelector('rect.desk') as SVGElement | null)?.setAttribute('style', 'fill:none');
          svg.before(layer);
        }
        const wrap = (v: number, p: number) => ((v % p) + p) % p;
        const frames: number[] = [];
        let last = await next();
        const deadline = performance.now() + 3000;
        for (let i = 0; i < 90 && performance.now() < deadline; i++) {
          svg.dispatchEvent(
            new WheelEvent('wheel', {
              deltaX: Math.sin(i / 20) * 12,
              deltaY: 9,
              clientX: 300,
              clientY: 300,
              bubbles: true,
              cancelable: true,
            }),
          );
          const { x, y } = el.getDocument()?.viewport ?? { x: 0, y: 0 };
          if (layer && variant === 'css-composited') {
            layer.style.transform = `translate(${wrap(x, 120)}px, ${wrap(y, 120)}px)`;
          } else if (layer) {
            layer.style.backgroundPosition = `${x}px ${y}px`;
          }
          const now = await next();
          frames.push(now - last);
          last = now;
        }
        frames.sort((a, b) => a - b);
        const at = (p: number) =>
          frames[Math.min(frames.length - 1, Math.floor((frames.length * p) / 100))] ?? 0;
        return { frames: frames.length, p50: at(50), p95: at(95) };
      },
      { doc: { ...example, sheets: [], elements: [] }, variant },
    );
  }
  console.log(`[${info.project.name}] desk-variants ${JSON.stringify(results)}`);
});
