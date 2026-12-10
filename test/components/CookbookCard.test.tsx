// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CookbookCard } from '@/components/cookbooks/CookbookCard';
import { LocaleProvider } from '@/lib/i18n/client';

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

  it('reads in Russian under a Russian locale, with the right plural form', () => {
    render(
      <LocaleProvider locale="ru">
        <CookbookCard
          cookbook={{
            id: 'c1',
            name: 'Выпечка',
            recipeCount: 3,
            role: 'viewer',
            ownerName: 'Олег',
          }}
        />
      </LocaleProvider>
    );
    expect(screen.getByText('3 рецепта · От Олег · Может смотреть')).toBeInTheDocument();
  });

  it('shows no dot by default', () => {
    render(
      <CookbookCard
        cookbook={{ id: 'c2', name: 'Family', recipeCount: 2, role: 'viewer', ownerName: 'Olga' }}
      />
    );
    expect(screen.queryByTestId('unread-dot')).not.toBeInTheDocument();
    expect(screen.queryByText('Something new since you last looked')).not.toBeInTheDocument();
  });

  it('marks news with a dot, says so in words, and keeps the link named by the title', () => {
    render(
      <CookbookCard
        cookbook={{ id: 'c2', name: 'Family', recipeCount: 2, role: 'viewer', ownerName: 'Olga' }}
        unread
      />
    );
    expect(screen.getByTestId('unread-dot')).toHaveAttribute('aria-hidden');
    expect(screen.getByText('Something new since you last looked')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Family' })).toBeInTheDocument();
  });
});
