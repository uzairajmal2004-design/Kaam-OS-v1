import type { Metadata } from 'next';
import Link from 'next/link';
import {
  IconAlert,
  IconArrowRight,
  IconCalendar,
  IconCheckCircle,
  IconChevronRight,
  IconClock,
  IconList,
  IconPlus,
  IconSparkles,
} from '@/components/Icons';
import PageHeader from '@/components/PageHeader';
import RetryButton from '@/components/RetryButton';
import { getTasks, type Task } from '@/lib/tasks';

export const metadata: Metadata = {
  title: 'Dashboard',
};

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  let tasks: Task[] = [];
  let loadError = false;

  try {
    tasks = await getTasks();
  } catch (error) {
    console.error(
      'Dashboard load failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    loadError = true;
  }

  const total = tasks.length;
  const done = tasks.filter((task) => task.done).length;
  const pending = total - done;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const pendingTasks = tasks.filter((task) => !task.done).slice(0, 3);

  const today = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Karachi',
  }).format(new Date());

  return (
    <div className="page">
      <PageHeader title="Dashboard" subtitle="Yahan aap ke kaam ka khulasa aayega." />

      <section className="hero-card">
        <div className="hero-orbs" aria-hidden="true">
          <span />
          <span />
        </div>
        <span className="hero-eyebrow">
          <IconSparkles />
          Kaam OS
        </span>
        <h2>
          Aap ka kaam,
          <br />
          aik nazar mein.
        </h2>
        <p>Aaj ke tasks check karein aur din ka hisaab rakhein.</p>
        <span className="hero-date">
          <IconCalendar />
          {today}
        </span>
      </section>

      {loadError ? (
        <section className="error-card card" role="alert">
          <span className="error-icon">
            <IconAlert />
          </span>
          <div className="error-text">
            <h2>Database se baat nahi ho rahi</h2>
            <p>Internet aur Supabase secrets check karein.</p>
          </div>
          <RetryButton />
        </section>
      ) : (
        <>
          <div className="stats-grid">
            <article className="stat-card">
              <span className="tone-tile tone-slate">
                <IconList />
              </span>
              <p className="stat-value">{total}</p>
              <p className="stat-label">Total Tasks</p>
            </article>
            <article className="stat-card">
              <span className="tone-tile tone-emerald">
                <IconCheckCircle />
              </span>
              <p className="stat-value">{done}</p>
              <p className="stat-label">Done</p>
            </article>
            <article className="stat-card">
              <span className="tone-tile tone-amber">
                <IconClock />
              </span>
              <p className="stat-value">{pending}</p>
              <p className="stat-label">Baqi</p>
            </article>
          </div>

          <section className="card progress-card">
            <div className="progress-head">
              <div>
                <p className="summary-eyebrow">Aaj ki taraqqi</p>
                <h2 className="progress-title">
                  {total === 0
                    ? 'Abhi koi task nahi hai'
                    : pending === 0
                      ? 'Sab tasks mukammal hain'
                      : `${pending} task baqi hain`}
                </h2>
              </div>
              <span className="summary-badge">{percent}%</span>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-label="Mukammal tasks ka percent"
            >
              <div className="progress-fill" style={{ width: `${percent}%` }} />
            </div>
            <p className="progress-caption">
              {done} mukammal <span aria-hidden="true">·</span> {pending} baqi
            </p>
          </section>

          {pending > 0 ? (
            <section className="card pending-card">
              <div className="card-head">
                <h2>Pending Tasks</h2>
                <Link href="/my-tasks" className="text-link">
                  <span>Sab dekhein</span>
                  <IconArrowRight />
                </Link>
              </div>
              <ul className="pending-list">
                {pendingTasks.map((task) => (
                  <li key={task.id}>
                    <Link href="/my-tasks" className="pending-item">
                      <span className="pending-dot" aria-hidden="true" />
                      <span className="pending-title">{task.title}</span>
                      <IconChevronRight />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <Link href="/my-tasks" className="quick-card">
            <span className="quick-icon">
              <IconPlus />
            </span>
            <span className="quick-text">
              <span className="quick-title">
                {total === 0 ? 'Pehla task add karein' : 'My Tasks kholein'}
              </span>
              <span className="quick-desc">Tasks add, edit aur done karein.</span>
            </span>
            <IconArrowRight className="quick-arrow" />
          </Link>
        </>
      )}
    </div>
  );
}
