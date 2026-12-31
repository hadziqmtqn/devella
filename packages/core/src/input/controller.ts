// Pointer, wheel and key input on the editor's <svg>. Pan and zoom are built in; everything else
// (select, draw, type) comes as a Tool that turns a press into a Gesture.

import { canvasRect } from '../render/canvas';
import { hasModifier, isEditable, targetOf } from './controls';
import { panGesture } from './pan';
import { TouchPinch } from './touch-pinch';
import { type Point, screenToWorld, type Viewport, wheelViewport, zoomAt } from './viewport';

/** A pointer event, in screen px (from the canvas's top-left corner) and in world units. */
export interface PointerInfo {
  screen: Point;
  world: Point;
  /** Shift, Alt, and Ctrl or Cmd. */
  shift: boolean;
  alt: boolean;
  mod: boolean;
  event: PointerEvent;
}

/**
 * What one press does until the pointer is released. The input layer holds the pointer for it
 * (pointer capture), so `move` and `end` keep coming when the pointer leaves the canvas.
 */
export interface Gesture {
  /** Cursor while the gesture runs. */
  cursor?: string;
  move(pointer: PointerInfo): void;
  end(pointer: PointerInfo): void;
  /** Esc, a lost pointer or the editor going away: drop what the gesture was doing. */
  cancel(): void;
  /** True for a pan (pan.ts): it moves the view, not the document, so it is not a drag. */
  readonly pan?: boolean;
}

/** A canvas tool (select, lasso, pen, …). Only the active tool sees presses. */
export interface Tool {
  readonly id: string;
  /** Cursor over the canvas while the tool is active. */
  cursor?: string;
  /** A press on the canvas. Return a gesture to follow the drag, or null to ignore the press. */
  down(pointer: PointerInfo): Gesture | null;
  /** The pointer moving over the canvas with no button held. */
  hover?(pointer: PointerInfo): void;
  /**
   * A double-click, after the two presses went to `down`. `pointer.event` is the `dblclick`
   * mouse event.
   */
  doubleClick?(pointer: PointerInfo): void;
  activate?(): void;
  deactivate?(): void;
  /**
   * The wheel over the canvas. Return true when the tool took it: the canvas then neither pans
   * nor zooms.
   */
  wheel?(event: WheelEvent): boolean;
  /** False: Space + drag, the middle button and pinch do not pan or zoom while it is active. */
  readonly pans?: boolean;
}

/** What the input layer needs from the editor. */
export interface InputHost {
  getViewport(): Viewport;
  /** Pan and zoom only change the viewport, which is saved but is not an undo step. */
  setViewport(viewport: Viewport): void;
  /** A press with a tool began or ended, moved or not. Pans don't count. */
  pressed?(pressed: boolean): void;
  /** A press with a tool started (on its first move) or stopped being dragged. Pans don't count. */
  dragging?(dragging: boolean): void;
  /** Whether Space presses a focused button (controls.ts): it is not the pan key then. */
  pressesControl?(event: KeyboardEvent): boolean;
}

/**
 * Routes input on `svg`. A press goes to the first that takes it:
 * 1. Space + drag or the middle button: pan;
 * 2. the active tool.
 * The wheel pans, Ctrl or Cmd + wheel and pinch zoom. Two fingers on a touch screen zoom and pan
 * whatever the tool, and cancel what the first finger started.
 */
export class InputController {
  readonly #svg: SVGSVGElement;
  readonly #host: InputHost;
  readonly #win: Window | null;
  readonly #tools = new Map<string, Tool>();
  #tool: Tool | null = null;
  // Takes the presses instead of the picked tool, which stays picked (reading mode).
  #override: Tool | null = null;
  #gesture: { pointerId: number; gesture: Gesture; drag: 'no' | 'ready' | 'moving' } | null = null;
  #space = false;
  #hovered = false;
  // Safari reports a trackpad pinch as gesture events; ctrl + wheel is ignored meanwhile.
  #pinch: { zoom: number } | null = null;
  readonly #touch = new TouchPinch();
  // Where the canvas is on the page. Reading it forces a layout, which in WebKit lays out every
  // SVG node after a pan, so a burst of events reuses it.
  #rect: { left: number; top: number } | null = null;
  #rectTime = 0;
  readonly #off: (() => void)[] = [];

  constructor(svg: SVGSVGElement, host: InputHost) {
    this.#svg = svg;
    this.#host = host;
    this.#win = svg.ownerDocument.defaultView;
    svg.style.touchAction = 'none';

    this.#listen(svg, 'pointerdown', this.#down);
    this.#listen(svg, 'pointermove', this.#move);
    this.#listen(svg, 'pointerup', this.#up);
    this.#listen(svg, 'pointercancel', (event: PointerEvent) => {
      this.#touch.up(event.pointerId);
      this.#lost(event);
    });
    this.#listen(svg, 'lostpointercapture', this.#lost);
    this.#listen(svg, 'pointerenter', () => {
      this.#hovered = true;
      this.#rect = null;
    });
    this.#listen(svg, 'pointerleave', () => {
      this.#hovered = false;
    });
    this.#listen(svg, 'dblclick', this.#double);
    this.#listen(svg, 'wheel', this.#wheel, { passive: false });
    this.#listen(svg, 'gesturestart', this.#pinchStart);
    this.#listen(svg, 'gesturechange', this.#pinchChange);
    this.#listen(svg, 'gestureend', this.#pinchEnd);
    if (this.#win) {
      this.#listen(this.#win, 'keydown', this.#keyDown);
      this.#listen(this.#win, 'keyup', this.#keyUp);
      this.#listen(this.#win, 'blur', this.#blur);
      this.#off.push(this.#touch.watch(this.#win));
      this.#listen(this.#win, 'resize', this.moved);
      this.#listen(this.#win, 'scroll', this.moved, { capture: true, passive: true });
    }
  }

  /** Adds a tool; `setTool(id)` makes it the active one. */
  register(tool: Tool): void {
    this.#tools.set(tool.id, tool);
  }

  /** Switches tools. Cancels a gesture in progress. */
  setTool(id: string | null): void {
    const next = id === null ? null : this.#tools.get(id);
    if (next === undefined) throw new Error(`Unknown tool: ${id}`);
    if (next === this.#tool) return;
    this.cancel();
    this.#tool?.deactivate?.();
    this.#tool = next;
    next?.activate?.();
    this.#cursor();
  }

  get tool(): string | null {
    return this.#tool?.id ?? null;
  }

  /**
   * Lets `tool` take the canvas's input instead of the picked tool, which stays picked and comes
   * back with `null`. Cancels a gesture in progress.
   */
  setOverride(tool: Tool | null): void {
    if (tool === this.#override) return;
    this.cancel();
    this.#override = tool;
    this.#cursor();
  }

  // The tool presses, hovers and the wheel go to now.
  get #active(): Tool | null {
    return this.#override ?? this.#tool;
  }

  // Whether Space, the middle button and pinch may pan and zoom now.
  get #pans(): boolean {
    return this.#active?.pans !== false;
  }

  /** Whether Space is held, which turns a drag into a pan whatever the tool. */
  get spaceHeld(): boolean {
    return this.#space;
  }

  /** Whether a press is being followed (a drag, a pan): keys that edit should wait. */
  get gesturing(): boolean {
    return this.#gesture !== null;
  }

  /** The canvas may have moved or changed size on the page (the editor calls this on resize). */
  moved(): void {
    this.#rect = null;
  }

  /** Cancels the gesture in progress, if any. */
  cancel(): void {
    const current = this.#gesture;
    if (!current) return;
    this.#gesture = null;
    this.#pressEnded(current);
    if (this.#svg.hasPointerCapture?.(current.pointerId)) {
      this.#svg.releasePointerCapture(current.pointerId);
    }
    current.gesture.cancel();
    this.#cursor();
  }

  destroy(): void {
    this.cancel();
    this.#tool?.deactivate?.();
    this.#tool = null;
    this.#override = null;
    for (const off of this.#off.splice(0)) off();
  }

  #listen<E extends Event>(
    target: EventTarget,
    type: string,
    handler: (event: E) => void,
    options?: AddEventListenerOptions,
  ): void {
    const listener = (event: Event) => handler.call(this, event as E);
    target.addEventListener(type, listener, options);
    this.#off.push(() => target.removeEventListener(type, listener, options));
  }

  #point(event: MouseEvent): Point {
    // Measured again after a quiet moment, in case the page moved the canvas without a resize.
    const time = event.timeStamp;
    if (!this.#rect || !(time - this.#rectTime < 250)) {
      const { left, top } = canvasRect(this.#svg);
      this.#rect = { left, top };
    }
    this.#rectTime = time;
    return { x: event.clientX - this.#rect.left, y: event.clientY - this.#rect.top };
  }

  #info(event: PointerEvent): PointerInfo {
    const screen = this.#point(event);
    return {
      screen,
      world: screenToWorld(this.#host.getViewport(), screen),
      shift: event.shiftKey,
      alt: event.altKey,
      mod: event.ctrlKey || event.metaKey,
      event,
    };
  }

  #down(event: PointerEvent): void {
    if (event.pointerType === 'touch' && this.#fingerDown(event)) return;
    if (this.#gesture) return; // one gesture at a time; a second finger waits
    const pan = this.#pans && (event.button === 1 || (event.button === 0 && this.#space));
    if (!pan && event.button !== 0) return;
    // The canvas takes focus, so keys (Delete, arrows…) go to this editor and not another one.
    this.#svg.focus?.({ preventScroll: true });
    const info = this.#info(event);
    const gesture = pan ? this.pan(info) : this.#active?.down(info);
    if (!gesture) return;
    event.preventDefault(); // no text selection, no middle-click autoscroll
    this.#gesture = { pointerId: event.pointerId, gesture, drag: gesture.pan ? 'no' : 'ready' };
    if (!gesture.pan) this.#host.pressed?.(true);
    this.#svg.setPointerCapture?.(event.pointerId);
    this.#cursor();
  }

  #move(event: PointerEvent): void {
    const current = this.#gesture;
    if (event.pointerType === 'touch') {
      const pinch = this.#touch.move(event.pointerId, this.#point(event));
      if (pinch) {
        this.#host.setViewport(pinch);
        return;
      }
      if (event.pointerId !== current?.pointerId && this.#touch.ignores(event.pointerId)) return;
    }
    if (current) {
      if (event.pointerId !== current.pointerId) return;
      if (current.drag === 'ready') {
        current.drag = 'moving';
        this.#host.dragging?.(true);
      }
      current.gesture.move(this.#info(event));
    } else if (!this.#space && this.#active?.hover) {
      this.#active.hover(this.#info(event));
      this.#cursor(); // the tool may want another cursor over what is under the pointer
    }
  }

  #up(event: PointerEvent): void {
    if (event.pointerType === 'touch') this.#touch.up(event.pointerId);
    const current = this.#gesture;
    if (!current || event.pointerId !== current.pointerId) return;
    this.#gesture = null;
    try {
      current.gesture.end(this.#info(event));
    } finally {
      this.#pressEnded(current);
    }
    this.#cursor();
  }

  // A finger went down: true when it was taken here (it starts a pinch, or a pinch or another
  // finger already holds the canvas) and the tool must not see it.
  #fingerDown(event: PointerEvent): boolean {
    const at = this.#point(event);
    const viewport = this.#host.getViewport();
    const down = this.#touch.down(event.pointerId, at, viewport, this.#pans, event.isPrimary);
    if (down === 'press') return false;
    if (down === 'pinch') {
      // The first finger's selection box, stroke or drag is dropped, not committed.
      this.cancel();
      this.#svg.focus?.({ preventScroll: true });
      // The canvas holds both fingers, as it holds any press, so their moves keep coming here.
      for (const id of this.#touch.pinchIds) this.#svg.setPointerCapture?.(id);
    }
    event.preventDefault();
    return true;
  }

  #pressEnded(gesture: { drag: 'no' | 'ready' | 'moving' }): void {
    // First: a listener of the host's hears of the drag, and may throw.
    if (gesture.drag !== 'no') this.#host.pressed?.(false);
    if (gesture.drag === 'moving') this.#host.dragging?.(false);
  }

  #double(event: MouseEvent): void {
    if (this.#gesture || this.#space || event.button !== 0) return;
    // A MouseEvent, not a PointerEvent: tools read only its position and keys.
    this.#active?.doubleClick?.(this.#info(event as PointerEvent));
  }

  #lost(event: PointerEvent): void {
    if (this.#gesture?.pointerId === event.pointerId) this.cancel();
  }

  /** A drag from `start` that pans the canvas: Space + drag, the middle button, the hand tool. */
  pan(start: PointerInfo): Gesture {
    return panGesture(this.#host, start.screen);
  }

  #wheel(event: WheelEvent): void {
    event.preventDefault(); // the canvas owns the wheel: no page scroll, no browser zoom
    if (this.#active?.wheel?.(event)) return;
    if (this.#pinch && (event.ctrlKey || event.metaKey)) return;
    const next = wheelViewport(this.#host.getViewport(), event, this.#point(event));
    this.#host.setViewport(next);
  }

  #pinchStart(event: Event): void {
    event.preventDefault();
    if (!this.#pans) return;
    this.#pinch = { zoom: this.#host.getViewport().zoom };
  }

  #pinchChange(event: Event): void {
    event.preventDefault();
    // On iOS a touch pinch sends these and pointer events; the pointer events lead.
    if (!this.#pinch || this.#touch.pinching) return;
    const { scale } = event as Event & { scale: number };
    const at = this.#point(event as MouseEvent);
    this.#host.setViewport(zoomAt(this.#host.getViewport(), at, this.#pinch.zoom * scale));
  }

  #pinchEnd(event: Event): void {
    event.preventDefault();
    this.#pinch = null;
  }

  #keyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.#gesture) {
      this.cancel();
      return;
    }
    if (event.key !== ' ' || hasModifier(event)) return;
    if (isEditable(targetOf(event)) || this.#host.pressesControl?.(event)) return;
    // Space scrolls the page; over the canvas it means "pan" instead.
    if (this.#hovered || this.#gesture) event.preventDefault();
    if (this.#space || !this.#pans) return;
    this.#space = true;
    this.#cursor();
  }

  #keyUp(event: KeyboardEvent): void {
    if (event.key !== ' ' || !this.#space) return;
    this.#space = false;
    this.#cursor();
  }

  #blur(): void {
    this.#space = false;
    this.#pinch = null;
    this.#touch.reset();
    this.cancel();
  }

  #cursor(): void {
    const cursor =
      this.#gesture?.gesture.cursor ?? (this.#space ? 'grab' : (this.#active?.cursor ?? ''));
    if (this.#svg.style.cursor !== cursor) this.#svg.style.cursor = cursor;
  }
}
