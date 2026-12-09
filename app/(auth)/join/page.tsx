import type { Metadata } from 'next';
import { JoinInviteLoader } from './JoinInviteLoader';

export const metadata: Metadata = {
  title: 'Join a cookbook',
  // An invite page is nobody's business but its holder's.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function JoinPage() {
  return <JoinInviteLoader />;
}
