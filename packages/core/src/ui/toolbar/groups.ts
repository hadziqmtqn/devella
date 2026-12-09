// Group buttons (Pen▾, Shape▾) show the tool of theirs used last. Whatever picks a tool (the
// toolbar, a key, `setTool`), the group holding it remembers it. Pure.

export class GroupMemory {
  readonly #groups: ReadonlyMap<string, readonly string[]>;
  readonly #last = new Map<string, string>();

  /** `groups`: group id → its tools, the first shown until another is used. */
  constructor(groups: Readonly<Record<string, readonly string[]>>) {
    this.#groups = new Map(Object.entries(groups));
  }

  /** The tool group `id` shows: the last one used, or its first. */
  shown(id: string): string | undefined {
    const tools = this.#groups.get(id);
    if (!tools) return undefined;
    const last = this.#last.get(id);
    return last !== undefined && tools.includes(last) ? last : tools[0];
  }

  /** `tool` was picked: each group holding it shows it from now on. Returns the groups changed. */
  use(tool: string): string[] {
    const changed: string[] = [];
    for (const [id, tools] of this.#groups) {
      if (!tools.includes(tool) || this.shown(id) === tool) continue;
      this.#last.set(id, tool);
      changed.push(id);
    }
    return changed;
  }

  /** The group holding `tool`, if any. */
  groupOf(tool: string): string | undefined {
    for (const [id, tools] of this.#groups) if (tools.includes(tool)) return id;
    return undefined;
  }
}

/** How a group button was clicked: with a pointer of `pointerType`, or from the keyboard. */
export type GroupPress = { keyboard: true } | { keyboard: false; pointerType: string };

/**
 * What a click on a group button does (the prototype's): a mouse or pen picks the tool it shows,
 * a touch tap opens or closes the menu (touch has no hover to open it), and Enter picks the tool
 * or, while it is on, opens the menu. A tool not built yet opens the menu.
 */
export function groupClick(
  press: GroupPress,
  tool: { ready: boolean; active: boolean },
): 'pick' | 'menu' {
  if (!press.keyboard) return press.pointerType === 'touch' || !tool.ready ? 'menu' : 'pick';
  return tool.active || !tool.ready ? 'menu' : 'pick';
}
