import type { Metadata } from 'next';
import { UnsubscribeLoader } from './UnsubscribeLoader';

export const metadata: Metadata = {
  title: 'Weekly email',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function UnsubscribePage() {
  return <UnsubscribeLoader />;
}
