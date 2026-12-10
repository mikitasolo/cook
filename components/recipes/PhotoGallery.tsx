'use client';

import Image from 'next/image';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import type { PhotoView } from '@/lib/photos/data';
import { useT } from '@/lib/i18n/client';

/** The recipe's photos: one large, the rest as thumbnails that swap in. */
export function PhotoGallery({ photos, title }: { photos: PhotoView[]; title: string }) {
  const t = useT();
  const [shown, setShown] = useState(0);
  if (photos.length === 0) return null;
  const main = photos[Math.min(shown, photos.length - 1)];

  return (
    <figure className="space-y-3">
      <div className="relative aspect-[3/2] overflow-hidden rounded-xl bg-surface-2">
        <Image
          src={main.url}
          alt={shown === 0 ? title : t('photos.galleryAlt', { title, n: shown + 1 })}
          fill
          priority={shown === 0}
          sizes="(min-width: 1024px) 720px, 100vw"
          className="object-cover"
        />
      </div>
      {photos.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1" aria-label={t('photos.more')}>
          {photos.map((photo, index) => (
            <li key={photo.id} className="shrink-0">
              <button
                type="button"
                aria-label={t('photos.show', { n: index + 1, total: photos.length })}
                aria-pressed={index === shown}
                onClick={() => setShown(index)}
                className={cn(
                  'relative block size-16 overflow-hidden rounded-md ring-offset-2 ring-offset-paper',
                  index === shown ? 'ring-2 ring-accent' : 'opacity-80 hover:opacity-100'
                )}
              >
                <Image src={photo.url} alt="" fill sizes="64px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
