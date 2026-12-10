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

  // regression: an "end" menu hangs left from its trigger, so a trigger near the
  // left edge (the cookbook's ⋯ next to Share) ran the panel off a phone screen.
  it('hangs from the other side when the panel would leave the screen', async () => {
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        const fromLeft = this.classList.contains('left-0');
        return { left: fromLeft ? 40 : -120, right: fromLeft ? 264 : 104 } as DOMRect;
      });
    const { user, trigger } = setup();
    await user.click(trigger);
    const panel = screen.getByRole('menu').parentElement!;
    expect(panel).toHaveClass('left-0');
    expect(panel).not.toHaveClass('right-0');

    // Closed and opened again, it starts from its own side once more.
    await user.click(trigger);
    rect.mockReturnValue({ left: 40, right: 264 } as DOMRect);
    await user.click(trigger);
    expect(screen.getByRole('menu').parentElement).toHaveClass('right-0');
    rect.mockRestore();
  });
});
