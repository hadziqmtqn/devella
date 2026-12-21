import '@devella/web';
import type { DevellaCanvas } from '@devella/web';
import { SAMPLE_ICONS } from './sample-icons';

// A pack to try the Library with (Insert → Library).
document.querySelector<DevellaCanvas>('devella-canvas')?.editor?.registerIconPack(SAMPLE_ICONS);
