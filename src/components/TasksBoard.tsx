'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import {
  addTaskAction,
  deleteTaskAction,
  setTaskDoneAction,
  updateTaskTitleAction,
} from '@/app/(app)/my-tasks/actions';
import type { Task } from '@/lib/tasks';
import {
  IconAlert,
  IconCheck,
  IconCheckCircle,
  IconClipboard,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconTrash,
} from './Icons';

type TasksBoardProps = {
  initialTasks: Task[];
  loadError: boolean;
};

type ToastState = { kind: 'success' | 'error'; text: string } | null;

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export default function TasksBoard({ initialTasks, loadError }: TasksBoardProps) {
  const router = useRouter();

  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const [busyIds, setBusyIds] = useState<number[]>([]);
  const [toast, setToast] = useState<ToastState>(null);
  const [isRefreshing, startRefresh] = useTransition();

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTasks(initialTasks);
  }, [initialTasks]);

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
    if (message.startsWith('Session khatam')) {
      router.refresh();
    }
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanTitle = title.trim();

    if (!cleanTitle) {
      notify('error', 'Task khali nahi ho sakta. Kuch likh kar Add dabayen.');
      inputRef.current?.focus();
      return;
    }

    setAdding(true);
    const result = await addTaskAction(cleanTitle);
    setAdding(false);

    if (!result.ok) {
      handleFailure(result.error);
      return;
    }

    if (result.task) {
      const created = result.task;
      setTasks((previous) => [created, ...previous.filter((task) => task.id !== created.id)]);
    }

    setTitle('');
    notify('success', result.message);
    inputRef.current?.focus();
    router.refresh();
  }

  async function handleToggle(task: Task) {
    if (busyIds.includes(task.id)) return;

    const nextDone = !task.done;
    setBusyIds((previous) => [...previous, task.id]);
    setTasks((previous) =>
      previous.map((item) => (item.id === task.id ? { ...item, done: nextDone } : item)),
    );

    const result = await setTaskDoneAction(task.id, nextDone);
    setBusyIds((previous) => previous.filter((id) => id !== task.id));

    if (!result.ok) {
      setTasks((previous) =>
        previous.map((item) => (item.id === task.id ? { ...item, done: task.done } : item)),
      );
      handleFailure(result.error);
      return;
    }

    router.refresh();
  }

  function startEditing(task: Task) {
    setEditingId(task.id);
    setEditValue(task.title);
    setConfirmId(null);
  }

  function cancelEditing() {
    setEditingId(null);
    setEditValue('');
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>, task: Task) {
    event.preventDefault();
    const cleanTitle = editValue.trim();

    if (!cleanTitle) {
      notify('error', 'Task khali nahi ho sakta.');
      return;
    }

    if (cleanTitle === task.title) {
      cancelEditing();
      return;
    }

    setSavingEdit(true);
    const result = await updateTaskTitleAction(task.id, cleanTitle);
    setSavingEdit(false);

    if (!result.ok) {
      handleFailure(result.error);
      return;
    }

    setTasks((previous) =>
      previous.map((item) => (item.id === task.id ? { ...item, title: cleanTitle } : item)),
    );
    cancelEditing();
    notify('success', result.message);
    router.refresh();
  }

  async function handleDelete(task: Task) {
    setDeletingId(task.id);
    const result = await deleteTaskAction(task.id);
    setDeletingId(null);

    if (!result.ok) {
      handleFailure(result.error);
      return;
    }

    setTasks((previous) => previous.filter((item) => item.id !== task.id));
    setConfirmId(null);
    notify('success', result.message);
    router.refresh();
  }

  if (loadError) {
    return (
      <div className="tasks-board">
        <section className="error-card card" role="alert">
          <span className="error-icon">
            <IconAlert />
          </span>
          <div className="error-text">
            <h2>Database se baat nahi ho rahi</h2>
            <p>Internet aur Supabase secrets check karein.</p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => startRefresh(() => router.refresh())}
            disabled={isRefreshing}
          >
            <IconRefresh className={isRefreshing ? 'spin' : undefined} />
            <span>{isRefreshing ? 'Koshish ho rahi hai...' : 'Dobara koshish karein'}</span>
          </button>
        </section>
      </div>
    );
  }

  const total = tasks.length;
  const doneCount = tasks.filter((task) => task.done).length;
  const percent = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  return (
    <div className="tasks-board">
      <form className="add-form card" onSubmit={handleAdd} noValidate>
        <label htmlFor="new-task" className="field-label">
          Naya task
        </label>
        <input
          ref={inputRef}
          id="new-task"
          name="title"
          type="text"
          className="text-input"
          placeholder="Misaal: Doodh lana"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          autoComplete="off"
          enterKeyHint="done"
          disabled={adding}
        />
        <button type="submit" className="btn btn-primary add-submit" disabled={adding}>
          {adding ? <span className="spinner" aria-hidden="true" /> : <IconPlus />}
          <span>{adding ? 'Add ho raha...' : 'Add Task'}</span>
        </button>
      </form>

      {total === 0 ? (
        <section className="empty-state card">
          <div className="empty-illustration" aria-hidden="true">
            <IconClipboard />
          </div>
          <h2>Abhi koi task nahi hai</h2>
          <p>Ooper pehla task add karein.</p>
        </section>
      ) : (
        <>
          <section className="tasks-summary card" aria-label="Tasks ka khulasa">
            <div className="summary-top">
              <div>
                <p className="summary-eyebrow">Aap ke tasks</p>
                <p className="summary-count">
                  Total <strong>{total}</strong>
                  <span className="summary-sep">|</span>
                  Done <strong>{doneCount}</strong>
                </p>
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
          </section>

          <ul className="task-list">
            {tasks.map((task) => {
              const isEditing = editingId === task.id;
              const isConfirming = confirmId === task.id;
              const isBusy = busyIds.includes(task.id);
              const isDeleting = deletingId === task.id;
              const createdLabel = formatDate(task.created_at);

              return (
                <li
                  key={task.id}
                  className={`task-card card${task.done ? ' is-done' : ''}${isEditing ? ' is-editing' : ''}${isConfirming ? ' is-confirming' : ''}`}
                >
                  {isEditing ? (
                    <form className="edit-form" onSubmit={(event) => handleSaveEdit(event, task)}>
                      <label htmlFor={`edit-task-${task.id}`} className="field-label">
                        Task ka naya naam
                      </label>
                      <input
                        id={`edit-task-${task.id}`}
                        type="text"
                        className="text-input"
                        value={editValue}
                        onChange={(event) => setEditValue(event.target.value)}
                        autoFocus
                        disabled={savingEdit}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') cancelEditing();
                        }}
                      />
                      <div className="row-actions">
                        <button type="submit" className="btn btn-primary btn-sm" disabled={savingEdit}>
                          {savingEdit ? <span className="spinner" aria-hidden="true" /> : <IconCheck />}
                          <span>{savingEdit ? 'Save ho raha...' : 'Save'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={cancelEditing}
                          disabled={savingEdit}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : isConfirming ? (
                    <div className="confirm-box">
                      <p className="confirm-title">Pakka delete karna hai?</p>
                      <p className="confirm-task">{task.title}</p>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDelete(task)}
                          disabled={isDeleting}
                        >
                          {isDeleting ? <span className="spinner" aria-hidden="true" /> : <IconTrash />}
                          <span>{isDeleting ? 'Delete ho raha...' : 'Haan, delete karein'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setConfirmId(null)}
                          disabled={isDeleting}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={task.done}
                        aria-label={`${task.title} — ${task.done ? 'done' : 'pending'}`}
                        className="task-check"
                        onClick={() => handleToggle(task)}
                        disabled={isBusy}
                      >
                        <IconCheck />
                      </button>

                      <div className="task-body">
                        <p className="task-title">{task.title}</p>
                        {createdLabel ? <p className="task-date">Added {createdLabel}</p> : null}
                      </div>

                      <div className="task-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => startEditing(task)}
                          aria-label={`${task.title} edit karein`}
                          title="Edit"
                        >
                          <IconPencil />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn-danger"
                          onClick={() => {
                            setConfirmId(task.id);
                            setEditingId(null);
                          }}
                          aria-label={`${task.title} delete karein`}
                          title="Delete"
                        >
                          <IconTrash />
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {toast ? (
        <div className={`toast toast-${toast.kind}`} role="status" aria-live="polite">
          {toast.kind === 'success' ? <IconCheckCircle /> : <IconAlert />}
          <span>{toast.text}</span>
        </div>
      ) : null}
    </div>
  );
}
