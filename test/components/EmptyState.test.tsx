// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { BookOpen, TriangleAlert } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { EmptyState } from '@/components/ui/EmptyState';

describe('EmptyState', () => {
  it('is quiet when empty, and announces itself when a read failed', () => {
    const { rerender } = render(<EmptyState icon={BookOpen} title="No recipes yet" />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    rerender(<EmptyState icon={TriangleAlert} tone="error" title="Couldn't load recipes" />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load recipes");
  });
});
