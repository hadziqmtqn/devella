// The page's localStorage, for the UI preferences kept in the browser (recent colours, the settings
// panel's pin). Null where there is none or the browser refuses it (a sandboxed frame, a worker).

/** The part of `Storage` UI preferences use. */
export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function browserStorage(root: HTMLElement): PreferenceStorage | null {
  try {
    return root.ownerDocument.defaultView?.localStorage ?? null;
  } catch {
    return null;
  }
}
