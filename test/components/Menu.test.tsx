// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Menu, type MenuEntry } from '@/components/ui/Menu';

function setup(entries?: MenuEntry[]) {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  render(
    <Menu
      label="Recipe actions"
      trigger="Recipe actions"
      entries={
        entries ?? [
          { kind: 'item', label: 'Edit', onSelect: onEdit },
          { kind: 'separator' },
          { kind: 'item', label: 'Delete', onSelect: onDelete, danger: true },
        ]
      }
    />
  );
  return {
    onEdit,
    onDelete,
    user: userEvent.setup(),
    trigger: screen.getByRole('button', { name: 'Recipe actions' }),
  };
}

describe('Menu', () => {
  it('opens on the first item with Enter and on the last with ArrowUp', async () => {
    const { user, trigger } = setup();
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
  });

  it('moves with arrows, wrapping, skipping separators, and Home / End', async () => {
    const { user, trigger } = setup();
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
  });

  it('closes, refocuses the trigger, then runs the chosen item', async () => {
    const { user, trigger, onDelete, onEdit } = setup();
    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledOnce();
    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes on an outside click without acting', async () => {
    const { user, trigger, onEdit } = setup();
    await user.click(trigger);
    await user.click(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('closes on Tab', async () => {
    const { user, trigger } = setup();
    await user.click(trigger);
    await user.keyboard('{Tab}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('marks the checked radio', async () => {
    const { user, trigger } = setup([
      { kind: 'label', label: 'Theme' },
      { kind: 'radio', label: 'Light', checked: false, onSelect: () => {} },
      { kind: 'radio', label: 'Dark', checked: true, onSelect: () => {} },
    ]);
    await user.click(trigger);
    expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByRole('menuitemradio', { name: 'Light' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
  });
});
