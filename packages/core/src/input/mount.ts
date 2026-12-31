// Puts the canvas's input together for the editor: the controller, and which of its keys belong to
// a focused button instead.

import type { DocumentStore } from '../store';
import type { Activity } from './activity';
import { InputController } from './controller';
import { ControlKeys } from './controls';

export interface InputParts {
  readonly container: HTMLElement;
  readonly svg: SVGSVGElement;
  readonly store: DocumentStore;
  readonly activity: Activity;
}

export interface MountedInput {
  readonly input: InputController;
  readonly controls: ControlKeys;
  destroy(): void;
}

export function mountInput({ container, svg, store, activity }: InputParts): MountedInput {
  const controls = new ControlKeys();
  const unwatch = controls.watch(container);
  const input = new InputController(svg, {
    getViewport: () => store.document.viewport,
    setViewport: (viewport) => store.setViewport(viewport, 'user'),
    pressed: (pressed) => activity.press(pressed),
    dragging: (dragging) => activity.set({ dragging }),
    pressesControl: (event) => controls.takes(event),
  });
  return {
    input,
    controls,
    destroy() {
      input.destroy();
      unwatch();
    },
  };
}
