import { describe, expect, test } from 'vitest';
import { createEditor } from '../src/editor';

// Just enough of the DOM for createEditor; core's tests run in Node without a DOM library.
function fakeContainer() {
  const children: FakeElement[] = [];
  class FakeElement {
    attributes = new Map<string, string>();
    style: Record<string, string> = {};
    setAttribute(name: string, value: string) {
      this.attributes.set(name, value);
    }
    remove() {
      children.splice(children.indexOf(this), 1);
    }
  }
  const container = {
    ownerDocument: { createElementNS: () => new FakeElement() },
    append: (child: FakeElement) => children.push(child),
  };
  return { container: container as unknown as HTMLElement, children };
}

describe('createEditor', () => {
  test('mounts a labelled SVG and removes it on destroy', () => {
    const { container, children } = fakeContainer();
    const editor = createEditor(container);
    expect(children).toHaveLength(1);
    expect(children[0]?.attributes.get('aria-label')).toBe('Notes canvas');
    editor.destroy();
    expect(children).toHaveLength(0);
  });

  test('takes UI text from locale and messages, falling back to English', () => {
    const translated = fakeContainer();
    createEditor(translated.container, { locale: 'id', messages: { 'canvas.label': 'Kanvas' } });
    expect(translated.children[0]?.attributes.get('aria-label')).toBe('Kanvas');

    const untranslated = fakeContainer();
    createEditor(untranslated.container, { locale: 'id', messages: {} });
    expect(untranslated.children[0]?.attributes.get('aria-label')).toBe('Notes canvas');
  });
});
