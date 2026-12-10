// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhotoGallery } from '@/components/recipes/PhotoGallery';
import { PhotosEditor } from '@/components/recipes/PhotosEditor';
import { ToastProvider } from '@/components/ui/Toast';
import type { PhotoView } from '@/lib/photos/data';

vi.mock('next/image', () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

const photo = (id: string): PhotoView => ({ id, url: `/p/${id}.webp`, width: 10, height: 10 });

afterEach(() => vi.unstubAllGlobals());

function Editor({ initial = [] as PhotoView[], fresh = new Set<string>() }) {
  const [photos, setPhotos] = useState(initial);
  return (
    <ToastProvider>
      <PhotosEditor
        value={photos}
        onChange={setPhotos}
        fresh={fresh}
        onUploaded={(id) => fresh.add(id)}
      />
      <output data-testid="order">{photos.map((p) => p.id).join(',')}</output>
    </ToastProvider>
  );
}

describe('PhotosEditor', () => {
  it('uploads picked files and adds them in order; the first is the cover', async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(photo('new')), { status: 201 })
    );
    vi.stubGlobal('fetch', fetchMock);
    const fresh = new Set<string>();
    render(<Editor initial={[photo('a')]} fresh={fresh} />);
    expect(screen.getByText('Cover')).toBeInTheDocument();

    await userEvent.upload(
      screen.getByLabelText('Add photos'),
      new File(['x'], 'dish.jpg', { type: 'image/jpeg' })
    );
    await waitFor(() => expect(screen.getByTestId('order')).toHaveTextContent('a,new'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/photos',
      expect.objectContaining({ method: 'POST' })
    );
    expect(fresh.has('new')).toBe(true);
  });

  it('says why an upload failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: 'Photos can be up to 10 MB.' }), { status: 413 })
      )
    );
    render(<Editor />);
    await userEvent.upload(
      screen.getByLabelText('Add photos'),
      new File(['x'], 'huge.jpg', { type: 'image/jpeg' })
    );
    expect(await screen.findByText('Photos can be up to 10 MB.')).toBeInTheDocument();
  });

  it('makes a photo the cover, and hands back an unsaved one when removed', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(<Editor initial={[photo('a'), photo('b')]} fresh={new Set(['b'])} />);

    await user.click(screen.getByRole('button', { name: 'Make photo 2 the cover' }));
    expect(screen.getByTestId('order')).toHaveTextContent('b,a');

    await user.click(screen.getByRole('button', { name: 'Remove photo 2' })); // "a": saved before, kept on the server
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Remove cover photo' })); // "b": fresh, handed back
    expect(fetchMock).toHaveBeenCalledWith('/api/photos/b', { method: 'DELETE', keepalive: true });
    expect(screen.getByTestId('order')).toHaveTextContent('');
  });

  /** A fetch whose uploads answer only when the test says so. */
  function heldUploads() {
    const pending: Array<() => void> = [];
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }));
      const id = `up${pending.length + 1}`;
      return new Promise<Response>((resolve) =>
        pending.push(() => resolve(new Response(JSON.stringify(photo(id)), { status: 201 })))
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    return { fetchMock, answer: (i: number) => pending[i]() };
  }

  // regression: each upload built on the list it started from, so a photo
  // removed while another was uploading came back when that one finished.
  it('keeps a removal made while another upload is running', async () => {
    const { answer } = heldUploads();
    const user = userEvent.setup();
    render(<Editor />);
    await user.upload(screen.getByLabelText('Add photos'), [
      new File(['x'], 'a.jpg', { type: 'image/jpeg' }),
      new File(['y'], 'b.jpg', { type: 'image/jpeg' }),
    ]);
    answer(0);
    await waitFor(() => expect(screen.getByTestId('order')).toHaveTextContent('up1'));
    await user.click(screen.getByRole('button', { name: 'Remove cover photo' }));
    await waitFor(() => expect(screen.getByTestId('order')).toHaveTextContent(/^$/));
    await waitFor(() => expect(screen.getAllByLabelText('Uploading photo')).toHaveLength(1));
    answer(1);
    await waitFor(() => expect(screen.getByTestId('order')).toHaveTextContent(/^up2$/));
  });

  it('hands back an upload that lands after the form has gone', async () => {
    const { fetchMock, answer } = heldUploads();
    const { unmount } = render(<Editor />);
    await userEvent.upload(
      screen.getByLabelText('Add photos'),
      new File(['x'], 'a.jpg', { type: 'image/jpeg' })
    );
    unmount();
    answer(0);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/photos/up1', {
        method: 'DELETE',
        keepalive: true,
      })
    );
  });

  it('stops offering uploads at eleven', () => {
    render(<Editor initial={Array.from({ length: 11 }, (_, i) => photo(`p${i}`))} />);
    expect(screen.queryByRole('button', { name: 'Add photos' })).not.toBeInTheDocument();
  });
});

describe('PhotoGallery', () => {
  it('shows the cover large and swaps in a thumbnail', async () => {
    render(<PhotoGallery photos={[photo('a'), photo('b')]} title="Plov" />);
    expect(screen.getByRole('img', { name: 'Plov' })).toHaveAttribute('src', '/p/a.webp');
    await userEvent.click(screen.getByRole('button', { name: 'Show photo 2 of 2' }));
    expect(screen.getByRole('img', { name: 'Plov, photo 2' })).toHaveAttribute('src', '/p/b.webp');
    expect(screen.getByRole('button', { name: 'Show photo 2 of 2' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('draws nothing without photos', () => {
    const { container } = render(<PhotoGallery photos={[]} title="Plov" />);
    expect(container).toBeEmptyDOMElement();
  });
});
