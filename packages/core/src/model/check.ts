// A small runtime validator kit. Each Check<T> is tied to its TypeScript type, so the document
// types and their validation cannot drift apart without a type error.

export interface Issue {
  /** Where the problem is, for example `elements[3].style.fontSize`. */
  path: string;
  message: string;
}

export interface Check<T> {
  (value: unknown, path: string, issues: Issue[]): boolean;
  /** Type-level only: the type this check accepts. */
  readonly __type?: T;
  /** Set by `optional()`: a missing (undefined) property passes. */
  readonly optional?: boolean;
}

type Props<T> = { [K in keyof T]-?: Check<T[K]> };

function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  if (typeof value === 'string')
    return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}…` : value);
  if (typeof value === 'object') return 'an object';
  return String(value);
}

function fail(issues: Issue[], path: string, expected: string, value: unknown): false {
  issues.push({
    path: path || '(document)',
    message: `expected ${expected}, got ${describe(value)}`,
  });
  return false;
}

export const string: Check<string> = (value, path, issues) =>
  typeof value === 'string' || fail(issues, path, 'a string', value);

export const number: Check<number> = (value, path, issues) =>
  (typeof value === 'number' && Number.isFinite(value)) || fail(issues, path, 'a number', value);

/** A whole number, 0 or more: an index into an array. */
export const index: Check<number> = (value, path, issues) =>
  (typeof value === 'number' && Number.isInteger(value) && value >= 0) ||
  fail(issues, path, 'a whole number 0 or more', value);

export const boolean: Check<boolean> = (value, path, issues) =>
  typeof value === 'boolean' || fail(issues, path, 'true or false', value);

export function literal<const T extends readonly (string | number)[]>(
  ...values: T
): Check<T[number]> {
  const expected = values.map((v) => JSON.stringify(v)).join(', ');
  return (value, path, issues) =>
    values.includes(value as T[number]) || fail(issues, path, `one of ${expected}`, value);
}

export function nullable<T>(check: Check<T>): Check<T | null> {
  return (value, path, issues) => value === null || check(value, path, issues);
}

/** Marks an object property as optional: it may be missing, but if present it must pass. */
export function optional<T>(check: Check<T>): Check<T> {
  const wrapped = (value: unknown, path: string, issues: Issue[]) =>
    value === undefined || check(value, path, issues);
  return Object.assign(wrapped, { optional: true });
}

export function array<T>(item: Check<T>): Check<T[]> {
  return (value, path, issues) => {
    if (!Array.isArray(value)) return fail(issues, path, 'an array', value);
    let ok = true;
    value.forEach((entry, i) => {
      ok = item(entry, `${path}[${i}]`, issues) && ok;
    });
    return ok;
  };
}

export function tuple<T extends unknown[]>(...items: { [K in keyof T]: Check<T[K]> }): Check<T> {
  return (value, path, issues) => {
    if (!Array.isArray(value) || value.length !== items.length) {
      return fail(issues, path, `an array of ${items.length}`, value);
    }
    let ok = true;
    items.forEach((item, i) => {
      ok = (item as Check<unknown>)(value[i], `${path}[${i}]`, issues) && ok;
    });
    return ok;
  };
}

export function record<T>(entry: Check<T>): Check<Record<string, T>> {
  return (value, path, issues) => {
    if (!isObject(value)) return fail(issues, path, 'an object', value);
    let ok = true;
    for (const [key, item] of Object.entries(value)) {
      ok = entry(item, join(path, key), issues) && ok;
    }
    return ok;
  };
}

/** An object with these properties. Properties not listed are allowed and kept. */
export function object<T>(props: Props<T>): Check<T> {
  const entries = Object.entries(props) as [string, Check<unknown>][];
  return (value, path, issues) => {
    if (!isObject(value)) return fail(issues, path, 'an object', value);
    let ok = true;
    for (const [key, check] of entries) {
      const at = join(path, key);
      if (!(key in value) && !check.optional) {
        issues.push({ path: at, message: 'is missing' });
        ok = false;
        continue;
      }
      ok = check(value[key], at, issues) && ok;
    }
    return ok;
  };
}

/** One of several object types, told apart by the string in `key` (for example `type`). */
export function tagged<T extends Record<K, string>, K extends string>(
  key: K,
  variants: { [V in T[K]]: Check<Extract<T, Record<K, V>>> },
): Check<T> {
  const names = Object.keys(variants);
  return (value, path, issues) => {
    if (!isObject(value)) return fail(issues, path, 'an object', value);
    const tag = value[key];
    if (typeof tag !== 'string' || !Object.hasOwn(variants, tag)) {
      return fail(issues, join(path, key), `one of ${names.map((n) => `"${n}"`).join(', ')}`, tag);
    }
    return (variants as Record<string, Check<unknown>>)[tag]?.(value, path, issues) ?? false;
  };
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function join(path: string, key: string): string {
  return path ? `${path}.${key}` : key;
}
