'use client';

import { ImagePlus, LoaderCircle, Star, X } from 'lucide-react';
import Image from 'next/image';
import { useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import type { PhotoView } from '@/lib/photos/data';

export const MAX_PHOTOS = 11;
const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif';

/** Hands back an upload no save took. Fire-and-forget; survives the page going away. */
export function releaseUpload(id: string) {
  fetch(`/api/photos/${encodeURIComponent(id)}`, { method: 'DELETE', keepalive: true }).catch(
    () => {}
  );
}

interface PhotosEditorProps {
  value: PhotoView[];
  onChange: (photos: PhotoView[]) => void;
  /** Ids uploaded in this form and not saved yet: removing one hands it back. */
  fresh: Set<string>;
  onUploaded: (id: string) => void;
}

/**
 * The recipe's photos. The first is the cover. Uploads start as soon as files
 * are picked; each can be made the cover or removed.
 */
export function PhotosEditor({ value, onChange, fresh, onUploaded }: PhotosEditorProps) {
  const [uploading, setUploading] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();
  const room = MAX_PHOTOS - value.length - uploading;

  const upload = async (files: File[]) => {
    const batch = files.slice(0, Math.max(0, room));
    if (files.length > batch.length)
      showToast(`A recipe can have ${MAX_PHOTOS} photos.`, { tone: 'error' });
    setUploading((n) => n + batch.length);
    let photos = value;
    for (const file of batch) {
      const body = new FormData();
      body.set('file', file);
      try {
        const res = await fetch('/api/photos', { method: 'POST', body });
        const answer = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(answer.error ?? 'Couldn’t upload that photo.');
        photos = [...photos, answer as PhotoView];
        onUploaded(answer.id);
        onChange(photos);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Couldn’t upload that photo.', {
          tone: 'error',
        });
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const remove = (photo: PhotoView) => {
    onChange(value.filter((p) => p.id !== photo.id));
    if (fresh.has(photo.id)) releaseUpload(photo.id);
  };

  return (
    <section aria-labelledby="photos-heading" className="space-y-3">
      <div>
        <h2 id="photos-heading" className="text-xl">
          Photos
        </h2>
        <p className="mt-1 text-sm text-muted">The first one is the cover. Up to {MAX_PHOTOS}.</p>
      </div>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {value.map((photo, index) => (
          <li
            key={photo.id}
            className="group relative aspect-square overflow-hidden rounded-lg bg-surface-2"
          >
            <Image
              src={photo.url}
              alt={index === 0 ? 'Cover photo' : `Photo ${index + 1}`}
              fill
              sizes="(min-width: 640px) 160px, 33vw"
              className="object-cover"
            />
            {index === 0 && (
              <span className="absolute bottom-1.5 left-1.5 rounded-full bg-ink/70 px-2 py-0.5 text-xs font-medium text-paper">
                Cover
              </span>
            )}
            <div className="absolute top-1.5 right-1.5 flex gap-1">
              {index > 0 && (
                <button
                  type="button"
                  aria-label={`Make photo ${index + 1} the cover`}
                  title="Make cover"
                  onClick={() => onChange([photo, ...value.filter((p) => p.id !== photo.id)])}
                  className="inline-flex size-8 items-center justify-center rounded-full bg-ink/70 text-paper hover:bg-ink/85"
                >
                  <Icon icon={Star} size="sm" />
                </button>
              )}
              <button
                type="button"
                aria-label={index === 0 ? 'Remove cover photo' : `Remove photo ${index + 1}`}
                title="Remove"
                onClick={() => remove(photo)}
                className="inline-flex size-8 items-center justify-center rounded-full bg-ink/70 text-paper hover:bg-ink/85"
              >
                <Icon icon={X} size="sm" />
              </button>
            </div>
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li
            key={`uploading-${i}`}
            aria-label="Uploading photo"
            className="flex aspect-square items-center justify-center rounded-lg bg-surface-2 text-muted"
          >
            <Icon icon={LoaderCircle} size="lg" className="animate-spin" />
          </li>
        ))}
        {room > 0 && (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className={cn(
                'flex aspect-square w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong',
                'text-sm font-medium text-muted hover:border-accent hover:text-accent'
              )}
            >
              <Icon icon={ImagePlus} size="lg" />
              Add photos
            </button>
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              aria-label="Add photos"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = '';
                if (files.length) void upload(files);
              }}
            />
          </li>
        )}
      </ul>
    </section>
  );
}
