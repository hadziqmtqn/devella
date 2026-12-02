import en from '../locales/en.json' with { type: 'json' };

/** A message with one form per plural category; `other` is required. Picked by the `count` param. */
export type PluralMessage = { [category in Intl.LDMLPluralRule]?: string } & { other: string };
export type Message = string | PluralMessage;
/** Messages for one locale, keyed by message key (for example `canvas.label`). */
export type Messages = Record<string, Message>;
export type MessageParams = Record<string, string | number>;
/** Returns the message for `key` with `{placeholder}` params filled in. */
export type Translate = (key: string, params?: MessageParams) => string;

export interface TranslatorOptions {
  /** BCP 47 language tag. Default `en`; an invalid tag falls back to `en`. */
  locale?: string;
  /** Messages for `locale` that replace or add to the bundled ones. */
  messages?: Messages;
}

/** The bundled English catalog. Every key used in code must exist here. */
export const englishMessages: Readonly<Messages> = en;

const PLACEHOLDER = /\{(\w+)\}/g;

export function createTranslator(options: TranslatorOptions = {}): Translate {
  const locale = resolveLocale(options.locale);
  const messages = options.messages ?? {};
  const plurals = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);

  return (key, params = {}) => {
    const message = messages[key] ?? englishMessages[key];
    if (message === undefined) return key;

    let text: string;
    if (typeof message === 'string') {
      text = message;
    } else {
      const count = Number(params.count ?? 0);
      text = message[plurals.select(count)] ?? message.other;
    }

    return text.replace(PLACEHOLDER, (match, name: string) => {
      const value = params[name];
      if (value === undefined) return match;
      return typeof value === 'number' ? numbers.format(value) : value;
    });
  };
}

function resolveLocale(locale: string | undefined): string {
  try {
    return Intl.getCanonicalLocales(locale ?? 'en')[0] ?? 'en';
  } catch {
    return 'en';
  }
}
