// <DevellaCanvas>: the Devella editor in React, as a thin wrapper around <devella-canvas>
// (@devella/web). It renders an empty <div> (on the server too) and, in the browser, puts the
// custom element in it. Props are passed to the element as they change, without remounting; a
// ref gives the editor API.
import type { Editor } from '@devella/core';
import type { DevellaCanvas as CanvasElement } from '@devella/web';
import {
  createElement,
  type ForwardRefExoticComponent,
  forwardRef,
  type RefAttributes,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { useClientLayoutEffect } from './client';
import { insetsKey, listen, makeCanvas, setUi, uiKey } from './element';
import type { DevellaCanvasProps } from './props';

export const DevellaCanvas: ForwardRefExoticComponent<
  DevellaCanvasProps & RefAttributes<Editor | null>
> = forwardRef<Editor | null, DevellaCanvasProps>(function DevellaCanvas(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<CanvasElement | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  // The props of the last render, for event handlers set up once.
  const latest = useRef(props);
  // The document the editor shows: given as the prop, or sent by onChange or autosave.
  const shown = useRef<unknown>(undefined);
  const ui = uiKey(props);
  const builtUi = useRef(ui);

  useClientLayoutEffect(() => {
    latest.current = props;
  });

  // The editor's state changed: tell the host it is ready.
  const ready = (el: CanvasElement) => {
    const next = el.editor;
    setEditor(next);
    if (next) latest.current.onReady?.(next);
  };

  // Mounts the element, its options set first, and takes it away on unmount.
  useClientLayoutEffect(() => {
    const div = host.current;
    if (!div) return;
    const el = makeCanvas(div.ownerDocument, latest.current);
    shown.current = latest.current.document;
    builtUi.current = uiKey(latest.current);
    const off = listen(
      el,
      () => latest.current,
      (document) => {
        shown.current = document;
      },
    );
    canvas.current = el;
    div.append(el);
    ready(el);
    return () => {
      // Off first: the element sends an edit still waiting as it goes, and by now the host may show
      // another note, which that edit would replace (#296).
      off();
      el.remove();
      canvas.current = null;
      setEditor(null);
    };
  }, []);

  // Before the two effects below that draw anew, a rebuilt editor or another document: pictures are
  // looked for as soon as they are drawn, in the store given in the same render.
  useClientLayoutEffect(() => {
    if (canvas.current) canvas.current.assets = props.assets;
  }, [props.assets]);

  // `toolbar` and `ui` are read when the element joins the page: put it back to apply them.
  useClientLayoutEffect(() => {
    const el = canvas.current;
    const div = host.current;
    if (!el || !div || builtUi.current === ui) return;
    builtUi.current = ui;
    setUi(el, latest.current);
    el.remove();
    div.append(el);
    ready(el);
  }, [ui]);

  // A host's bar changed size: the element moves its UI in without a rebuild.
  useClientLayoutEffect(() => {
    if (canvas.current) canvas.current.ui = latest.current.ui;
  }, [insetsKey(props)]);

  useClientLayoutEffect(() => {
    const el = canvas.current;
    const { document } = props;
    if (!el || document === undefined || document === shown.current) return;
    shown.current = document;
    el.document = document;
  }, [props.document]);

  useClientLayoutEffect(() => {
    if (canvas.current) canvas.current.theme = props.theme ?? null;
  }, [props.theme]);

  useClientLayoutEffect(() => {
    if (canvas.current) canvas.current.autosave = props.autosave ?? null;
  }, [props.autosave]);

  useClientLayoutEffect(() => {
    const el = canvas.current;
    if (el && props.fonts && el.fonts !== props.fonts) el.fonts = props.fonts;
  }, [props.fonts]);

  useClientLayoutEffect(() => {
    if (canvas.current) canvas.current.svgSanitizer = props.svgSanitizer;
  }, [props.svgSanitizer]);

  useClientLayoutEffect(() => {
    if (canvas.current) canvas.current.fileSaver = props.fileSaver;
  }, [props.fileSaver]);

  // Events the element does not send: from the editor, which a `toolbar` or `ui` change replaces.
  useEffect(() => {
    if (!editor) return;
    const offs = [
      editor.on('selectionchange', (event) => latest.current.onSelectionChange?.(event)),
      editor.on('toolchange', (event) => latest.current.onToolChange?.(event)),
      editor.on('viewport', (viewport) => latest.current.onViewportChange?.(viewport)),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [editor]);

  useImperativeHandle<Editor | null, Editor | null>(ref, () => editor, [editor]);

  return createElement('div', {
    ref: host,
    className: props.className,
    style: props.style,
    id: props.id,
  });
});
