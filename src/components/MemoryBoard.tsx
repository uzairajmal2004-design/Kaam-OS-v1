'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import {
  addMemoryAction,
  addReminderAction,
  deleteMemoryAction,
  updateReminderAction,
} from '@/app/(app)/memories/actions';
import type { Memory, Reminder } from '@/lib/memory';
import {
  IconAlert,
  IconBell,
  IconCheck,
  IconCheckCircle,
  IconClock,
  IconPlus,
  IconSparkles,
  IconTrash,
} from './Icons';

type MemoryBoardProps = {
  initialMemories: Memory[];
  initialReminders: Reminder[];
};

type ToastState = { kind: 'success' | 'error'; text: string } | null;

function formatPktDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function formatPktDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function dueInputToIso(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return `${value}:00+05:00`;
  return value;
}

export default function MemoryBoard({ initialMemories, initialReminders }: MemoryBoardProps) {
  const router = useRouter();

  const [memories, setMemories] = useState<Memory[]>(initialMemories);
  const [reminders, setReminders] = useState<Reminder[]>(initialReminders);

  const [memoryContent, setMemoryContent] = useState('');
  const [memoryCategory, setMemoryCategory] = useState('');
  const [savingMemory, setSavingMemory] = useState(false);

  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderDue, setReminderDue] = useState('');
  const [savingReminder, setSavingReminder] = useState(false);

  const [confirmMemoryId, setConfirmMemoryId] = useState<number | null>(null);
  const [busyMemoryIds, setBusyMemoryIds] = useState<number[]>([]);
  const [busyReminderIds, setBusyReminderIds] = useState<number[]>([]);
  const [toast, setToast] = useState<ToastState>(null);

  useEffect(() => {
    setMemories(initialMemories);
  }, [initialMemories]);

  useEffect(() => {
    setReminders(initialReminders);
  }, [initialReminders]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function notify(kind: 'success' | 'error', text: string) {
    setToast({ kind, text });
  }

  function handleFailure(message: string) {
    notify('error', message);
    if (message.startsWith('Session khatam')) router.refresh();
  }

  async function handleAddMemory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = memoryContent.trim();
    if (!clean) {
      notify('error', 'Yaad rakhne ke liye baat likhein.');
      return;
    }

    setSavingMemory(true);
    const result = await addMemoryAction(clean, memoryCategory.trim());
    setSavingMemory(false);

    if (!result.ok) {
      handleFailure(result.error);
      return;
    }

    if (result.memory) {
      const created = result.memory;
      setMemories((previous) => [created, ...previous.filter((item) => item.id !== created.id)]);
    }
    setMemoryContent('');
    setMemoryCategory('');
    notify('success', result.message);
    router.refresh();
  }

  async function handleDeleteMemory(id: number) {
    if (busyMemoryIds.includes(id)) return;
    setBusyMemoryIds((previous) => [...previous, id]);
    const result = await deleteMemoryAction(id);
    setBusyMemoryIds((previous) => previous.filter((item) => item !== id));

    if (!result.ok) {
      handleFailure(result.error);
      return;
    }

    setMemories((previous) => previous.filter((item) => item.id !== id));
    setConfirmMemoryId(null);
    notify('success', result.message);
    router.refresh();
  }

  async function handleAddReminder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = reminderTitle.trim();
    if (!cleanTitle) {
      notify('error', 'Kya yaad dilana hai, wo likhein.');
      return;
    }
    if (!reminderDue) {
      notify('error', 'Reminder ka waqt chunein.');
      return;
    }

    setSavingReminder(true);
    const result = await addReminderAction(cleanTitle, dueInputToIso(reminderDue));
    setSavingReminder(false);

    if (!result.ok) {
      handleFailure(result.error);
      return;
    }

    if (result.reminder) {
      const created = result.reminder;
      setReminders((previous) => [...previous.filter((item) => item.id !== created.id), created]);
    }
    setReminderTitle('');
    setReminderDue('');
    notify('success', result.message);
    router.refresh();
  }

  async function handleReminderStatus(id: number, status: 'done' | 'cancelled') {
    if (busyReminderIds.includes(id)) return;
    setBusyReminderIds((previous) => [...previous, id]);
    const result = await updateReminderAction(id, status);
    setBusyReminderIds((previous) => previous.filter((item) => item !== id));

    if (!result.ok) {
      handleFailure(result.error);
      return;
    }

    if (result.reminder) {
      const updated = result.reminder;
      setReminders((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
    }
    notify('success', result.message);
    router.refresh();
  }

  const pendingReminders = reminders
    .filter((reminder) => reminder.status === 'pending')
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
  const pastReminders = reminders
    .filter((reminder) => reminder.status !== 'pending')
    .sort((a, b) => new Date(b.due_at).getTime() - new Date(a.due_at).getTime());

  return (
    <div className="memory-board">
      <section className="memory-hero card">
        <span className="tone-tile tone-violet" aria-hidden="true">
          <IconSparkles />
        </span>
        <div>
          <h2>Aashi ki yaadasht</h2>
          <p>
            Voice se bolein: “Yeh order WhatsApp se book ho gaya hai, save karo” ya “PostEx par
            book karna hai, sham 5 baje yaad dilana.” Aashi yahan save karegi aur waqt par yaad
            dilayegi.
          </p>
        </div>
      </section>

      <section className="memory-section" aria-labelledby="reminders-heading">
        <div className="memory-section-head">
          <div>
            <h2 id="reminders-heading">Reminders</h2>
            <p>Waqt par yaad dilane wale kaam.</p>
          </div>
          <span className="summary-badge">{pendingReminders.length} pending</span>
        </div>

        <form className="card memory-form" onSubmit={handleAddReminder} noValidate>
          <div className="memory-form-grid">
            <div className="field">
              <label htmlFor="new-reminder-title" className="field-label">
                Kya yaad dilana hai?
              </label>
              <input
                id="new-reminder-title"
                type="text"
                className="text-input"
                placeholder="Misaal: PostEx par book karna hai"
                value={reminderTitle}
                onChange={(event) => setReminderTitle(event.target.value)}
                autoComplete="off"
                maxLength={300}
                disabled={savingReminder}
              />
            </div>
            <div className="field">
              <label htmlFor="new-reminder-due" className="field-label">
                Waqt (Pakistan time)
              </label>
              <input
                id="new-reminder-due"
                type="datetime-local"
                className="text-input"
                value={reminderDue}
                onChange={(event) => setReminderDue(event.target.value)}
                disabled={savingReminder}
              />
            </div>
          </div>
          <button type="submit" className="btn btn-primary add-submit" disabled={savingReminder}>
            {savingReminder ? <span className="spinner" aria-hidden="true" /> : <IconPlus />}
            <span>{savingReminder ? 'Set ho raha...' : 'Reminder set karein'}</span>
          </button>
        </form>

        {pendingReminders.length === 0 ? (
          <section className="empty-state card memory-empty">
            <div className="empty-illustration" aria-hidden="true">
              <IconBell />
            </div>
            <h2>Koi pending reminder nahi</h2>
            <p>Aashi se bolein “sham 5 baje yaad dilana” ya ooper se add karein.</p>
          </section>
        ) : (
          <ul className="memory-list">
            {pendingReminders.map((reminder) => {
              const isBusy = busyReminderIds.includes(reminder.id);
              return (
                <li key={reminder.id} className="card memory-item">
                  <span className="tone-tile tone-amber" aria-hidden="true">
                    <IconBell />
                  </span>
                  <div className="memory-body">
                    <p className="memory-title">{reminder.title}</p>
                    <p className="memory-meta">
                      <IconClock />
                      <span>{formatPktDateTime(reminder.due_at)} PKT</span>
                      {reminder.notified_at ? <span className="badge memory-badge">Bhej diya</span> : null}
                    </p>
                  </div>
                  <div className="memory-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void handleReminderStatus(reminder.id, 'done')}
                      disabled={isBusy}
                    >
                      {isBusy ? <span className="spinner" aria-hidden="true" /> : <IconCheck />}
                      <span>Done</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void handleReminderStatus(reminder.id, 'cancelled')}
                      disabled={isBusy}
                    >
                      Cancel
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {pastReminders.length > 0 ? (
          <details className="card memory-history">
            <summary>Purane reminders ({pastReminders.length})</summary>
            <ul className="memory-list memory-list-compact">
              {pastReminders.map((reminder) => (
                <li key={reminder.id} className="memory-history-item">
                  <div className="memory-body">
                    <p className="memory-title">{reminder.title}</p>
                    <p className="memory-meta">
                      <span>{formatPktDateTime(reminder.due_at)} PKT</span>
                      <span className="badge memory-badge">
                        {reminder.status === 'done' ? 'Mukammal' : 'Cancel'}
                      </span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <section className="memory-section" aria-labelledby="memories-heading">
        <div className="memory-section-head">
          <div>
            <h2 id="memories-heading">Saved Memories</h2>
            <p>Wo baatein jo Aashi ko yaad rakhni hain.</p>
          </div>
          <span className="summary-badge">{memories.length}</span>
        </div>

        <form className="card memory-form" onSubmit={handleAddMemory} noValidate>
          <div className="field">
            <label htmlFor="new-memory" className="field-label">
              Nayi baat save karein
            </label>
            <textarea
              id="new-memory"
              className="text-input memory-textarea"
              placeholder="Misaal: PostEx wala order WhatsApp se book ho gaya hai, 2,450 rupay cash on delivery."
              value={memoryContent}
              onChange={(event) => setMemoryContent(event.target.value)}
              rows={3}
              maxLength={2000}
              disabled={savingMemory}
            />
          </div>
          <div className="field memory-category-field">
            <label htmlFor="new-memory-category" className="field-label">
              Category (optional)
            </label>
            <input
              id="new-memory-category"
              type="text"
              className="text-input"
              placeholder="order, business, research, personal..."
              value={memoryCategory}
              onChange={(event) => setMemoryCategory(event.target.value)}
              autoComplete="off"
              maxLength={60}
              disabled={savingMemory}
            />
          </div>
          <button type="submit" className="btn btn-primary add-submit" disabled={savingMemory}>
            {savingMemory ? <span className="spinner" aria-hidden="true" /> : <IconPlus />}
            <span>{savingMemory ? 'Save ho raha...' : 'Memory save karein'}</span>
          </button>
        </form>

        {memories.length === 0 ? (
          <section className="empty-state card memory-empty">
            <div className="empty-illustration" aria-hidden="true">
              <IconSparkles />
            </div>
            <h2>Abhi koi memory save nahi</h2>
            <p>Aashi se bolein “yeh order book ho gaya hai, save karo”.</p>
          </section>
        ) : (
          <ul className="memory-list">
            {memories.map((memory) => {
              const isConfirming = confirmMemoryId === memory.id;
              const isBusy = busyMemoryIds.includes(memory.id);
              return (
                <li key={memory.id} className={`card memory-item${isConfirming ? ' is-confirming' : ''}`}>
                  <span className="tone-tile tone-emerald" aria-hidden="true">
                    <IconSparkles />
                  </span>
                  <div className="memory-body">
                    <p className="memory-content">{memory.content}</p>
                    <p className="memory-meta">
                      {memory.category ? (
                        <span className="badge memory-badge">{memory.category}</span>
                      ) : null}
                      <span>Saved {formatPktDate(memory.created_at)}</span>
                    </p>
                    {isConfirming ? (
                      <div className="memory-confirm">
                        <p className="confirm-title">Pakka delete karna hai?</p>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => void handleDeleteMemory(memory.id)}
                            disabled={isBusy}
                          >
                            {isBusy ? <span className="spinner" aria-hidden="true" /> : <IconTrash />}
                            <span>{isBusy ? 'Delete ho raha...' : 'Haan, delete karein'}</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setConfirmMemoryId(null)}
                            disabled={isBusy}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                  {!isConfirming ? (
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      onClick={() => setConfirmMemoryId(memory.id)}
                      aria-label="Memory delete karein"
                      title="Delete"
                    >
                      <IconTrash />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {toast ? (
        <div className={`toast toast-${toast.kind}`} role="status" aria-live="polite">
          {toast.kind === 'success' ? <IconCheckCircle /> : <IconAlert />}
          <span>{toast.text}</span>
        </div>
      ) : null}
    </div>
  );
}
