import {
  createEditor,
  type Document,
  type Editor,
  type EditorChangeEvent,
  type Frozen,
} from '@devella/core';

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

/**
 * `<devella-canvas>`: the Devella editor as a custom element. Set `document` to show a saved
 * document; listen for `devella-change` (its `detail` has `document` and `origin`) to save it.
 */
export class DevellaCanvas extends Base {
  #root: HTMLDivElement | null = null;
  #editor: Editor | null = null;
  // Set before the element is on the page, or kept while it is off the page.
  #document: unknown;

  /** The current document (frozen), or the one waiting to be shown. */
  get document(): Frozen<Document> | undefined {
    return this.#editor ? this.#editor.getDocument() : (this.#document as Frozen<Document>);
  }

  /** Shows a saved document; it is validated and migrated, and undo history starts over. */
  set document(value: unknown) {
    if (this.#editor) this.#editor.load(value);
    else this.#document = value;
  }

  /**
   * The editor while the element is on the page (null otherwise), for methods the element does
   * not forward, such as `addSheet` or `setCanvas`.
   */
  get editor(): Editor | null {
    return this.#editor;
  }

  load(document: unknown): void {
    this.document = document;
  }

  getDocument(): Frozen<Document> | undefined {
    return this.document;
  }

  undo(): boolean {
    return this.#editor?.undo() ?? false;
  }

  redo(): boolean {
    return this.#editor?.redo() ?? false;
  }

  connectedCallback(): void {
    if (!this.#root) {
      const shadow = this.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = STYLE;
      this.#root = document.createElement('div');
      this.#root.className = 'root';
      shadow.append(style, this.#root);
    }
    if (this.#editor) return;
    this.#editor = createEditor(this.#root, { document: this.#document });
    this.#document = undefined;
    this.#editor.on('change', (detail: EditorChangeEvent) => {
      this.dispatchEvent(new CustomEvent('devella-change', { detail }));
    });
  }

  disconnectedCallback(): void {
    if (!this.#editor) return;
    const editor = this.#editor;
    this.#editor = null;
    this.#document = editor.getDocument();
    editor.destroy();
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
  interface HTMLElementEventMap {
    'devella-change': CustomEvent<EditorChangeEvent>;
  }
}
