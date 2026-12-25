import type { Metadata } from 'next';
import PageHeader from '@/components/PageHeader';
import TasksBoard from '@/components/TasksBoard';
import { getTasks, type Task } from '@/lib/tasks';

export const metadata: Metadata = {
  title: 'My Tasks',
};

export const dynamic = 'force-dynamic';

export default async function MyTasksPage() {
  let tasks: Task[] = [];
  let loadError = false;

  try {
    tasks = await getTasks();
  } catch (error) {
    console.error(
      'My Tasks load failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    loadError = true;
  }

  return (
    <div className="page">
      <PageHeader title="My Tasks" subtitle="Yahan aap ke tasks aayenge." />
      <TasksBoard initialTasks={tasks} loadError={loadError} />
    </div>
  );
}
