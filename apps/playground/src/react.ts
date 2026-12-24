// The React wrapper's page (/react.html): <DevellaCanvas> with its document kept in React state,
// a theme switch, a toolbar switch and one that unmounts the canvas, for trying @devella/react and
// for its e2e spec.
import { DevellaCanvas } from '@devella/react';
import { createElement as h, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';

function App() {
  const [document, setDocument] = useState<unknown>(undefined);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [toolbar, setToolbar] = useState(true);
  const [mounted, setMounted] = useState(true);
  const [changes, setChanges] = useState(0);
  return h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', height: '100%' } },
    h(
      'div',
      { style: { display: 'flex', gap: 8, padding: 8, font: '14px system-ui' } },
      h(
        'button',
        { type: 'button', onClick: () => setTheme(theme === 'light' ? 'dark' : 'light') },
        `Theme: ${theme}`,
      ),
      h(
        'button',
        { type: 'button', onClick: () => setToolbar(!toolbar) },
        toolbar ? 'Hide toolbar' : 'Show toolbar',
      ),
      h(
        'button',
        { type: 'button', onClick: () => setMounted(!mounted) },
        mounted ? 'Unmount canvas' : 'Mount canvas',
      ),
      h('output', { 'data-testid': 'changes' }, `${changes} changes`),
    ),
    mounted &&
      h(DevellaCanvas, {
        document,
        theme,
        toolbar,
        onChange: (event) => {
          setDocument(event.document);
          setChanges((n) => n + 1);
        },
        style: { flex: 1, minHeight: 0 },
      }),
  );
}

const root = window.document.getElementById('root');
if (root) createRoot(root).render(h(StrictMode, null, h(App)));
