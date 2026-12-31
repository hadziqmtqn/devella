// Text fields of the UI around the canvas, such as the document's name while it is changed: what is
// typed there is in the document only once the field is left.

/** Leaves the text field in `container` that is being typed in, if any; the canvas has the keys then. */
export function leaveField(container: HTMLElement, svg: SVGSVGElement): void {
  const root = container.getRootNode?.() as Document | ShadowRoot | undefined;
  const field = root?.activeElement as HTMLElement | null | undefined;
  if (!field?.matches?.('input, textarea') || !container.contains(field)) return;
  field.blur();
  if (!container.contains(root?.activeElement ?? null)) svg.focus?.({ preventScroll: true });
}
