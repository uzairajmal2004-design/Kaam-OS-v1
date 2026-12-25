import Link from 'next/link';
import { IconArrowRight } from '@/components/Icons';

export default function NotFound() {
  return (
    <main className="login-page">
      <section className="login-card not-found-card">
        <p className="summary-eyebrow">404</p>
        <h1>Page nahi mila</h1>
        <p>Lagta hai ye safha mojood nahi hai.</p>
        <Link href="/dashboard" className="btn btn-primary">
          <span>Dashboard par jayein</span>
          <IconArrowRight />
        </Link>
      </section>
    </main>
  );
}
