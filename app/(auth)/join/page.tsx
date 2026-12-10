import type { Metadata } from 'next';
import { getT } from '@/lib/i18n/server';
import { JoinInviteLoader } from './JoinInviteLoader';

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: (await getT())('join.pageTitle'),
    // An invite page is nobody's business but its holder's.
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default function JoinPage() {
  return <JoinInviteLoader />;
}
