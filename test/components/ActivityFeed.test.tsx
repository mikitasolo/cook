// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ActivityFeed } from '@/components/cookbooks/ActivityFeed';
import type { ActivityItem } from '@/lib/activity/data';

const at = new Date('2026-12-08T10:00:00Z');

const items: ActivityItem[] = [
  {
    kind: 'cooked',
    key: 'cook:1',
    at,
    actorName: 'Dad',
    mine: false,
    recipeId: 'r1',
    recipeTitle: 'Plov',
    cookedOn: '2026-12-07',
    rating: 4,
  },
  {
    kind: 'cooked',
    key: 'cook:2',
    at,
    actorName: 'Dad',
    mine: true,
    recipeId: 'r1',
    recipeTitle: 'Plov',
    cookedOn: '2026-12-06',
    rating: null,
  },
  {
    kind: 'recipeAdded',
    key: 'recipe:r2',
    at,
    actorName: null,
    mine: false,
    recipeId: 'r2',
    recipeTitle: 'Borscht',
  },
  { kind: 'joined', key: 'joined:u', at, actorName: 'Grandma', mine: false },
];

describe('ActivityFeed', () => {
  it('lists who did what, linking recipes, with stars only on rated cooks', () => {
    render(<ActivityFeed items={items} currentYear={2026} />);
    const list = screen.getByRole('region', { name: 'Recent activity' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      'Dad cooked Plov7 Dec',
      'You cooked Plov6 Dec',
      'Someone added Borscht8 Dec',
      'Grandma joined the cookbook8 Dec',
    ]);
    expect(within(rows[0]).getByRole('img', { name: '4 out of 5' })).toBeInTheDocument();
    expect(within(rows[1]).queryByRole('img')).toBeNull();
    expect(within(rows[2]).getByRole('link', { name: 'Borscht' })).toHaveAttribute(
      'href',
      '/recipes/r2'
    );
    expect(within(rows[3]).queryByRole('link')).toBeNull();
  });

  it('renders nothing when there is no activity', () => {
    const { container } = render(<ActivityFeed items={[]} currentYear={2026} />);
    expect(container).toBeEmptyDOMElement();
  });
});
