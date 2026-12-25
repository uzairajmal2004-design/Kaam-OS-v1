import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import BrandMark from '@/components/BrandMark';
import { IconShield } from '@/components/Icons';
import LoginForm from '@/components/LoginForm';
import { isLoggedIn } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'Login',
};

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await isLoggedIn()) {
    redirect('/dashboard');
  }

  return (
    <main className="login-page">
      <div className="login-decor" aria-hidden="true">
        <span className="login-blob login-blob-one" />
        <span className="login-blob login-blob-two" />
        <span className="login-blob login-blob-three" />
        <span className="login-grid" />
      </div>

      <section className="login-card" aria-labelledby="login-title">
        <div className="login-brand">
          <span className="login-logo-ring">
            <BrandMark size={64} />
          </span>
          <h1 id="login-title">Kaam OS</h1>
          <p>Apna kaam, tasks aur projects — sab aik jagah.</p>
        </div>

        <LoginForm />

        <div className="login-note">
          <IconShield />
          <span>Sirf password wale log hi andar aa sakte hain.</span>
        </div>
      </section>

      <p className="login-footer">Kaam OS · Aap ka kaam, aik jagah</p>
    </main>
  );
}
