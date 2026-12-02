import { createEditor, type Editor } from '@devella/core';

export const TAG_NAME = 'devella-canvas';

// Lets the module be imported where HTMLElement does not exist (server rendering, Node tests);
// the element can only be defined in a browser.
const Base: typeof HTMLElement =
  typeof HTMLElement === 'undefined' ? (class {} as typeof HTMLElement) : HTMLElement;

const STYLE = `
:host { display: block; position: relative; overflow: hidden; background: #efeef5; }
:host([hidden]) { display: none; }
.root { position: absolute; inset: 0; }
`;

/** `<devella-canvas>`: the Devella editor as a custom element. */
export class DevellaCanvas extends Base {
  #root: HTMLDivElement | null = null;
  #editor: Editor | null = null;

  connectedCallback(): void {
    if (!this.#root) {
      const shadow = this.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = STYLE;
      this.#root = document.createElement('div');
      this.#root.className = 'root';
      shadow.append(style, this.#root);
    }
    this.#editor ??= createEditor(this.#root);
  }

  disconnectedCallback(): void {
    this.#editor?.destroy();
    this.#editor = null;
  }
}

/** Registers `<devella-canvas>` unless it is already defined. Does nothing outside a browser. */
export function defineDevellaCanvas(): void {
  if (typeof customElements === 'undefined' || customElements.get(TAG_NAME)) return;
  customElements.define(TAG_NAME, DevellaCanvas);
}

declare global {
  interface HTMLElementTagNameMap {
    'devella-canvas': DevellaCanvas;
  }
}
