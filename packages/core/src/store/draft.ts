import type { Asset, Document, Element, Sheet } from '../model';
import { deepFreeze, type Frozen } from './freeze';

/** Document fields a change can replace as a whole. The viewport is not one: see `setViewport`. */
export type DocumentField = 'title' | 'layout' | 'canvas' | 'favColors';

/**
 * The document while a change is being made. Reads see the edits made so far in the same change.
 * Everything you get back is frozen; edits go through the methods, which copy only what they touch.
 */
export interface Draft {
  /** The whole document as it is now, edits included. */
  readonly document: Frozen<Document>;
  element(id: string): Frozen<Element> | undefined;
  sheet(id: string): Frozen<Sheet> | undefined;
  /** Adds a copy of `element`. Throws if the id is taken or a reference points at nothing. */
  addElement(element: Element): void;
  /** Edits a copy of the element in place. Returns false if there is no such element. */
  updateElement(id: string, edit: (element: Element) => void): boolean;
  /**
   * Puts a copy of `element` in place of the element with the same id, which may be of another
   * type (a block converted to another kind). Lines attached to it stay attached. Returns false if
   * there is no such element.
   */
  replaceElement(element: Element): boolean;
  /**
   * Removes elements, and with them every line attached to one of them (deleting a block deletes
   * its lines). Returns the ids actually removed, lines included.
   */
  removeElements(ids: Iterable<string>): string[];
  addSheet(sheet: Sheet): void;
  updateSheet(id: string, edit: (sheet: Sheet) => void): boolean;
  /** Removes sheets together with the elements on them. Returns the element ids removed. */
  removeSheets(ids: Iterable<string>): string[];
  /** Puts the sheet list in this order. Throws unless `ids` lists every sheet once. */
  setSheetOrder(ids: readonly string[]): void;
  setAsset(asset: Asset): void;
  removeAsset(id: string): boolean;
  set<K extends DocumentField>(key: K, value: Document[K]): void;
}

type Indexed<T extends { id: string }> = { list: Frozen<T>[]; index: Map<string, number> };

function indexed<T extends { id: string }>(list: readonly Frozen<T>[]): Indexed<T> {
  return { list: [...list], index: new Map(list.map((item, i) => [item.id as string, i])) };
}

function removeWhere<T extends { id: string }>(
  table: Indexed<T>,
  drop: (item: Frozen<T>) => boolean,
): string[] {
  const removed: string[] = [];
  table.list = table.list.filter((item) => {
    if (!drop(item)) return true;
    removed.push(item.id as string);
    return false;
  });
  table.index = new Map(table.list.map((item, i) => [item.id as string, i]));
  return removed;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Copy-on-write editing of one frozen document. `finish` returns the new document, or null. */
export class DocumentDraft implements Draft {
  readonly #base: Frozen<Document>;
  #elements: Indexed<Element> | null = null;
  #sheets: Indexed<Sheet> | null = null;
  #assets: Record<string, Frozen<Asset>> | null = null;
  #fields: Partial<Frozen<Pick<Document, DocumentField>>> = {};
  #changed = false;
  #view: Frozen<Document> | null = null;

  constructor(base: Frozen<Document>) {
    this.#base = base;
  }

  get document(): Frozen<Document> {
    if (!this.#changed) return this.#base;
    this.#view ??= deepFreeze({
      ...this.#base,
      ...this.#fields,
      // Copies: the draft keeps editing its own lists after this view is frozen.
      sheets: [...this.#sheetTable().list],
      elements: [...this.#elementTable().list],
      assets: this.#assets ? { ...this.#assets } : this.#base.assets,
    } as Document);
    return this.#view;
  }

  element(id: string): Frozen<Element> | undefined {
    const table = this.#elementTable();
    const i = table.index.get(id);
    return i === undefined ? undefined : table.list[i];
  }

  sheet(id: string): Frozen<Sheet> | undefined {
    const table = this.#sheetTable();
    const i = table.index.get(id);
    return i === undefined ? undefined : table.list[i];
  }

  addElement(element: Element): void {
    if (this.element(element.id)) throw new Error(`An element with id "${element.id}" exists`);
    const copy = structuredClone(element);
    this.#checkReferences(copy);
    const table = this.#elementTable();
    table.index.set(copy.id, table.list.length);
    table.list.push(deepFreeze(copy));
    this.#touch();
  }

  updateElement(id: string, edit: (element: Element) => void): boolean {
    const current = this.element(id);
    if (!current) return false;
    const copy = structuredClone(current) as Element;
    edit(copy);
    if (copy.id !== id || copy.type !== current.type) {
      throw new Error(`An update can't change an element's id or type ("${id}")`);
    }
    if (same(copy, current)) return true;
    this.#checkReferences(copy);
    const table = this.#elementTable();
    table.list[table.index.get(id) as number] = deepFreeze(copy);
    this.#touch();
    return true;
  }

  replaceElement(element: Element): boolean {
    const current = this.element(element.id);
    if (!current) return false;
    const copy = structuredClone(element);
    if (same(copy, current)) return true;
    this.#checkReferences(copy);
    const table = this.#elementTable();
    table.list[table.index.get(copy.id) as number] = deepFreeze(copy);
    this.#touch();
    return true;
  }

  removeElements(ids: Iterable<string>): string[] {
    const gone = new Set([...ids].filter((id) => this.element(id)));
    if (gone.size === 0) return [];
    const attached = (el: Frozen<Element>) =>
      el.type === 'shape' &&
      ((el.startBinding !== undefined && gone.has(el.startBinding.elementId)) ||
        (el.endBinding !== undefined && gone.has(el.endBinding.elementId)));
    const removed = removeWhere(this.#elementTable(), (el) => gone.has(el.id) || attached(el));
    this.#touch();
    return removed;
  }

  addSheet(sheet: Sheet): void {
    if (this.sheet(sheet.id)) throw new Error(`A sheet with id "${sheet.id}" exists`);
    const table = this.#sheetTable();
    table.index.set(sheet.id, table.list.length);
    table.list.push(deepFreeze(structuredClone(sheet)));
    this.#touch();
  }

  updateSheet(id: string, edit: (sheet: Sheet) => void): boolean {
    const current = this.sheet(id);
    if (!current) return false;
    const copy = structuredClone(current) as Sheet;
    edit(copy);
    if (copy.id !== id) throw new Error(`An update can't change a sheet's id ("${id}")`);
    if (same(copy, current)) return true;
    const table = this.#sheetTable();
    table.list[table.index.get(id) as number] = deepFreeze(copy);
    this.#touch();
    return true;
  }

  removeSheets(ids: Iterable<string>): string[] {
    const gone = new Set([...ids].filter((id) => this.sheet(id)));
    if (gone.size === 0) return [];
    const onThem = this.#elementTable()
      .list.filter((el) => el.parentId !== null && gone.has(el.parentId))
      .map((el) => el.id);
    const removed = this.removeElements(onThem);
    removeWhere(this.#sheetTable(), (s) => gone.has(s.id));
    this.#touch();
    return removed;
  }

  setSheetOrder(ids: readonly string[]): void {
    const table = this.#sheetTable();
    const unique = new Set(ids);
    if (
      unique.size !== ids.length ||
      ids.length !== table.list.length ||
      ids.some((id) => !table.index.has(id))
    ) {
      throw new Error('setSheetOrder needs every sheet id exactly once');
    }
    if (ids.every((id, i) => table.list[i]?.id === id)) return;
    table.list = ids.map((id) => table.list[table.index.get(id) as number] as Frozen<Sheet>);
    table.index = new Map(table.list.map((s, i) => [s.id as string, i]));
    this.#touch();
  }

  setAsset(asset: Asset): void {
    const assets = this.#assetTable();
    if (same(assets[asset.id], asset)) return;
    assets[asset.id] = deepFreeze(structuredClone(asset));
    this.#touch();
  }

  removeAsset(id: string): boolean {
    const assets = this.#assetTable();
    if (!Object.hasOwn(assets, id)) return false;
    delete assets[id];
    this.#touch();
    return true;
  }

  set<K extends DocumentField>(key: K, value: Document[K]): void {
    if (same(this.document[key], value)) return;
    this.#fields = { ...this.#fields, [key]: deepFreeze(structuredClone(value)) };
    this.#touch();
  }

  /** The new document, frozen, or null when nothing changed. */
  finish(): Frozen<Document> | null {
    return this.#changed ? this.document : null;
  }

  #touch(): void {
    this.#changed = true;
    this.#view = null;
  }

  #elementTable(): Indexed<Element> {
    this.#elements ??= indexed<Element>(this.#base.elements);
    return this.#elements;
  }

  #sheetTable(): Indexed<Sheet> {
    this.#sheets ??= indexed<Sheet>(this.#base.sheets);
    return this.#sheets;
  }

  #assetTable(): Record<string, Frozen<Asset>> {
    this.#assets ??= { ...this.#base.assets };
    return this.#assets;
  }

  // Keeps the document loadable: a parent sheet and attached blocks must exist.
  #checkReferences(el: Element): void {
    if (el.parentId !== null && !this.sheet(el.parentId)) {
      throw new Error(`Element "${el.id}" is on sheet "${el.parentId}", which doesn't exist`);
    }
    if (el.type !== 'shape') return;
    for (const end of [el.startBinding, el.endBinding]) {
      if (end && end.elementId !== el.id && !this.element(end.elementId)) {
        throw new Error(
          `Element "${el.id}" is attached to "${end.elementId}", which doesn't exist`,
        );
      }
    }
  }
}
