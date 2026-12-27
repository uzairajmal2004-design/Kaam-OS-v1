'use client';

import { useEffect, useState } from 'react';
import { IconAlert, IconBell, IconCheck, IconX } from './Icons';

type DueReminder = {
  id: number;
  title: string;
  speech_text: string | null;
  due_at: string;
  due_at_pkt?: string;
};

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function showBrowserNotification(reminder: DueReminder): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification('Aashi — یاد دہانی', {
      body: reminder.speech_text || reminder.title,
      tag: `aashi-reminder-${reminder.id}`,
    });
  } catch {
    // Android Chrome requires a service worker for system notifications; the in-app banner still shows.
  }
}

type AndroidAppBridge = {
  isRemindersEnabled?: () => boolean;
};

function nativeAndroidHandlesReminders(): boolean {
  if (typeof window === 'undefined') return false;
  const bridge = (window as Window & { AndroidApp?: AndroidAppBridge }).AndroidApp;
  try {
    return bridge?.isRemindersEnabled?.() === true;
  } catch {
    return false;
  }
}

export default function ReminderWatcher() {
  const [active, setActive] = useState<DueReminder[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let polling = false;

    async function poll(): Promise<void> {
      if (cancelled || polling || document.visibilityState !== 'visible') return;
      if (nativeAndroidHandlesReminders()) return;
      polling = true;
      try {
        const response = await fetch('/api/reminders?due=1', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!response.ok) return;
        const data = (await response.json()) as { reminders?: DueReminder[] };
        const due = Array.isArray(data.reminders) ? data.reminders : [];

        for (const reminder of due) {
          if (cancelled) return;
          const claim = await fetch(`/api/reminders/${reminder.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ notified: true }),
          });
          if (!claim.ok) continue;
          const claimData = (await claim.json()) as { changed?: boolean };
          if (!claimData.changed) continue;

          if (!cancelled) {
            setActive((previous) =>
              previous.some((item) => item.id === reminder.id)
                ? previous
                : [...previous, reminder],
            );
            showBrowserNotification(reminder);
          }
        }
      } catch {
        // Network hiccup; the next poll will retry.
      } finally {
        polling = false;
      }
    }

    void poll();
    const timer = window.setInterval(() => void poll(), 20000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void poll();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, []);

  async function resolve(reminder: DueReminder, status: 'done' | 'cancelled'): Promise<void> {
    if (busyId !== null) return;
    setBusyId(reminder.id);
    try {
      const response = await fetch(`/api/reminders/${reminder.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ status }),
      });
      if (response.ok) {
        setActive((previous) => previous.filter((item) => item.id !== reminder.id));
      }
    } catch {
      // Keep the banner; user can tap again.
    } finally {
      setBusyId(null);
    }
  }

  function dismiss(id: number): void {
    setActive((previous) => previous.filter((item) => item.id !== id));
  }

  if (active.length === 0) return null;

  return (
    <div className="reminder-stack" aria-live="assertive">
      {active.map((reminder) => (
        <section key={reminder.id} className="reminder-banner" role="alert">
          <span className="reminder-banner-icon" aria-hidden="true">
            <IconBell />
          </span>
          <div className="reminder-banner-body">
            <p className="reminder-banner-kicker">
              <IconAlert />
              یاد دہانی · {reminder.due_at_pkt?.split(', ').slice(-1)[0] || formatTime(reminder.due_at)} PKT
            </p>
            <h2>{reminder.title}</h2>
            {reminder.speech_text ? <p>{reminder.speech_text}</p> : null}
            <div className="reminder-banner-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busyId === reminder.id}
                onClick={() => void resolve(reminder, 'done')}
              >
                <IconCheck />
                <span>مکمل</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => dismiss(reminder.id)}
                aria-label="بند کریں"
              >
                <IconX />
                <span>بند کریں</span>
              </button>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
