import { NotebookPen } from 'lucide-react';
import Image from 'next/image';
import { RatingBadge, Stars } from '@/components/ui/StarRating';
import { Icon } from '@/components/ui/Icon';
import type { CookbookRole } from '@/lib/access';
import { formatCalendarDate } from '@/lib/calendarDate';
import { canChangeLog, type CookLogEntry, type CookStats } from '@/lib/cookLog/data';
import { initials } from '@/lib/initials';
import { plural } from '@/lib/plural';
import { CookLogEntryActions } from './CookLogEntryActions';
import { tEn, type Translate } from '@/lib/i18n/translate';

interface Props {
  t?: Translate;
  entries: CookLogEntry[];
  stats: CookStats;
  role: CookbookRole;
  viewerId: string;
  currentYear: number;
}

/** A recipe's history: every time it was made, by whom, and how it went. */
export function CookLogSection({ entries, stats, role, viewerId, currentYear, t = tEn }: Props) {
  return (
    <section aria-labelledby="cook-log" className="mt-14 border-t border-line pt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 id="cook-log" className="text-2xl">
          {t('cooklog.heading')}
        </h2>
        {stats.timesCooked > 0 && (
          <p className="flex flex-wrap items-center gap-x-3 text-muted">
            <span>
              {t('cooklog.times', { count: stats.timesCooked })}
              {stats.lastCookedOn &&
                ` · ${t('cooklog.lastOn', {
                  date: formatCalendarDate(stats.lastCookedOn, currentYear, t.locale),
                })}`}
            </span>
            {stats.averageRating != null && (
              <RatingBadge rating={stats.averageRating} count={stats.ratingCount} />
            )}
          </p>
        )}
      </div>

      {entries.length === 0 ? (
        <p className="mt-4 flex items-center gap-2 text-muted">
          <Icon icon={NotebookPen} size="md" />
          {t('cooklog.empty')}
        </p>
      ) : (
        <ol className="mt-6 max-w-3xl divide-y divide-line">
          {entries.map((entry) => {
            const actor = { userId: entry.mine ? viewerId : '' };
            const canEdit = canChangeLog(actor, viewerId, role, 'edit');
            const canDelete = canChangeLog(actor, viewerId, role, 'delete');
            const name = entry.cookName ?? t('common.someone');
            return (
              <li key={entry.id} className="flex gap-4 py-4 first:pt-0">
                <span
                  aria-hidden
                  className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent"
                >
                  {entry.cookName ? initials(entry.cookName) : '·'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium">
                      {entry.mine ? t('cooklog.you', { name }) : name}
                    </span>
                    <span className="text-sm text-muted">
                      {formatCalendarDate(entry.cookedOn, currentYear, t.locale)}
                    </span>
                    {entry.rating != null && <Stars value={entry.rating} />}
                  </p>
                  {entry.notes && (
                    <p className="mt-1 whitespace-pre-line text-muted">{entry.notes}</p>
                  )}
                  {entry.photos.length > 0 && (
                    <ul className="mt-3 flex gap-2" aria-label={t('photos.title')}>
                      {entry.photos.map((photo, index) => (
                        <li key={photo.id}>
                          <a
                            href={photo.url}
                            target="_blank"
                            rel="noopener"
                            className="relative block size-20 overflow-hidden rounded-md bg-surface-2 sm:size-24"
                          >
                            <Image
                              src={photo.url}
                              alt={t('cooklog.photoFull', {
                                n: index + 1,
                                total: entry.photos.length,
                              })}
                              fill
                              sizes="96px"
                              className="object-cover"
                            />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {(canEdit || canDelete) && (
                  <CookLogEntryActions
                    logId={entry.id}
                    entry={{
                      cookedOn: entry.cookedOn,
                      rating: entry.rating,
                      notes: entry.notes ?? '',
                      photos: entry.photos,
                    }}
                    canEdit={canEdit}
                    canDelete={canDelete}
                  />
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
