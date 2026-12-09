// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CookbookCard } from '@/components/cookbooks/CookbookCard';

describe('CookbookCard', () => {
  it('links to the cookbook, with no meta line for your own', () => {
    render(
      <CookbookCard cookbook={{ id: 'c1', name: 'Baking', role: 'owner', ownerName: null }} />
    );
    const link = screen.getByRole('link', { name: 'Baking' });
    expect(link).toHaveAttribute('href', '/cookbooks/c1');
  });

  it('says whose it is and what you can do in a shared one', () => {
    render(
      <CookbookCard cookbook={{ id: 'c2', name: 'Family', role: 'viewer', ownerName: 'Olga' }} />
    );
    expect(screen.getByRole('link')).toHaveTextContent('FamilyFrom Olga · Can view');
  });
});
