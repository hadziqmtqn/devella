// On the server <DevellaCanvas> renders only its empty <div>: no custom element, no editor.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, test } from 'vitest';
import { DevellaCanvas } from '../src/index';

test('renders an empty div on the server and defines nothing', () => {
  const html = renderToString(
    createElement(DevellaCanvas, { className: 'notes', document: { schemaVersion: 2 } }),
  );
  expect(html).toBe('<div class="notes"></div>');
  expect(typeof customElements).toBe('undefined');
});
