'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useT } from '@/lib/i18n/client';

/** Opens the browser's print dialog; the page's print styles do the rest. */
export function PrintButton() {
  const t = useT();
  return (
    <Button variant="secondary" size="md" icon={Printer} onClick={() => window.print()}>
      {t('recipe.print')}
    </Button>
  );
}
