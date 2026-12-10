import { ChevronLeft } from 'lucide-react';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { InviteLinks } from '@/components/sharing/InviteLinks';
import { PeopleList } from '@/components/sharing/PeopleList';
import { Icon } from '@/components/ui/Icon';
import { getDb } from '@/db/client';
import { can, getCookbookAccess } from '@/lib/access';
import { listLiveInvites } from '@/lib/invites';
import { listPeople } from '@/lib/members';
import { daysUntil } from '@/lib/relativeDays';
import { getT } from '@/lib/i18n/server';
import { requireUser } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('people.heading') };
}

export default async function PeoplePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getT();
  const user = await requireUser(`/cookbooks/${id}/people`);
  const db = await getDb();
  const access = await getCookbookAccess(db, user.id, id);
  if (!access) notFound();
  const { cookbook, role } = access;
  const people = await listPeople(db, cookbook.id);
  const live = can(role, 'manage') ? await listLiveInvites(db, cookbook.id) : [];

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <Link
        href={`/cookbooks/${cookbook.id}` as Route}
        className="-ml-1 inline-flex items-center gap-1 rounded-md px-1 text-sm font-medium text-muted hover:text-ink"
      >
        <Icon icon={ChevronLeft} size="sm" />
        {cookbook.name}
      </Link>
      <h1 className="mt-3 text-3xl sm:text-4xl">
        {can(role, 'manage') ? t('people.shareTitle') : t('people.viewTitle')}
      </h1>
      <div className="mt-8 space-y-10">
        {can(role, 'manage') && (
          <InviteLinks
            cookbookId={cookbook.id}
            cookbookName={cookbook.name}
            live={live.map((invite) => ({
              id: invite.id,
              role: invite.role,
              daysLeft: daysUntil(invite.expiresAt),
            }))}
          />
        )}
        <PeopleList cookbookId={cookbook.id} people={people} viewerId={user.id} viewerRole={role} />
      </div>
    </main>
  );
}
