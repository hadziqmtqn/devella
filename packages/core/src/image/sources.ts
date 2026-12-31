// Where the renderer gets a picture's file from: a URL per asset id. The editor passes one that
// loads files from the asset store (cache.ts); an export passes data URLs (export.ts), since a
// picture drawn through `<img>` may not load anything outside it. Runs without a DOM.

/** URLs for asset files. */
export interface ImageSources {
  /**
   * The URL of asset `assetId`'s file; undefined while it is still loading; null when it is not
   * at hand (the store does not have it: another browser), which draws the placeholder.
   */
  href(assetId: string): string | null | undefined;
  /** Whether asset `assetId` is kept somewhere else than in a browser: a server, a vault. */
  elsewhere?(assetId: string): boolean;
}

/** Sources from a ready map of asset id → URL; ids it lacks are missing. */
export function mapSources(
  urls: ReadonlyMap<string, string>,
  elsewhere?: ImageSources['elsewhere'],
): ImageSources {
  return { href: (assetId) => urls.get(assetId) ?? null, elsewhere };
}
