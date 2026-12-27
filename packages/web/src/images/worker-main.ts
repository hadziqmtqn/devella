// What runs inside the image worker. The function is turned into the worker's source text
// (worker.ts), so it must not use anything from outside its own body: no imports, no helpers.

/** A request to the worker. `ping` only asks whether it is there, and gets null back. */
export type WorkerRequest =
  | { id: number; op: 'hash'; file: Blob }
  | { id: number; op: 'process'; file: Blob; maxSide: number }
  | { id: number; op: 'ping' };

/**
 * The worker's answer to request `id`. `unable`: this browser lacks what the request needs here,
 * so nothing is known to be wrong with the file.
 */
export type WorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string; unable: boolean };

/**
 * The worker's body: hashes files (SHA-256, hex), and decodes, scales and re-encodes pictures as
 * WebP, which leaves EXIF behind. Where the browser cannot encode WebP (Safari gives PNG back), a
 * JPEG stays JPEG and anything else becomes PNG; re-encoding drops EXIF all the same.
 */
export function imageWorkerMain(): void {
  const scope = globalThis as unknown as {
    onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
    postMessage(message: WorkerResponse): void;
  };
  const unable = (lacking: string) =>
    Object.assign(new Error(`no ${lacking} in the image worker`), { unable: true });
  const hex = (buffer: ArrayBuffer) =>
    Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
  const hash = async (file: Blob) => {
    // Browsers give it to secure pages only: HTTPS or localhost.
    if (!crypto.subtle) throw unable('crypto.subtle');
    return hex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
  };
  const process = async (file: Blob, maxSide: number) => {
    if (typeof createImageBitmap === 'undefined') throw unable('createImageBitmap');
    if (typeof OffscreenCanvas === 'undefined') throw unable('OffscreenCanvas');
    const bitmap = await createImageBitmap(file);
    const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height, 1));
    const width = Math.max(1, Math.round(bitmap.width * k));
    const height = Math.max(1, Math.round(bitmap.height * k));
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw unable('2D context');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    let blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
    if (blob.type !== 'image/webp') {
      blob =
        file.type === 'image/jpeg'
          ? await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
          : await canvas.convertToBlob({ type: 'image/png' });
    }
    return { blob, mime: blob.type, width, height };
  };
  scope.onmessage = async (event) => {
    const request = event.data;
    const { id } = request;
    try {
      let result: unknown = null;
      if (request.op === 'hash') result = await hash(request.file);
      else if (request.op === 'process') result = await process(request.file, request.maxSide);
      scope.postMessage({ id, ok: true, result });
    } catch (error) {
      const why = error as { message?: string; unable?: boolean } | undefined;
      const text = String(why?.message ?? error);
      scope.postMessage({ id, ok: false, error: text, unable: why?.unable === true });
    }
  };
}
