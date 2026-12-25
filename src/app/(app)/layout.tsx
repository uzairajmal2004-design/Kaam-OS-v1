import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import AppShell from '@/components/AppShell';
import { isLoggedIn } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!(await isLoggedIn())) {
    redirect('/login');
  }

  return <AppShell>{children}</AppShell>;
}
