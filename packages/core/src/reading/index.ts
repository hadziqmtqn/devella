// Reading mode (#34): one page at a time without editing chrome. `mountReading` makes its parts
// for an editor and wires them to the canvas: the state (api.ts), the input that turns pages and
// takes single clicks (tool.ts), the keys (keys.ts) and the click targets (targets.ts).

import type { InputController } from '../input/controller';
import { visibleWorld } from '../input/viewport';
import { mountInsetProbe, type ResolvedUiInsets } from '../insets';
import type { SpatialIndex } from '../render/spatial';
import type { RichTextActions } from '../richtext/api';
import { isPageLink, pageOfLink } from '../richtext/links';
import type { Selection } from '../selection/selection';
import type { DocumentStore } from '../store';
import type { Todos } from '../todo/api';
import { ReadingMode } from './api';
import { BAR_AT_REST, type ReadingBarPlace, sameBarPlace } from './fit';
import { bindReadingKeys } from './keys';
import { ReadingTargets } from './targets';
import { ReadingTool } from './tool';

export type { ReadingCommands, ReadingPage } from './api';
export { ReadingMode } from './api';
export { type ReadingBarPlace, readingViewport } from './fit';
export * from './navigation';
export { type ReadingTarget, ReadingTargets } from './targets';

export interface ReadingParts {
  readonly store: DocumentStore;
  readonly container: HTMLElement;
  readonly svg: SVGSVGElement;
  readonly input: InputController;
  readonly selection: Selection;
  readonly todos: Todos;
  readonly richText: RichTextActions;
  /** The scene: shows only the page being read. */
  readonly view: { setReading(id: string | null): void };
  /** The insets to start with; `setInsets` changes them. */
  readonly insets: ResolvedUiInsets;
  /** The spatial index, in step with the current document. */
  index(): SpatialIndex;
  size(): { width: number; height: number } | null;
  /** Ends typing, keeping the text. */
  commit(): void;
  /** Picks the select tool, so reading ends where editing is plain. */
  selectTool(): void;
}

export interface MountedReading {
  readonly mode: ReadingMode;
  /** Where kinds of click targets are added (the editor adds recall-cover tape here). */
  readonly targets: ReadingTargets;
  /** Fits the page in the room `insets` leave. */
  setInsets(insets: ResolvedUiInsets): void;
  /** Fits the page clear of the built-in UI's bar. */
  setBar(place: ReadingBarPlace): void;
  destroy(): void;
}

export function mountReading(parts: ReadingParts): MountedReading {
  const { store, input, richText, todos } = parts;
  const win = parts.container.ownerDocument.defaultView;
  const targets = new ReadingTargets();
  const edges = mountInsetProbe(parts.container, parts.insets, () => mode.refit());
  let bar = BAR_AT_REST;
  const tool = new ReadingTool({
    actionAt: (at) => (mode.pageId ? targets.at(store, parts.index(), mode.pageId, at) : null),
    width: () => parts.size()?.width ?? 0,
    turn: (turn) => mode.turn(turn),
    now: () => win?.performance.now() ?? Date.now(),
  });
  const mode = new ReadingMode({
    store,
    size: parts.size,
    insets: edges.read,
    bar: () => bar,
    visible: () => {
      const size = parts.size();
      return size && visibleWorld(store.document.viewport, size.width, size.height);
    },
    prepare: () => {
      parts.commit();
      parts.selection.set([], store.document);
      parts.selectTool();
      parts.svg.focus?.({ preventScroll: true });
    },
    showing: (id) => {
      parts.view.setReading(id);
      input.setOverride(id === null ? null : tool);
    },
  });

  // A to-do's or a checklist's box ticks; a link follows: a page link turns to that page.
  targets.add((el, at) => (el.type === 'todo' ? todos.checkAction(el, at) : null));
  targets.add((el, at) => richText.action(el, at, false));
  targets.add((el, at) => {
    const href = richText.linkAt(el, at);
    if (!href) return null;
    const run = () => {
      const page = isPageLink(href) ? pageOfLink(store.document, href) : undefined;
      if (page) mode.show(page.id);
      else richText.openLink(href);
    };
    return { cursor: 'pointer', run };
  });

  const unbindKeys = bindReadingKeys(parts.container, {
    active: () => mode.active,
    turn: (turn) => mode.turn(turn),
    exit: () => mode.exit(),
  });
  return {
    mode,
    targets,
    setInsets(insets) {
      edges.set(insets);
      mode.refit();
    },
    setBar(place) {
      if (sameBarPlace(place, bar)) return;
      bar = place;
      mode.refit();
    },
    destroy() {
      unbindKeys();
      edges.destroy();
      mode.clear();
    },
  };
}
