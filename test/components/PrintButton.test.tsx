// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { PrintButton } from '@/components/recipes/PrintButton';

it('opens the print dialog', async () => {
  const print = vi.fn();
  vi.stubGlobal('print', print);
  render(<PrintButton />);
  await userEvent.click(screen.getByRole('button', { name: 'Print' }));
  expect(print).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});
