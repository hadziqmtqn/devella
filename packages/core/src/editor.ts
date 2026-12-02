import { createTranslator, type TranslatorOptions } from './i18n';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Options for `createEditor`. */
export interface EditorOptions {
  /** BCP 47 language tag for UI text. Default `en`. */
  locale?: TranslatorOptions['locale'];
  /** Translations for `locale`; keys without one fall back to English. */
  messages?: TranslatorOptions['messages'];
}

/** A mounted editor. Remove it from the page with `destroy()`. */
export interface Editor {
  destroy(): void;
}

/**
 * Mounts an editor into `container`, filling it. Mounting is the one part of core that needs a
 * DOM; the model, commands and export do not.
 */
export function createEditor(container: HTMLElement, options: EditorOptions = {}): Editor {
  const t = createTranslator({ locale: options.locale, messages: options.messages });

  const svg = container.ownerDocument.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'devella-canvas');
  svg.setAttribute('role', 'application');
  svg.setAttribute('aria-label', t('canvas.label'));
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
