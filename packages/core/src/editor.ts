const SVG_NS = 'http://www.w3.org/2000/svg';

/** A mounted editor. Remove it from the page with `destroy()`. */
export interface Editor {
  destroy(): void;
}

/**
 * Mounts an editor into `container`, filling it. Mounting is the one part of core that needs a
 * DOM; the model, commands and export do not.
 */
export function createEditor(container: HTMLElement): Editor {
  const svg = container.ownerDocument.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'devella-canvas');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  svg.style.display = 'block';
  container.append(svg);

  return {
    destroy() {
      svg.remove();
    },
  };
}
