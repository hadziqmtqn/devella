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
  constructor(
    doc: FakeDocument,
    readonly data: string,
  ) {
    super(doc);
  }
}

export class FakeElement extends FakeNode {
  readonly childNodes: FakeNode[] = [];
  readonly attributes: Map<string, string> = new Map();
  readonly style: Record<string, string> = {};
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
