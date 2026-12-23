// The user's own icon packs (#260): made from SVG files or ZIPs (convert.ts), kept in the host's
// pack store (store.ts) and registered again when an editor mounts, or when the store says one
// changed (#275). Only these packs can be renamed and removed from the editor; packs the host
// registered stay the host's.

import type { SvgSanitizer } from '../image/svg';
import {
  MAX_PACK_ICONS,
  type NamedBlob,
  packFromSvgFiles,
  packPrefixFor,
  type SvgPackResult,
} from './convert';
import { type IconifyJSON, IconPackError } from './iconify';
import type { IconLibrary, IconPackInfo } from './registry';
import type { IconPackStore } from './store';

/** The longest pack name kept. */
const MAX_NAME = 60;

/** What `makeIconPack` did. */
export interface MakeIconPackResult {
  /** The new pack, or null when no file became an icon. */
  pack: IconPackInfo | null;
  /** Files left out, and why. */
  problems: SvgPackResult['problems'];
  /** Whether the pack was kept in the pack store; false: it lasts for this session only. */
  saved: boolean;
}

export interface OwnPackCommands {
  /**
   * Makes an icon pack named `name` from SVG files and ZIPs of SVG files (a folder's files, as the
   * browser gives them), shown under the Icons tab and kept in the `iconPacks` store. Each SVG is
   * sanitized first; one-colour icons follow the ink. At most 2,000 icons of 256 KiB each.
   * Rejects with an `IconPackError` without an SVG sanitizer.
   */
  makeIconPack(
    files: readonly NamedBlob[],
    options?: { name?: string },
  ): Promise<MakeIconPackResult>;
  /** Renames one of the user's own packs. False when `prefix` is not one. */
  renameIconPack(prefix: string, name: string): Promise<boolean>;
  /**
   * Removes one of the user's own packs and deletes it from the store. Icons already placed stay.
   * False when `prefix` is not one.
   */
  removeIconPack(prefix: string): Promise<boolean>;
}

export interface OwnPackHost {
  readonly library: IconLibrary;
  readonly sanitize: SvgSanitizer | undefined;
  readonly store: IconPackStore | null;
}

const cleanName = (name: string | undefined, fallback: string) =>
  (name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) || fallback;

export interface OwnPacks {
  readonly commands: OwnPackCommands;
  /** Registers the packs kept in the store. Packs it cannot read are left there, unregistered. */
  load(): Promise<void>;
  /** Stops following the store. */
  destroy(): void;
}

export function createOwnPacks(host: OwnPackHost, defaultName: () => string): OwnPacks {
  const { library, store } = host;
  const isOwn = (prefix: string) => library.pack(prefix)?.own === true;
  // The packs registered here that the store holds: only these go when the store has lost one, so a
  // pack that could not be saved stays for the session.
  const kept = new Set<string>();
  // Kept before the Library shows the change, so a reload right after finds it.
  const save = async (pack: IconifyJSON | null) => {
    if (!store || !pack) return false;
    try {
      await store.put(pack);
      kept.add(pack.prefix);
      return true;
    } catch {
      return false;
    }
  };

  const commands: OwnPackCommands = {
    async makeIconPack(files, options) {
      const sanitize = host.sanitize;
      if (!sanitize) throw new IconPackError('Icon packs from SVG files need an svgSanitizer');
      const name = cleanName(options?.name, defaultName());
      let stored: string[] = [];
      try {
        stored = (await store?.list()) ?? [];
      } catch {
        stored = [];
      }
      const prefix = packPrefixFor(name, [...library.packs().map((p) => p.prefix), ...stored]);
      const { pack, problems } = await packFromSvgFiles(files, { prefix, name, sanitize });
      if (!pack) return { pack: null, problems, saved: false };
      const saved = await save(pack);
      return { pack: library.register(pack, 'icons', true), problems, saved };
    },
    async renameIconPack(prefix, name) {
      if (!isOwn(prefix)) return false;
      const next = cleanName(name, library.pack(prefix)?.name ?? prefix);
      const pack = library.data(prefix);
      if (pack) await save({ ...pack, info: { ...pack.info, name: next } });
      library.rename(prefix, next);
      return true;
    },
    async removeIconPack(prefix) {
      if (!isOwn(prefix)) return false;
      try {
        await store?.delete(prefix);
      } catch {
        // Registered again on the next mount; removing it then deletes it.
      }
      kept.delete(prefix);
      library.unregister(prefix);
      return true;
    },
  };

  let destroyed = false;
  // Registers pack `prefix` as the store has it now, or drops it when it is gone from there.
  const read = async (prefix: string) => {
    try {
      const value = await store?.get(prefix);
      if (destroyed) return;
      // A pack the host registered under the same prefix wins, also one that came while reading.
      if (library.pack(prefix) && !isOwn(prefix)) return;
      if (value === undefined) {
        if (kept.delete(prefix)) library.unregister(prefix);
        return;
      }
      const pack = value as { prefix?: unknown; icons?: Record<string, unknown> };
      // Kept under another name than its own, it could take the place of a pack of the host's.
      if (pack.prefix !== prefix) return;
      if (Object.keys(pack.icons ?? {}).length > MAX_PACK_ICONS) return;
      library.register(value, 'icons', true);
      kept.add(prefix);
    } catch {
      // Unreadable: left in the store, not shown.
    }
  };
  // One read at a time, so an older copy never lands after a newer one.
  let reading: Promise<void> = Promise.resolve();
  const stop = store?.onChange?.((prefix) => {
    reading = reading.then(() => read(prefix));
  });

  return {
    commands,
    load() {
      reading = reading.then(async () => {
        let prefixes: string[] = [];
        try {
          prefixes = (await store?.list()) ?? [];
        } catch {
          // No list, no packs: making one still works.
        }
        for (const prefix of prefixes) await read(prefix);
      });
      return reading;
    },
    destroy() {
      destroyed = true;
      stop?.();
    },
  };
}
