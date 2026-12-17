// A client module: React Server Components frameworks (Next.js) render it on the client side of
// the boundary, and on the server it renders only its empty <div>.
'use client';

export { SCHEMA_VERSION } from '@devella/core';
export { DevellaCanvas } from './canvas';
export type { DevellaCanvasProps } from './props';
