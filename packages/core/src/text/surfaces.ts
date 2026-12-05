// The two surfaces text is typed in, made on the first edit that needs each (an editor nobody
// types in has neither): a <textarea> for plain text (shape and line labels, table cells, to-do
// lines) and the rich text surface for text boxes and sticky notes. The text editing
// (editing.ts) places them, and says what their input means. Focus may move from a surface into
// UI marked `data-devella-keeps-typing` (the format bubble's link box) without ending the edit;
// it ends once focus leaves that UI for anything else than the surface.

import type { Element } from '../model';
import { RichSurface } from '../richtext/surface';
import type { Frozen } from '../store';
import type { EditText } from './edit-target';

export interface EditSurfacesHost {
  readonly container: HTMLElement;
  readonly svg: SVGSVGElement;
  /** The textarea's text changed. */
  input(): void;
  /** The rich text changed: its Markdown now. */
  write(markdown: string): void;
  /** A key the surface does not act on itself. */
  key(event: KeyboardEvent): void;
  /** Focus left the surface. */
  blur(): void;
  /** Ctrl/Cmd + click on a link. */
  follow(href: string): void;
  /** The selection in the rich text changed. */
  selected(): void;
  /** Ctrl/Cmd + K in the rich text. */
  link(): void;
}

/** UI that may take focus from a surface without ending the edit. */
export const KEEPS_TYPING = 'data-devella-keeps-typing';

const STYLE: Partial<CSSStyleDeclaration> = {
  position: 'absolute',
  zIndex: '1',
  margin: '0',
  padding: '0',
  border: '0',
  outline: 'none',
  background: 'transparent',
  resize: 'none',
  overflow: 'hidden',
  overflowWrap: 'break-word',
  boxSizing: 'content-box',
  minWidth: '1px',
  transformOrigin: '0 0',
};

export class EditSurfaces {
  readonly #host: EditSurfacesHost;
  #textarea: HTMLTextAreaElement | null = null;
  #rich: RichSurface | null = null;
  /** Stops watching the UI that took focus while keeping the edit going. */
  #unkeep: (() => void) | null = null;
  readonly #off: (() => void)[] = [];

  constructor(host: EditSurfacesHost) {
    this.#host = host;
  }

  get area(): HTMLTextAreaElement {
    if (this.#textarea) return this.#textarea;
    const host = this.#host;
    const area = host.container.ownerDocument.createElement('textarea');
    this.#textarea = area;
    Object.assign(area.style, STYLE);
    area.hidden = true;
    area.spellcheck = false;
    area.setAttribute('data-devella-text-editor', '');
    host.container.append(area);

    const listen = (type: string, fn: (event: never) => void) => {
      area.addEventListener(type, fn as EventListener);
      this.#off.push(() => area.removeEventListener(type, fn as EventListener));
    };
    listen('input', () => host.input());
    listen('blur', (event: FocusEvent) => this.#blur(event));
    listen('keydown', (event: KeyboardEvent) => host.key(event));
    listen('wheel', (event: WheelEvent) => {
      event.preventDefault();
      this.#wheel(event);
    });
    return area;
  }

  get rich(): RichSurface {
    if (this.#rich) return this.#rich;
    const host = this.#host;
    this.#rich = new RichSurface({
      container: host.container,
      changed: (markdown) => host.write(markdown),
      key: (event) => host.key(event),
      blur: (event) => this.#blur(event),
      selected: () => host.selected(),
      link: () => host.link(),
      wheel: (event) => this.#wheel(event),
      follow: (href) => host.follow(href),
    });
    Object.assign(this.#rich.element.style, STYLE);
    return this.#rich;
  }

  /** The rich surface's element (`rich`), or the textarea. */
  node(rich: boolean): HTMLElement {
    return rich ? this.rich.element : this.area;
  }

  /** What has been typed: Markdown in the rich surface, plain text in the textarea. */
  value(rich: boolean): string {
    return rich ? this.rich.markdown : this.area.value;
  }

  /** Shows `text` of block `el` in the rich surface (`rich`) or the textarea, named `label`. */
  show(rich: boolean, text: EditText, el: Frozen<Element> | undefined, label: string): void {
    if (rich) {
      const style = el && 'style' in el ? el.style : undefined;
      const check = el && 'checkStyle' in el ? el.checkStyle : undefined;
      this.rich.show(text.text, style ?? { font: '', fontSize: 24, lineHeight: 1.3 }, check);
    } else {
      this.area.value = text.plain;
      this.area.hidden = false;
    }
    this.node(rich).setAttribute('aria-label', label);
  }

  hide(rich: boolean): void {
    if (rich) {
      this.rich.hide();
    } else {
      this.area.hidden = true;
      this.area.blur?.();
    }
  }

  /**
   * Focuses the surface, the textarea's caret at `caret` (default: the end), while `current`;
   * again once a press that may still move focus has ended.
   */
  focus(rich: boolean, current: () => boolean, caret?: number): void {
    if (rich) {
      const surface = this.rich;
      // Typing that came first has put the caret where it belongs.
      const focus = () => current() && !surface.touched && surface.focus();
      focus();
      setTimeout(focus, 0);
      return;
    }
    const area = this.area;
    const opened = area.value;
    const focus = () => {
      if (!current()) return;
      area.focus?.({ preventScroll: true });
      if (area.value !== opened) return;
      const at = Math.min(caret ?? opened.length, opened.length);
      area.setSelectionRange?.(at, at);
    };
    focus();
    setTimeout(focus, 0);
  }

  destroy(): void {
    this.#unkeep?.();
    for (const off of this.#off.splice(0)) off();
    this.#textarea?.remove();
    this.#textarea = null;
    this.#rich?.destroy();
    this.#rich = null;
  }

  // Focus left a surface: the edit ends, unless focus went into UI that keeps it going.
  #blur(event: FocusEvent): void {
    this.#unkeep?.();
    const holder = keeper(event.relatedTarget);
    if (!holder) {
      this.#host.blur();
      return;
    }
    const left = (out: FocusEvent) => {
      const to = out.relatedTarget as Node | null;
      if (to && holder.contains(to)) return;
      this.#unkeep?.();
      if (to && to === this.#rich?.element) return;
      this.#host.blur();
    };
    holder.addEventListener('focusout', left);
    this.#unkeep = () => {
      holder.removeEventListener('focusout', left);
      this.#unkeep = null;
    };
  }

  // The wheel still pans and zooms the canvas while the pointer is over the text.
  #wheel(event: WheelEvent): void {
    const Wheel = this.#host.container.ownerDocument.defaultView?.WheelEvent;
    if (Wheel) this.#host.svg.dispatchEvent(new Wheel('wheel', event));
  }
}

// The UI marked to keep the edit going that `target` is in, if any.
function keeper(target: EventTarget | null): HTMLElement | null {
  const el = target as HTMLElement | null;
  return el?.closest?.<HTMLElement>(`[${KEEPS_TYPING}]`) ?? null;
}
