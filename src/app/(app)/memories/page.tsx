import type { Metadata } from 'next';
import MemoryBoard from '@/components/MemoryBoard';
import PageHeader from '@/components/PageHeader';
import RetryButton from '@/components/RetryButton';
import { IconAlert, IconBell, IconSparkles } from '@/components/Icons';
import {
  MEMORY_SETUP_FILE,
  SetupRequiredError,
  getMemories,
  getReminders,
  type Memory,
  type Reminder,
} from '@/lib/memory';

export const metadata: Metadata = {
  title: 'Memory & Reminders',
};

export const dynamic = 'force-dynamic';

export default async function MemoriesPage() {
  let memories: Memory[] = [];
  let reminders: Reminder[] = [];
  let setupRequired = false;
  let loadError = false;

  try {
    [memories, reminders] = await Promise.all([getMemories(200), getReminders(200)]);
  } catch (error) {
    if (error instanceof SetupRequiredError) {
      setupRequired = true;
    } else {
      console.error(
        'Memories load failed:',
        error instanceof Error ? error.message : 'unknown error',
      );
      loadError = true;
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="Memory & Reminders"
        subtitle="Aashi ki yaadasht aur waqt par yaad dilane wale kaam."
      />

      {setupRequired ? (
        <section className="card setup-card" role="status">
          <span className="tone-tile tone-amber" aria-hidden="true">
            <IconAlert />
          </span>
          <div className="setup-card-body">
            <h2>Memory &amp; Reminders setup baqi hai</h2>
            <p>
              Supabase Dashboard mein project kholein, <strong>SQL Editor</strong> mein jayein aur
              is repo ki file chalayein:
            </p>
            <p className="setup-file">
              <code>{MEMORY_SETUP_FILE}</code>
            </p>
            <p>
              Uske baad ye page aur Aashi ki memory aur reminders kaam karenge. Existing tasks
              bilkul waise hi rahenge.
            </p>
          </div>
        </section>
      ) : loadError ? (
        <section className="error-card card" role="alert">
          <span className="error-icon">
            <IconAlert />
          </span>
          <div className="error-text">
            <h2>Memory database se baat nahi ho rahi</h2>
            <p>Internet aur Supabase secrets check karein.</p>
          </div>
          <RetryButton />
        </section>
      ) : (
        <MemoryBoard initialMemories={memories} initialReminders={reminders} />
      )}

      <section className="card setup-card apk-card">
        <span className="tone-tile tone-emerald" aria-hidden="true">
          <IconBell />
        </span>
        <div className="setup-card-body">
          <h2>Android app: screen band hone par bhi reminder</h2>
          <p>
            Phone lock ho ya app background mein ho, reminder time par notification aur awaaz ke
            saath aaye — is ke liye <strong>Aashi Reminders</strong> APK install karein (Android 8.0
            ya naya).
          </p>
          <p>
            App mein wahi <strong>App password</strong> daalein, <strong>Reminders ON</strong>{' '}
            karein aur Notifications, Alarm aur Battery optimization permissions allow karein.
            Xiaomi/Redmi/Realme/Oppo/Vivo par Autostart bhi allow karein.
          </p>
          <a href="/aashi-reminders.apk" download className="btn btn-primary apk-download">
            Aashi Reminders APK download karein
          </a>
        </div>
      </section>

      {!setupRequired && !loadError ? (
        <p className="memory-footnote">
          <IconSparkles />
          <span>
            Voice se reminder banane ke liye website par Aashi se bolein. Android app usi account
            se reminders sync karke time par deliver karti hai.
          </span>
        </p>
      ) : null}
    </div>
  );
}
