// The browser's selection inside the rich text surface, also when the editor sits in a shadow
// root (where engines report it in different ways): reading it, setting it, and where it is on
// screen.

import { domFromPos } from './dom';
import { collapsed, ordered, type RichRange } from './edit';
import { wordsIn } from './format';
import type { RichText } from './model';

/** The selection in the surface, as the format bubble needs it. */
export interface SurfaceSelection {
  /** The words selected (empty for a caret). */
  text: string;
  collapsed: boolean;
  /** A mouse button is still down making it. */
  selecting: boolean;
  /** Where it is on the page; null when not laid out. */
  rect: DOMRect | null;
}

/** `range` of `text`, drawn in `root`, as a `SurfaceSelection`. */
export function selectionOf(
  root: HTMLElement,
  text: RichText,
  range: RichRange,
  selecting: boolean,
): SurfaceSelection {
  const { start, end } = ordered(range);
  let rect: DOMRect | null = null;
  // Laid out only in a browser (the unit tests have no tree walker).
  if ('createTreeWalker' in root.ownerDocument) {
    const a = domFromPos(root, start);
    const b = domFromPos(root, end);
    rect = rangeRect(root, {
      startContainer: a.node,
      startOffset: a.offset,
      endContainer: b.node,
      endOffset: b.offset,
      collapsed: collapsed(range),
    });
  }
  return { text: wordsIn(text, range), collapsed: collapsed(range), selecting, rect };
}

/** The selection inside `root` as a DOM range, or null when it is elsewhere. */
export function domRange(root: HTMLElement): AbstractRange | null {
  const doc = root.ownerDocument;
  const owner = root.getRootNode?.() ?? doc;
  const shadow =
    owner !== doc && owner.nodeType === 11
      ? (owner as ShadowRoot & { getSelection?(): Selection })
      : null;
  const selection = shadow?.getSelection?.() ?? doc.getSelection?.();
  if (!selection) return null;
  const composed = (
    selection as Selection & {
      getComposedRanges?(options: unknown): StaticRange[];
    }
  ).getComposedRanges;
  if (shadow && !shadow.getSelection && composed) {
    try {
      const [range] = composed.call(selection, { shadowRoots: [shadow] });
      if (range && root.contains(range.startContainer)) return range;
    } catch {
      // Older engines take the shadow roots as arguments.
      const [range] = (composed as (...roots: ShadowRoot[]) => StaticRange[]).call(
        selection,
        shadow,
      );
      if (range && root.contains(range.startContainer)) return range;
    }
  }
  if (!selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  return root.contains(range.startContainer) ? range : null;
}

/** A point in the surface's DOM. */
export interface DomPoint {
  node: Node;
  offset: number;
}

/** Selects between the points `ends` gives inside `root` (asked only when there is a selection). */
export function selectDom(root: HTMLElement, ends: () => [DomPoint, DomPoint]): void {
  const doc = root.ownerDocument;
  const owner = (root.getRootNode?.() ?? doc) as ShadowRoot & { getSelection?(): Selection };
  const selection = (owner !== (doc as unknown) && owner.getSelection?.()) || doc.getSelection?.();
  if (!selection) return;
  const [a, b] = ends();
  try {
    selection.setBaseAndExtent(a.node, a.offset, b.node, b.offset);
  } catch {
    // Not in the document (yet): the next selection read falls back to the kept range.
  }
}

/** Where `range` is on the page: its words, or for a caret its line. Null when not laid out. */
export function rangeRect(root: HTMLElement, range: AbstractRange): DOMRect | null {
  const doc = root.ownerDocument;
  if (!doc.createRange) return null;
  const live = doc.createRange();
  try {
    live.setStart(range.startContainer, range.startOffset);
    live.setEnd(range.endContainer, range.endOffset);
  } catch {
    return null;
  }
  let rect = live.getBoundingClientRect?.();
  if (rect && rect.width === 0 && rect.height === 0) {
    // A caret on an empty line has no box of its own: its line has.
    const line = (range.startContainer as Element).closest
      ? (range.startContainer as Element)
      : range.startContainer.parentElement;
    rect = line?.getBoundingClientRect?.() ?? rect;
  }
  return rect && (rect.width > 0 || rect.height > 0) ? rect : null;
}
