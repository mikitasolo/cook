import { signOutAction } from './actions';
import { requireUser } from '@/lib/session';

export default async function HomePage() {
  const user = await requireUser('/');

  return (
    <main className="mx-auto max-w-xl px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">Hi, {user.name}</h1>
      <p className="mt-3 text-lg">Your cookbooks will live here.</p>
      <form action={signOutAction} className="mt-8">
        <button type="submit" className="rounded-md border px-4 py-2 font-medium">
          Sign out
        </button>
      </form>
    </main>
  );
}
