'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/Button';

/** Opens the browser's print dialog; the page's print styles do the rest. */
export function PrintButton() {
  return (
    <Button variant="secondary" size="md" icon={Printer} onClick={() => window.print()}>
      Print
    </Button>
  );
}
