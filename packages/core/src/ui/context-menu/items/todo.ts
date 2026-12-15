// To-do lists: Edit list, Add task, Check all, Uncheck all, Remove done tasks, Check style and
// Convert to. Check style applies to every selected to-do list; the rest to the one list.

import type { CheckStyle, TodoElement } from '../../../model';
import type { Frozen } from '../../../store';
import type { MenuEntry } from '../model';
import { BANDS, type MenuSection } from '../registry';
import { SHORTCUTS } from '../shortcuts';
import { choices, shared, targetIds } from './common';
import { convertItem, single } from './text';

export const todoSections: readonly MenuSection[] = [
  {
    id: 'todo',
    target: 'selection',
    band: BANDS.selection.kind,
    items: (context) => {
      const { editor, t, event, elements } = context;
      const todos = elements.filter((el): el is Frozen<TodoElement> => el.type === 'todo');
      if (todos.length === 0 || todos.length !== elements.length) return null;
      const out: MenuEntry[] = [];
      const el = single(context) as Frozen<TodoElement> | null;
      if (el) {
        const done = el.items.filter((item) => item.done).length;
        out.push(
          {
            id: 'edit-list',
            icon: 'edit',
            label: t('menu.editList'),
            shortcut: SHORTCUTS.edit,
            disabled: el.locked,
            run: () => editor.editText(el.id),
          },
          {
            id: 'add-task',
            icon: 'add-task',
            label: t('menu.addTask'),
            disabled: el.locked,
            run: () => editor.addTodoItem(el.id, { edit: true }),
          },
          {
            id: 'check-all',
            icon: 'list-check',
            label: t('menu.checkAll'),
            disabled: el.locked || done === el.items.length,
            run: () => editor.checkAllTodoItems(el.id, true),
          },
          {
            id: 'uncheck-all',
            label: t('menu.uncheckAll'),
            icon: 'todo',
            disabled: el.locked || done === 0,
            run: () => editor.checkAllTodoItems(el.id, false),
          },
          {
            id: 'remove-done',
            icon: 'trash',
            label: t('menu.removeDone'),
            disabled: el.locked || done === 0,
            run: () => editor.removeDoneTodoItems(el.id),
          },
        );
      }
      out.push({
        id: 'check-style',
        label: t('menu.checkStyle'),
        submenu: choices<CheckStyle>(
          'check-style',
          [
            { value: 'bullet', label: t('menu.checkStyle.bullet') },
            { value: 'box', label: t('menu.checkStyle.box') },
          ],
          shared(todos.map((todo) => todo.checkStyle ?? 'bullet')),
          (checkStyle) => editor.setTodoStyle({ checkStyle }, targetIds(event)),
        ),
      });
      if (el) out.push(convertItem(context, el, 'todo'));
      return out;
    },
  },
];
