// Turning blocks by a number of degrees, or to an angle, around their own centres (the settings
// panel's Rotation row). Only blocks that keep a rotation turn (`canRotate`): not lines, ink,
// highlights or tape. Locked blocks stay as they are. A draft function: one undo step.

import { canRotate, normalizeAngle } from '../model/geometry';
import type { Draft } from '../store';

/**
 * Turns the rotatable, unlocked elements among `ids` by `degrees` (clockwise), or with `to` sets
 * their angle to `degrees`. Returns whether any turned.
 */
export function rotateElements(
  draft: Draft,
  ids: Iterable<string>,
  degrees: number,
  to = false,
): boolean {
  if (!Number.isFinite(degrees)) return false;
  let changed = false;
  for (const id of new Set(ids)) {
    const el = draft.element(id);
    if (!el || el.locked || !canRotate(el)) continue;
    const angle = normalizeAngle(to ? degrees : (el.rotation || 0) + degrees);
    if (angle === (el.rotation || 0)) continue;
    draft.updateElement(id, (edit) => {
      edit.rotation = angle;
    });
    changed = true;
  }
  return changed;
}
