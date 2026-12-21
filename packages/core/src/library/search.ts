// Searching icon packs (spec: search covers every installed pack, with aliases, so "vscode" also
// finds Visual Studio Code). Each pack is indexed once when it is registered: every listed icon
// with its other names (aliases that only rename it are found through it, not listed again), as
// lower-case words without accents. A query matches an icon when each of its words starts one of
// the icon's words, or the query run together is part of a name run together. Runs without a DOM.

import { type IconifyAlias, type IconifyJSON, listedNames } from './iconify';

const plain = (alias: IconifyAlias) =>
  !alias.rotate &&
  !alias.hFlip &&
  !alias.vFlip &&
  ['left', 'top', 'width', 'height'].every((k) => alias[k as keyof IconifyAlias] === undefined);

export interface IndexedIcon {
  /** The name shown and inserted. */
  name: string;
  /** Every name of this icon, run together ("visualstudiocode", "vscode"). */
  joined: string[];
  /** Every word of every name. */
  words: string[];
}

/** Lower case, accents dropped, separators as spaces. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** `pack`'s listed icons, each with the names it can be found by. */
export function indexPack(pack: IconifyJSON): IndexedIcon[] {
  // An alias with no box or transform of its own only renames an icon: it is one of that icon's
  // names. (One that renames another alias is followed to the icon.)
  const names = new Map<string, string[]>();
  const renamed = new Set<string>();
  for (const [name, alias] of Object.entries(pack.aliases ?? {})) {
    if (!plain(alias)) continue;
    let target = alias.parent;
    for (let i = 0; i < 32 && !pack.icons[target] && pack.aliases?.[target]; i += 1) {
      const next = pack.aliases[target];
      if (!next || !plain(next)) break;
      target = next.parent;
    }
    if (!Object.hasOwn(pack.icons, target)) continue;
    renamed.add(name);
    names.set(target, [...(names.get(target) ?? [target]), name]);
  }
  return listedNames(pack)
    .filter((name) => !renamed.has(name))
    .map((name) => {
      const all = names.get(name) ?? [name];
      const words = new Set<string>();
      const joined: string[] = [];
      for (const n of all) {
        const norm = normalize(n);
        joined.push(norm.replace(/ /g, ''));
        for (const w of norm.split(' ')) if (w) words.add(w);
      }
      return { name, joined, words: [...words] };
    });
}

/**
 * How well `icon` matches normalized `query`: 3 a name is the query, 2 a name starts with it,
 * 1 it matches otherwise, 0 not at all. An empty query matches everything with 1.
 */
export function matchScore(icon: IndexedIcon, query: string): number {
  if (!query) return 1;
  const run = query.replace(/ /g, '');
  if (icon.joined.includes(run)) return 3;
  if (icon.joined.some((j) => j.startsWith(run))) return 2;
  const parts = query.split(' ');
  if (parts.every((p) => icon.words.some((w) => w.startsWith(p)))) return 1;
  return icon.joined.some((j) => j.includes(run)) ? 1 : 0;
}
