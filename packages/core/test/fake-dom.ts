// Just enough of the DOM for the editor and the scene view. Core's tests run in Node without a
// DOM library; real browsers are covered by the Playwright specs.

type Listener = (event: unknown) => void;

export class FakeEventTarget {
  readonly listeners: Map<string, Set<Listener>> = new Map();

  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }

  /** Calls the listeners for `event.type`. */
  dispatch<E extends { type: string }>(event: E): E {
    for (const listener of [...(this.listeners.get(event.type) ?? [])]) listener(event);
    return event;
  }
}

export class FakeNode extends FakeEventTarget {
  parentNode: FakeElement | null = null;
  constructor(readonly ownerDocument: FakeDocument) {
    super();
  }

  get nextSibling(): FakeNode | null {
    const siblings = this.parentNode?.childNodes;
    return siblings?.[siblings.indexOf(this) + 1] ?? null;
  }

  remove(): void {
    this.parentNode?.removeChild(this);
  }

  replaceWith(node: FakeNode): void {
    const parent = this.parentNode;
    if (!parent) return;
    parent.insertBefore(node, this);
    parent.removeChild(this);
  }
}

export class FakeText extends FakeNode {
  readonly nodeType = 3;
  constructor(
    doc: FakeDocument,
    public data: string,
  ) {
    super(doc);
  }
}

// An element's style: its properties, and `setProperty` for custom ones, as the browser has it.
function fakeStyle(): Record<string, string> {
  const style: Record<string, string> = {};
  Object.defineProperty(style, 'setProperty', {
    enumerable: false,
    value: (name: string, value: string) => {
      style[name] = value;
    },
  });
  return style;
}

export class FakeElement extends FakeNode {
  readonly childNodes: FakeNode[] = [];
  readonly attributes: Map<string, string> = new Map();
  readonly nodeType = 1;
  readonly style: Record<string, string> = fakeStyle();
  textContent = '';
  /** The shadow root from `attachShadow`, open or closed, so tests can look inside. */
  shadow: FakeElement | null = null;

  constructor(
    doc: FakeDocument,
    readonly tagName: string,
  ) {
    super(doc);
  }

  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): FakeNode | null {
    return this.childNodes.at(-1) ?? null;
  }

  get childElementCount(): number {
    return this.children.length;
  }

  get children(): FakeElement[] {
    return this.childNodes.filter((n): n is FakeElement => n instanceof FakeElement);
  }

  attachShadow(_init: { mode: string }): FakeElement {
    this.shadow = new FakeElement(this.ownerDocument, '#shadow-root');
    return this.shadow;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  getAttributeNames(): string[] {
    return [...this.attributes.keys()];
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  replaceChildren(...nodes: FakeNode[]): void {
    for (const child of [...this.childNodes]) this.removeChild(child);
    this.append(...nodes);
  }

  appendChild(node: FakeNode): FakeNode {
    return this.insertBefore(node, null);
  }

  append(...nodes: FakeNode[]): void {
    for (const node of nodes) this.appendChild(node);
  }

  /** The text inside, as the browser's `textContent` reads it once there are child nodes. */
  get text(): string {
    return this.childNodes
      .map((node) => (node instanceof FakeText ? node.data : (node as FakeElement).text))
      .join('');
  }

  insertBefore(node: FakeNode, ref: FakeNode | null): FakeNode {
    node.parentNode?.removeChild(node);
    const at = ref ? this.childNodes.indexOf(ref) : this.childNodes.length;
    if (at < 0) throw new Error('insertBefore: ref is not a child');
    this.childNodes.splice(at, 0, node);
    node.parentNode = this;
    return node;
  }

  removeChild(node: FakeNode): FakeNode {
    const at = this.childNodes.indexOf(node);
    if (at < 0) throw new Error('removeChild: not a child');
    this.childNodes.splice(at, 1);
    node.parentNode = null;
    return node;
  }

  /** Every element inside this one, depth first. */
  descendants(): FakeElement[] {
    return this.children.flatMap((child) => [child, ...child.descendants()]);
  }

  /** Elements inside with this attribute (and value, if given). */
  find(attr: string, value?: string): FakeElement[] {
    return this.descendants().filter((el) =>
      value === undefined ? el.attributes.has(attr) : el.getAttribute(attr) === value,
    );
  }
}

export class FakeDocument {
  /** Null, like a document without a window; a test can set one for key events. */
  defaultView: FakeEventTarget | null = null;

  createElementNS(_ns: string, tag: string): FakeElement {
    return new FakeElement(this, tag);
  }

  createElement(tag: string): FakeElement {
    return new FakeElement(this, tag);
  }

  createTextNode(data: string): FakeText {
    return new FakeText(this, data);
  }
}

/** A container to mount an editor in, typed as the real thing. */
export function fakeContainer(): { container: HTMLElement; root: FakeElement } {
  const root = new FakeDocument().createElement('div');
  return { container: root as unknown as HTMLElement, root };
}

/** The rich text surface text boxes and sticky notes are typed in, once made. */
export function richSurface(root: FakeElement): (FakeElement & { hidden: boolean }) | undefined {
  return root.find('data-devella-rich')[0] as (FakeElement & { hidden: boolean }) | undefined;
}

// Shows `value` in the rich text surface as the browser leaves it after typing: a plain line per
// block (marks it held are gone, as when they are typed over).
function showRich(surface: FakeElement, value: string): void {
  const doc = surface.ownerDocument;
  surface.replaceChildren(
    ...value.split('\n').map((line) => {
      const block = doc.createElement('div');
      block.setAttribute('data-block', '');
      block.setAttribute('data-kind', 'paragraph');
      block.append(line ? doc.createTextNode(line) : doc.createElement('br'));
      return block;
    }),
  );
}

/** Types `value` into the rich text surface: all its text from then on. */
export function typeRich(surface: FakeElement, value: string): void {
  showRich(surface, value);
  surface.dispatch({ type: 'input', inputType: 'insertText', data: value.slice(-1) || null });
}

/**
 * Leaves the rich text surface in the middle of a word, as an input method or a phone's keyboard
 * does: `value` shows, its last word is still being composed (no `compositionend` yet).
 */
export function composeRich(surface: FakeElement, value: string): void {
  surface.dispatch({ type: 'compositionstart' });
  showRich(surface, value);
  const data = value.split(/\s/).at(-1);
  surface.dispatch({ type: 'input', inputType: 'insertCompositionText', data, isComposing: true });
}

/** The words the rich text surface shows, a line per block. */
export function richWords(surface: FakeElement): string {
  return surface.children.map((block) => block.text).join('\n');
}
