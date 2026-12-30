import type { Metadata } from 'next';
import Link from 'next/link';
import PageHeader from '@/components/PageHeader';
import RavaluxeWorkspace from '@/components/ravaluxe/RavaluxeWorkspace';
import { IconAlert, IconArrowRight, IconRefresh, IconShield, IconStorefront } from '@/components/Icons';
import {
  RAVALUXE_DB_ERROR,
  RAVALUXE_SETUP_ERROR,
  RAVALUXE_SETUP_FILE,
  getRavaluxeBootstrap,
  isRavaluxeSetupError,
} from '@/lib/ravaluxe/db';
import type { RavaluxeBootstrap } from '@/lib/ravaluxe/types';

export const metadata: Metadata = {
  title: 'Ravaluxe',
  description: 'Ravaluxe watches ka orders, stock, sourcing, content aur profit manager.',
};

export const dynamic = 'force-dynamic';

export default async function RavaluxePage() {
  let data: RavaluxeBootstrap | null = null;
  let loadError: string | null = null;

  try {
    data = await getRavaluxeBootstrap();
  } catch (error) {
    if (isRavaluxeSetupError(error)) {
      loadError = RAVALUXE_SETUP_ERROR;
    } else {
      console.error('Ravaluxe page load failed:', error instanceof Error ? error.message : 'unknown error');
      loadError = RAVALUXE_DB_ERROR;
    }
  }

  if (!data) {
    return (
      <div className="page rl-page">
        <PageHeader
          title="Ravaluxe"
          subtitle="Watches ka poora business: order, stock, sourcing, content aur asli profit — sab ek jagah."
        />
        <section className="card rl-setup-card">
          <span className="rl-setup-icon" aria-hidden="true">
            <IconAlert />
          </span>
          <h2>Ravaluxe abhi setup nahi hua</h2>
          <p>{loadError ?? RAVALUXE_SETUP_ERROR}</p>
          <div className="rl-setup-box">
            <h3>Setup kaise karein</h3>
            <ol>
              <li>Supabase Dashboard kholein aur apna project select karein.</li>
              <li><strong>SQL Editor</strong> mein jayein aur repo ki migration file ka poora SQL run karein.</li>
              <li>Ye migration Ravaluxe ki tamam tables, settings seed aur private <code>ravaluxe-media</code> storage bucket banata hai.</li>
              <li>Migration chalane ke baad is page ko refresh karein.</li>
            </ol>
            <div className="rl-setup-file">
              <code>{RAVALUXE_SETUP_FILE}</code>
            </div>
          </div>
          <p className="rl-muted rl-small">
            <IconShield /> Ye migration aapke purane Kaam OS / Aashi tables ko nahi chhooti. Media upload ke liye SQL Editor mein migration ka storage bucket wala hissa bhi zaroor chalein.
          </p>
          <div className="rl-setup-actions">
            <Link href="/ravaluxe" className="btn btn-primary">
              <IconRefresh />
              Page refresh karein
            </Link>
            <Link href="/" className="btn btn-secondary">
              Wapas dashboard
              <IconArrowRight />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page rl-page">
      <PageHeader
        title="Ravaluxe"
        subtitle="Watches ka poora business: order, stock, sourcing, content, ads aur asli profit — sab ek jagah."
        action={
          <span className="rl-header-badge">
            <IconStorefront />
            Watch business
          </span>
        }
      />
      <RavaluxeWorkspace initialData={data} />
    </div>
  );
}
