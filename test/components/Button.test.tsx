// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { Pencil } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';

describe('Button', () => {
  it('is a plain button unless told to submit', () => {
    render(
      <>
        <Button>Cancel</Button>
        <Button type="submit">Save</Button>
      </>
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveAttribute('type', 'button');
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'submit');
  });

  it('blocks clicks and says it is busy while pending', () => {
    render(<Button pending>Saving…</Button>);
    const button = screen.getByRole('button', { name: 'Saving…' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
  });
});

describe('IconButton', () => {
  it('is named by its label, not its icon', () => {
    render(<IconButton icon={Pencil} label="Edit recipe" />);
    expect(screen.getByRole('button', { name: 'Edit recipe' })).toBeInTheDocument();
  });
});
