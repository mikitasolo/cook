import { OfflineSync } from '@/components/offline/OfflineSync';
import { AppHeader } from '@/components/shell/AppHeader';
import { getCurrentUser } from '@/lib/session';

/**
 * The signed-in app: header and page. Each page still calls requireUser(path)
 * itself (it knows where to come back to); the layout only draws the header,
 * and, for a signed-in person only, keeps the recipes they open for offline
 * (OfflineSync, COOK-23).
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <>
      {user?.name && <AppHeader name={user.name} />}
      {user?.name && <OfflineSync userId={user.id} />}
      {children}
    </>
  );
}
