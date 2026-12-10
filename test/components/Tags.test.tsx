// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TagInput } from '@/components/recipes/TagInput';
import { TagChips } from '@/components/recipes/TagChips';

const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams('tag=soup'),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { SortSelect } = await import('@/components/recipes/SortSelect');

function Tags({ initial = [] as string[] }) {
  const [tags, setTags] = useState(initial);
  return <TagInput value={tags} onChange={setTags} suggestions={['soup', 'quick']} />;
}

describe('TagInput', () => {
  it('adds on Enter and comma, normalised and without duplicates; removes with Backspace or ×', async () => {
    const user = userEvent.setup();
    render(<Tags />);
    const field = screen.getByRole('combobox', { name: 'Tags' });
    await user.type(field, ' Soup {enter}quick,QUICK,');
    expect(screen.getByRole('button', { name: 'Remove tag soup' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Remove tag/ })).toHaveLength(2);
    await user.keyboard('{backspace}');
    expect(screen.queryByRole('button', { name: 'Remove tag quick' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove tag soup' }));
    expect(screen.queryAllByRole('button', { name: /Remove tag/ })).toHaveLength(0);
  });

  it('adds what was typed when leaving the field, and stops at ten', async () => {
    const user = userEvent.setup();
    render(<Tags initial={Array.from({ length: 9 }, (_, i) => `t${i}`)} />);
    await user.type(screen.getByRole('combobox', { name: 'Tags' }), 'last');
    await user.tab();
    expect(screen.getAllByRole('button', { name: /Remove tag/ })).toHaveLength(10);
    expect(screen.getByRole('combobox', { name: 'Tags' })).toBeDisabled();
  });
});

describe('TagChips', () => {
  it('links each tag to its filter, and the active one back to all recipes', () => {
    render(
      <TagChips
        cookbookId="c1"
        tags={['soup', 'quick']}
        active="soup"
        sort="name"
        label="Filter by tag"
      />
    );
    expect(screen.getByRole('link', { name: 'soup' })).toHaveAttribute(
      'href',
      '/cookbooks/c1?sort=name'
    );
    expect(screen.getByRole('link', { name: 'soup' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'quick' })).toHaveAttribute(
      'href',
      '/cookbooks/c1?tag=quick&sort=name'
    );
  });

  it('draws nothing without tags', () => {
    const { container } = render(<TagChips cookbookId="c1" tags={[]} label="Tags" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps the viewer’s mark filter when picking a tag', () => {
    render(<TagChips cookbookId="c1" tags={['soup']} mark="favorite" label="Filter by tag" />);
    expect(screen.getByRole('link', { name: 'soup' })).toHaveAttribute(
      'href',
      '/cookbooks/c1?tag=soup&mark=favorite'
    );
  });
});

describe('SortSelect', () => {
  it('puts the sort in the URL, keeping the tag', async () => {
    window.history.replaceState(null, '', '/cookbooks/c1?tag=soup');
    render(<SortSelect value="recent" />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Sort recipes' }), 'rating');
    expect(replace).toHaveBeenCalledWith('/cookbooks/c1?tag=soup&sort=rating', { scroll: false });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Sort recipes' }), 'recent');
    expect(replace).toHaveBeenLastCalledWith('/cookbooks/c1?tag=soup', { scroll: false });
  });
});
