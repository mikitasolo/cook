import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isDeployed } from '@/lib/env';
import { KitPreview } from './KitPreview';

export const metadata: Metadata = { title: 'UI kit' };

/** Every shared component on one page, for design review and screenshots. Local only. */
export default function DevUiPage() {
  if (isDeployed()) notFound();
  return <KitPreview />;
}
