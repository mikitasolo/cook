// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CookbookCard } from '@/components/cookbooks/CookbookCard';

describe('CookbookCard', () => {
  it('links to the cookbook and counts its recipes', () => {
    render(
      <CookbookCard
        cookbook={{ id: 'c1', name: 'Baking', recipeCount: 1, role: 'owner', ownerName: null }}
      />
    );
    const link = screen.getByRole('link', { name: 'Baking' });
    expect(link).toHaveAttribute('href', '/cookbooks/c1');
    expect(link.closest('div')).toHaveTextContent('Baking1 recipe');
  });

  it('says whose it is and what you can do in a shared one', () => {
    render(
      <CookbookCard
        cookbook={{ id: 'c2', name: 'Family', recipeCount: 12, role: 'viewer', ownerName: 'Olga' }}
      />
    );
    expect(screen.getByText('12 recipes · From Olga · Can view')).toBeInTheDocument();
  });
});
