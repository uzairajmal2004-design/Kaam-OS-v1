import { redirect } from 'next/navigation';
import { isLoggedIn } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  if (await isLoggedIn()) {
    redirect('/dashboard');
  }
  redirect('/login');
}
