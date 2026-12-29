// Reading mode in the built-in UI (spec, Template, sampul, dan mode baca): the book button beside
// the zoom controls opens it; a bar at the bottom shows the page's name and number with Previous,
// Next and Done. While reading, the rest of the UI hides (`hideWhileReading`, mounted whatever
// parts are on). Uses only the public editor API (`enterReadingMode`, `exitReadingMode`,
// `getReadingPage`, `setReadingPage`, the `readingchange` event); `ui: { reading: false }` leaves
// the button and the bar out.

import type { Editor } from '../../api';
import type { Translate } from '../../i18n';
import type { ReadingPage } from '../../reading';
import { hasFocus } from '../focus';
import { drawIcon, type IconShape } from '../toolbar/icons';
import { SIDE_GAP, standsAtSide } from './side';
import { NAME_MAX, NAME_PADDING } from './style';

export { READING_BAR_BOTTOM, READING_CHROME_STYLE, READING_STYLE } from './style';

export interface ReadingBar {
  readonly bar: HTMLElement;
  /** Puts the bar at the bottom, or at the side (true), by the `room` between the insets, px. */
  place(room: { width: number; height: number }): boolean;
  /** Room the bar takes at the left edge, px: 0 at the bottom, or while it is hidden. */
  left(): number;
  /** How much further to the right the bar would reach with the longest page name, px. */
  reach(): number;
  destroy(): void;
}

const ICONS: Record<'book' | 'previous' | 'next', IconShape[]> = {
  book: [
    [
      'path',
      'M12 6.5c-2-1.5-4.8-2-8-1.6v12.6c3.2-.4 6 .1 8 1.6 2-1.5 4.8-2 8-1.6V4.9c-3.2-.4-6 .1-8 1.6z',
    ],
    ['path', 'M12 6.5v12.6'],
  ],
  previous: [['path', 'M14.5 6l-6 6 6 6']],
  next: [['path', 'M9.5 6l6 6-6 6']],
};

/** Marks `root` while reading, so its stylesheet hides every part but the reading bar. */
export function hideWhileReading(root: HTMLElement, editor: Editor): () => void {
  const show = (page: ReadingPage | null) => {
    if (page) root.setAttribute('data-reading', '');
    else root.removeAttribute('data-reading');
  };
  show(editor.getReadingPage());
  return editor.on('readingchange', show);
}

/**
 * Puts the book button in the zoom bar (or, without one, in a bar of its own in the same place) and
 * the reading bar in `root`.
 */
export function mountReading(
  root: HTMLElement,
  editor: Editor,
  t: Translate,
  /** Puts the book button in the zoom bar; without one it gets a bar of its own. */
  placeInZoomBar: ((button: HTMLElement) => void) | null,
): ReadingBar {
  const doc = root.ownerDocument;
  const button = (label: string, icon: keyof typeof ICONS | null, run: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.setAttribute('data-tip', label);
    if (icon) b.append(drawIcon(doc, icon, ICONS[icon]));
    b.addEventListener('click', run);
    return b;
  };

  const open = button(t('reading.open'), 'book', () => {
    if (editor.getReadingPage()) editor.exitReadingMode();
    else editor.enterReadingMode();
  });
  open.className = 'devella-read-open';
  open.setAttribute('aria-pressed', 'false');
  let own: HTMLElement | null = null;
  if (placeInZoomBar) placeInZoomBar(open);
  else {
    own = doc.createElement('div');
    own.className = 'devella-zoom';
    own.append(open);
    root.append(own);
  }

  const bar = doc.createElement('div');
  bar.className = 'devella-read';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', t('reading.label'));
  bar.hidden = true;
  const turn = (by: number) => () => {
    const page = editor.getReadingPage();
    if (page) editor.setReadingPage(page.index + by);
  };
  const previous = button(t('reading.previous'), 'previous', turn(-1));
  const next = button(t('reading.next'), 'next', turn(1));
  previous.setAttribute('data-read-turn', 'previous');
  next.setAttribute('data-read-turn', 'next');
  const info = doc.createElement('span');
  info.className = 'devella-read-info';
  const text = doc.createElement('span');
  text.className = 'devella-read-text';
  const name = doc.createElement('span');
  name.className = 'devella-read-name';
  const position = doc.createElement('span');
  position.className = 'devella-read-position';
  text.append(name, position);
  info.append(text);
  const sep = doc.createElement('span');
  sep.className = 'devella-read-sep';
  const done = button(t('reading.done'), null, () => editor.exitReadingMode());
  done.removeAttribute('data-tip');
  done.removeAttribute('aria-label');
  done.textContent = t('reading.done');
  done.setAttribute('data-read-done', '');
  bar.append(previous, info, next, sep, done);
  // A press on the bar keeps the focus on the canvas, so the page keys go on working (Safari and
  // Firefox would otherwise drop it on the page); Tab still reaches the buttons.
  bar.addEventListener('mousedown', (event) => event.preventDefault());
  root.append(bar);

  const setText = (el: HTMLElement, text: string) => {
    if (el.textContent !== text) el.textContent = text;
  };
  const show = (page: ReadingPage | null) => {
    // A button that hides or turns off would drop the focus out of the editor, and its keys.
    const focused = hasFocus(bar);
    bar.hidden = !page;
    open.setAttribute('aria-pressed', String(!!page));
    if (page) {
      setText(name, page.name);
      setText(position, t('reading.position', { current: page.index + 1, total: page.count }));
      previous.disabled = page.index === 0;
      next.disabled = page.index >= page.count - 1;
    }
    if (focused && !hasFocus(bar)) editor.focus();
  };
  // Without pages there is nothing to read.
  const enable = () => {
    open.disabled = editor.getDocument().sheets.length === 0;
  };
  show(editor.getReadingPage());
  enable();
  const offs = [editor.on('readingchange', show), editor.on('change', enable)];
  return {
    bar,
    place(room) {
      const side = standsAtSide(room);
      if (side) bar.setAttribute('data-side', '');
      else bar.removeAttribute('data-side');
      bar.setAttribute('aria-orientation', side ? 'vertical' : 'horizontal');
      return side;
    },
    left() {
      const width = bar.hasAttribute('data-side') ? bar.getBoundingClientRect().width : 0;
      return width && width + 2 * SIDE_GAP;
    },
    reach() {
      const box = bar.getBoundingClientRect();
      const longer = NAME_MAX + 2 * NAME_PADDING - info.getBoundingClientRect().width;
      // It is centred by its left edge, so it gets no wider than from there to the editor's edge.
      const room = root.getBoundingClientRect().right - (box.left + box.right) / 2;
      return Math.max(0, (Math.min(box.width + longer, room) - box.width) / 2);
    },
    destroy() {
      for (const off of offs) off();
      open.remove();
      own?.remove();
      bar.remove();
    },
  };
}
