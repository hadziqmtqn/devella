// Draws what the buttons of the bubble, the strip and the settings panel show (model.ts `Face`),
// their names, and the colour picker.

import { bubbleIcon } from './icons';
import type { BarPicker, Face } from './model';

/** What a button shows (model.ts `Face`); the settings panel draws its buttons with it too. */
export function faceElement(doc: Document, face: Face): Element {
  if ('icon' in face) {
    const svg = bubbleIcon(doc, face.icon);
    if (face.text === undefined) return svg;
    const both = doc.createElement('span');
    both.className = 'devella-bb-icontext';
    const text = doc.createElement('span');
    text.textContent = face.text;
    both.append(svg, text);
    return both;
  }
  const span = doc.createElement('span');
  if ('text' in face) {
    span.className = 'devella-bb-text';
    span.textContent = face.text;
    if (face.font) {
      span.className += ' devella-bb-font';
      span.style.fontFamily = `"${face.font.replace(/["\\]/g, '')}", cursive`;
    }
  } else if ('color' in face) {
    span.className = 'devella-dot';
    if (face.color === null) span.className += ' devella-dot-none';
    else if (face.color === 'auto') span.className += ' devella-dot-auto';
    else span.style.background = face.color;
  } else {
    span.className = 'devella-th';
    span.style.height = `${face.bar}px`;
  }
  return span;
}

/**
 * Names button `b`: its tooltip is `label`. When the face is words the label does not contain
 * (a choice with a longer tip), the words are its name and the tip its description, so what is
 * read out matches what is seen.
 */
export function nameButton(b: Element, label: string, face: Face): void {
  b.setAttribute('data-tip', label);
  // With an icon, the label tells apart faces that share their words (15° left and right); a
  // sample in a font ("Aa") is named by its label, the font's name.
  const text = 'text' in face && !('icon' in face) && !('font' in face) ? face.text : undefined;
  if (text && !label.toLowerCase().includes(text.toLowerCase())) {
    b.setAttribute('aria-label', text);
    b.setAttribute('aria-description', label);
  } else {
    b.setAttribute('aria-label', label);
  }
}

/** The colour picker (the browser's own) as a rainbow dot. */
export function pickerElement(doc: Document, entry: BarPicker): HTMLElement {
  const label = doc.createElement('label');
  label.className = 'devella-bb devella-bb-swatch devella-bb-picker';
  label.setAttribute('data-id', entry.id);
  label.setAttribute('data-tip', entry.label);
  const dot = doc.createElement('span');
  dot.className = 'devella-dot devella-dot-pick';
  if (entry.pressed) {
    label.setAttribute('data-picked', '');
    dot.style.background = entry.value;
  }
  const input = doc.createElement('input');
  input.type = 'color';
  input.value = entry.value;
  input.setAttribute('aria-label', entry.label);
  input.addEventListener('change', () => entry.pick(input.value));
  label.append(dot, input);
  return label;
}
