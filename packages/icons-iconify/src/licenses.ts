// Which Iconify sets may be searched. Every set has its own licence; by default only sets whose
// licence allows commercial use without asking that adapted work keep the same licence are
// searched. Share-alike (CC BY-SA, GPL, MPL), non-commercial (CC BY-NC) and unknown licences are
// left out unless the host lists them.

/** The SPDX ids searched by default. */
export const DEFAULT_LICENSES: readonly string[] = [
  'MIT',
  'Apache-2.0',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'CC0-1.0',
  'Unlicense',
  'CC-BY-3.0',
  'CC-BY-4.0',
  'OFL-1.1',
];

/** What `/collections` says about a set. */
export interface IconifySetInfo {
  name: string;
  total?: number;
  version?: string | null;
  author?: { name: string; url?: string };
  license?: { title: string; spdx?: string; url?: string };
  category?: string;
  palette?: boolean;
  hidden?: boolean;
}

export interface SetRules {
  /** SPDX ids allowed. */
  licenses: readonly string[];
  /** Only these sets (prefixes), when given. */
  allow?: readonly string[];
  /** Never these sets. */
  block?: readonly string[];
}

/** Categories shown under the Logos tab; every other set is shown under Icons. */
const LOGO_CATEGORIES = new Set(['Logos', 'Programming']);

/** Whether set `prefix` may be searched under `rules`. */
export function setAllowed(prefix: string, info: IconifySetInfo, rules: SetRules): boolean {
  if (rules.block?.includes(prefix)) return false;
  if (rules.allow) {
    if (!rules.allow.includes(prefix)) return false;
  } else if (info.hidden || info.category === 'Archive / Unmaintained') {
    // Unlisted and unmaintained sets only when the host names them.
    return false;
  }
  const spdx = info.license?.spdx?.toLowerCase();
  return spdx !== undefined && rules.licenses.some((id) => id.toLowerCase() === spdx);
}

/** Whether set `info` is shown under the Logos tab. */
export function isLogoSet(info: IconifySetInfo): boolean {
  return LOGO_CATEGORIES.has(info.category ?? '');
}

/** Whether the licence asks that the author be credited (Creative Commons Attribution). */
export function needsCredit(info: IconifySetInfo): boolean {
  return /^CC-BY-/i.test(info.license?.spdx ?? '');
}
