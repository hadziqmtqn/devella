import '@devella/web';
import { registerIconify } from '@devella/icons-iconify';
import type { DevellaCanvas } from '@devella/web';
import { SAMPLE_ICONS } from './sample-icons';

// A pack to try the Library with (Insert → Library), and Iconify online, which stays off until it
// is turned on in the Library.
const editor = document.querySelector<DevellaCanvas>('devella-canvas')?.editor;
editor?.registerIconPack(SAMPLE_ICONS);
if (editor) registerIconify(editor);
