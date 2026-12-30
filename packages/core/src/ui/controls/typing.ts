// What is being typed in a field of the settings panel, the bubble or the tool strip (a size, a
// link). They are drawn again after every change, also in the middle of a number: the new field then
// goes on with what was typed. A field's `defaultValue` is what the document has, so a value that
// differs is not applied yet.

/** Fields to type in. */
export const TYPED = '.devella-px-field, .devella-bar-field';

/** Fields the user typed in since the focus came to them. */
const edited = new WeakSet<Element>();

/** Notes what the user types in the fields of `body`. */
export function watchTyping(body: HTMLElement): void {
  body.addEventListener('input', (event) => {
    if (event.target) edited.add(event.target as Element);
  });
  body.addEventListener('focusout', (event) => {
    if (event.target) edited.delete(event.target as Element);
  });
}

/** What was typed in a field: `text` when it is not applied yet. */
export interface Typing {
  text: string | null;
}

/**
 * What the user is typing in `field`, or null. The field is about to go, and must not apply half a
 * number on its way out: Chrome sends `change` for a field that is taken out of the page.
 */
export function takeTyping(field: HTMLInputElement): Typing | null {
  if (!edited.has(field)) return null;
  const text = field.value === field.defaultValue ? null : field.value;
  field.defaultValue = field.value;
  return { text };
}

/**
 * Goes on with `typing` in the new `field`, which has the focus: the caret is at the end. The
 * browser tells of a change only when the user typed in this very field, so leaving it has to.
 */
export function goOnTyping(field: HTMLInputElement, typing: Typing): void {
  const text = typing.text ?? field.value;
  field.value = '';
  field.value = text;
  edited.add(field);
  // The suggestions under a link follow what is typed.
  field.dispatchEvent(new Event('input'));
  field.addEventListener('blur', () => applyTyped(field));
}

function applyTyped(field: HTMLInputElement): void {
  if (field.value !== field.defaultValue) field.dispatchEvent(new Event('change'));
}

/**
 * Applies what was typed in the field of `box` that has the focus, before the field goes away: only
 * Chrome does so by itself.
 */
export function applyTypedIn(box: HTMLElement): void {
  const root = box.getRootNode?.() as Document | ShadowRoot | undefined;
  const focused = root?.activeElement;
  if (focused && box.contains(focused) && focused.matches(TYPED)) {
    applyTyped(focused as HTMLInputElement);
  }
}

/**
 * Applies what was typed in a field of `box` when `click` is on a button. Most buttons leave the
 * focus in the field, so the browser would not, and the click may well be about to show other
 * blocks. For the capturing phase: the button then acts on blocks that have the new size. (A click
 * can also be the end of a drag that selects text in the field; that one is on no button.)
 */
export function applyBefore(click: Event, box: HTMLElement): void {
  const target = click.composedPath?.()[0] as Element | undefined;
  if (target?.closest?.('button')) applyTypedIn(box);
}
