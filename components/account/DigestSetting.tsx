'use client';

import { useState, useTransition } from 'react';
import { setDigestAction } from '@/app/(app)/account/actions';
import { Button } from '@/components/ui/Button';
import { useT } from '@/lib/i18n/client';

/** The weekly email's switch on the account page (COOK-31): off until they turn it on. */
export function DigestSetting({ on }: { on: boolean }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);

  return (
    <div className="mt-4">
      <p className="font-medium">{on ? t('digest.on') : t('digest.off')}</p>
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-md bg-danger-soft px-3 py-2 text-sm font-medium text-danger"
        >
          {t('digest.error')}
        </p>
      )}
      <Button
        variant="secondary"
        size="md"
        className="mt-4"
        pending={pending}
        onClick={() =>
          startTransition(async () => {
            setError(false);
            try {
              const result = await setDigestAction(!on);
              if (!result.ok) setError(true);
            } catch {
              setError(true);
            }
          })
        }
      >
        {pending ? t('digest.saving') : on ? t('digest.turnOff') : t('digest.turnOn')}
      </Button>
    </div>
  );
}
