'use client';

import { ImagePlus, LoaderCircle, Star, X } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/cn';
import type { PhotoView } from '@/lib/photos/data';
import { useT } from '@/lib/i18n/client';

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
  /** How many it takes: a recipe's 11 by default, a cook log entry's 3. */
  max?: number;
  /** A recipe's first photo is its cover; a log entry's photos are just photos. */
  cover?: boolean;
  /** Smaller heading, for a dialog. */
  compact?: boolean;
  /** Told when uploads start and finish, so a form can hold its save meanwhile. */
  onUploadingChange?: (uploading: boolean) => void;
}

/**
 * A recipe's or a log entry's photos. On a recipe the first is the cover.
 * Uploads start as soon as files are picked; each can be removed (and on a
 * recipe made the cover).
 */
export function PhotosEditor({
  value,
  onChange,
  fresh,
  onUploaded,
  max = MAX_PHOTOS,
  cover = true,
  compact = false,
  onUploadingChange,
}: PhotosEditorProps) {
  const [uploading, setUploading] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const { showToast } = useToast();
  const t = useT();
  const room = max - value.length - uploading;
  // The list as last changed, so an upload finishing later builds on removals
  // made meanwhile instead of the list it started from.
  const latest = useRef(value);
  const mounted = useRef(false);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    onUploadingChange?.(uploading > 0);
  }, [uploading, onUploadingChange]);

  const change = (photos: PhotoView[]) => {
    latest.current = photos;
    onChange(photos);
  };

  const upload = async (files: File[]) => {
    const batch = files.slice(0, Math.max(0, room));
    if (files.length > batch.length)
      showToast(t(cover ? 'photos.limitRecipe' : 'photos.limitLog', { max }), {
        tone: 'error',
      });
    setUploading((n) => n + batch.length);
    for (const file of batch) {
      const body = new FormData();
      body.set('file', file);
      try {
        const res = await fetch('/api/photos', { method: 'POST', body });
        const answer = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(answer.error ?? t('photos.uploadFailed'));
        if (!mounted.current) {
          // The form closed while this was uploading: nothing will save it.
          releaseUpload(answer.id);
          continue;
        }
        onUploaded(answer.id);
        change([...latest.current, answer as PhotoView]);
      } catch (error) {
        showToast(error instanceof Error ? error.message : t('photos.uploadFailed'), {
          tone: 'error',
        });
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const remove = (photo: PhotoView) => {
    change(latest.current.filter((p) => p.id !== photo.id));
    if (fresh.has(photo.id)) releaseUpload(photo.id);
  };

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div>
        <h2 id={headingId} className={compact ? 'font-sans text-sm font-medium' : 'text-xl'}>
          {t('photos.title')}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {t(cover ? 'photos.coverHint' : 'photos.optionalHint', { max })}
        </p>
      </div>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {value.map((photo, index) => (
          <li
            key={photo.id}
            className="group relative aspect-square overflow-hidden rounded-lg bg-surface-2"
          >
            <Image
              src={photo.url}
              alt={
                cover && index === 0 ? t('photos.coverPhoto') : t('photos.photoN', { n: index + 1 })
              }
              fill
              sizes="(min-width: 640px) 160px, 33vw"
              className="object-cover"
            />
            {cover && index === 0 && (
              <span className="absolute bottom-1.5 left-1.5 rounded-full bg-ink/70 px-2 py-0.5 text-xs font-medium text-paper">
                {t('photos.cover')}
              </span>
            )}
            <div className="absolute top-1.5 right-1.5 flex gap-1">
              {cover && index > 0 && (
                <button
                  type="button"
                  aria-label={t('photos.makeCoverN', { n: index + 1 })}
                  title={t('photos.makeCover')}
                  onClick={() => change([photo, ...value.filter((p) => p.id !== photo.id)])}
                  className="inline-flex size-8 items-center justify-center rounded-full bg-ink/70 text-paper hover:bg-ink/85"
                >
                  <Icon icon={Star} size="sm" />
                </button>
              )}
              <button
                type="button"
                aria-label={
                  cover && index === 0
                    ? t('photos.removeCover')
                    : t('photos.removeN', { n: index + 1 })
                }
                title={t('common.remove')}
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
            aria-label={t('photos.uploading')}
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
              {t('photos.add')}
            </button>
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              aria-label={t('photos.add')}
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
