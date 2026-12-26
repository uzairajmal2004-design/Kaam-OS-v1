import {
  DB_ERROR,
  addTask,
  deleteTask,
  getTasks,
  setTaskDone,
  updateTaskTitle,
  type Task,
} from '@/lib/tasks';
import { getRavaluxeStats, type StatPeriod } from './ravaluxe';
import { webSearch } from './search';
import { getWeather } from './weather';

export type AssistantAction = { type: 'navigate'; href: string };

export type ToolExecution = {
  result: unknown;
  action?: AssistantAction;
};

export type ToolContext = {
  history: { role: 'user' | 'assistant'; content: string }[];
};

export type ToolDefinition = {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

const SECTION_PATHS = {
  dashboard: '/dashboard',
  'my-tasks': '/my-tasks',
  aashi: '/aashi',
  projects: '/projects',
  burraq: '/burraq',
  ravaluxe: '/ravaluxe',
  'custom-products': '/custom-products',
  settings: '/settings',
} as const;

type SectionKey = keyof typeof SECTION_PATHS;

export const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_weather',
      description:
        "Get the current weather and today's forecast for a city. Omit city to use Uzair's default city.",
      parameters: {
        type: 'object',
        properties: {
          city: {
            type: 'string',
            description: "City name, e.g. 'Lahore', 'Karachi', 'Islamabad'. Leave empty for default city.",
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'web_search',
      description:
        'Search the web for current information, news, prices, live facts, or anything not already known. Returns top results with title, URL and snippet.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query in English or Roman Urdu.' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_tasks',
      description: "List Uzair's tasks from My Tasks. Can filter by all, pending, or done.",
      parameters: {
        type: 'object',
        properties: {
          filter: {
            type: 'string',
            enum: ['all', 'pending', 'done'],
            description: 'Which tasks to list. Defaults to all.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_task',
      description: 'Add a new task to My Tasks.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short task title, e.g. "Doodh lana hai".' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_task',
      description: "Change the title of an existing task. Identify it by id or part of its title.",
      parameters: {
        type: 'object',
        properties: {
          task: { type: 'string', description: "Task id (e.g. '12') or part of the task title." },
          title: { type: 'string', description: 'New title for the task.' },
        },
        required: ['task', 'title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_task_done',
      description: 'Mark a task as done (completed) or pending. Identify it by id or part of its title.',
      parameters: {
        type: 'object',
        properties: {
          task: { type: 'string', description: "Task id (e.g. '12') or part of the task title." },
          done: { type: 'boolean', description: 'true = task done, false = task pending.' },
        },
        required: ['task', 'done'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_task',
      description:
        'Permanently delete a task. ONLY call this after Uzair has explicitly confirmed the deletion in a later message.',
      parameters: {
        type: 'object',
        properties: {
          task: { type: 'string', description: "Task id (e.g. '12') or part of the task title." },
        },
        required: ['task'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_ravaluxe_stats',
      description:
        'Get live stats for ravaluxe.com: today (or yesterday) visitor count from Google Analytics 4 and order count from WooCommerce. Use this whenever Uzair asks about ravaluxe.com visitors, traffic, orders or sales.',
      parameters: {
        type: 'object',
        properties: {
          period: {
            type: 'string',
            enum: ['today', 'yesterday'],
            description: 'Day to report. Defaults to today (Asia/Karachi time).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_section',
      description: 'Open a section/page of the Aashi app for Uzair after replying.',
      parameters: {
        type: 'object',
        properties: {
          section: {
            type: 'string',
            enum: Object.keys(SECTION_PATHS),
            description: 'Which section to open.',
          },
        },
        required: ['section'],
      },
    },
  },
];

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseArguments(raw: string): Record<string, unknown> {
  if (!raw || raw.trim() === '') return {};
  try {
    return asRecord(JSON.parse(raw));
  } catch {
    return {};
  }
}

function textArg(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  return typeof value === 'string' ? value.trim() : '';
}

function boolArg(args: Record<string, unknown>, key: string): boolean | null {
  const value = args[key];
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return null;
}

function taskSummary(task: Task) {
  return { id: task.id, title: task.title, done: task.done };
}

type FindTaskResult =
  | { ok: true; task: Task }
  | { ok: false; error: string; tasks?: { id: number; title: string; done: boolean }[] };

async function findTask(ref: string): Promise<FindTaskResult> {
  const clean = ref.trim();
  if (!clean) {
    return { ok: false, error: 'Task ka naam ya id batayein.' };
  }

  const tasks = await getTasks();

  if (/^\d+$/.test(clean)) {
    const byId = tasks.find((task) => task.id === Number(clean));
    if (byId) return { ok: true, task: byId };
    return {
      ok: false,
      error: `Task #${clean} nahi mila.`,
      tasks: tasks.slice(0, 10).map(taskSummary),
    };
  }

  const query = clean.toLowerCase();
  const exact = tasks.find((task) => task.title.trim().toLowerCase() === query);
  if (exact) return { ok: true, task: exact };

  const matches = tasks.filter((task) => task.title.toLowerCase().includes(query));
  if (matches.length === 1) return { ok: true, task: matches[0] };
  if (matches.length > 1) {
    return {
      ok: false,
      error: 'Ek se zyada tasks is naam se match hue. Poora naam ya task id batayein.',
      tasks: matches.slice(0, 8).map(taskSummary),
    };
  }

  return {
    ok: false,
    error: `"${clean}" naam ka koi task nahi mila.`,
    tasks: tasks.slice(0, 10).map(taskSummary),
  };
}

const DELETE_WORD_RE = /(delete|remove|hata|mita|ختم|ڈیلیٹ|ڈلیٹ|ہٹا|مٹا|حذف)/i;
const QUESTION_RE = /(\?|؟|\bkya\b|\bconfirm\b|\bpakka\b|\byaqeen\b|کیا|تصدیق|پکا|یقین)/i;
const AFFIRMATIVE_RE =
  /(\bhaan?\b|\bhan\b|\bjee?\b|\byes\b|\byeah\b|\byep\b|\bbilkul\b|\btheek\b|\bthik\b|\bok(ay)?\b|\bconfirm\b|\bpakka\b|ہاں|جی|بلکل|بالکل|ٹھیک|پکا|یقین)/i;
const NEGATIVE_RE =
  /(\bnahi+n?\b|\bnahin\b|\bna\b|\bno\b|\bmat\b|\bcancel\b|\brehne\s+do\b|\bruko\b|نہیں|نہ|مت|کینسل|رہنے\s*دو)/i;

function hasDeleteConfirmation(history: ToolContext['history']): boolean {
  if (history.length < 2) return false;
  const last = history[history.length - 1];
  const previous = history[history.length - 2];
  if (last.role !== 'user' || previous.role !== 'assistant') return false;

  const question = previous.content;
  const answer = last.content;
  if (!DELETE_WORD_RE.test(question) || !QUESTION_RE.test(question)) return false;
  if (NEGATIVE_RE.test(answer)) return false;
  if (AFFIRMATIVE_RE.test(answer)) return true;

  return (
    DELETE_WORD_RE.test(answer) &&
    /(kar\s*do|kar\s*den|kardo|hata\s*do|delete|ہٹا\s*دو|کر\s*دو)/i.test(answer)
  );
}

async function runTaskOperation<T>(operation: () => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    return await operation();
  } catch (error) {
    console.error('Aashi task tool failed:', error instanceof Error ? error.message : 'unknown error');
    return { ok: false, error: DB_ERROR };
  }
}

function normalizeSection(value: string): SectionKey | null {
  const key = value.trim().toLowerCase().replace(/\s+/g, '-');
  return key in SECTION_PATHS ? (key as SectionKey) : null;
}

export async function executeTool(
  name: string,
  rawArguments: string,
  context: ToolContext = { history: [] },
): Promise<ToolExecution> {
  const args = parseArguments(rawArguments);

  switch (name) {
    case 'get_weather': {
      const result = await getWeather(textArg(args, 'city') || undefined);
      return { result };
    }

    case 'web_search': {
      const result = await webSearch(textArg(args, 'query'));
      return { result };
    }

    case 'list_tasks': {
      const result = await runTaskOperation(async () => {
        const filter = textArg(args, 'filter').toLowerCase();
        const tasks = await getTasks();
        const filtered =
          filter === 'pending'
            ? tasks.filter((task) => !task.done)
            : filter === 'done'
              ? tasks.filter((task) => task.done)
              : tasks;
        return {
          ok: true,
          filter: filter === 'pending' || filter === 'done' ? filter : 'all',
          count: filtered.length,
          tasks: filtered.slice(0, 100).map(taskSummary),
        };
      });
      return { result };
    }

    case 'add_task': {
      const result = await runTaskOperation(async () => {
        const title = textArg(args, 'title');
        if (!title) return { ok: false, error: 'Task ka naam khali nahi ho sakta.' };
        if (title.length > 300) return { ok: false, error: 'Task ka naam bohat lamba hai.' };
        const task = await addTask(title);
        return { ok: true, message: 'Task add ho gaya.', task: taskSummary(task) };
      });
      return { result };
    }

    case 'update_task': {
      const result = await runTaskOperation(async () => {
        const newTitle = textArg(args, 'title');
        if (!newTitle) return { ok: false, error: 'Naya task naam khali nahi ho sakta.' };
        if (newTitle.length > 300) return { ok: false, error: 'Task ka naam bohat lamba hai.' };

        const found = await findTask(textArg(args, 'task'));
        if (!found.ok) return found;

        const task = await updateTaskTitle(found.task.id, newTitle);
        return { ok: true, message: 'Task update ho gaya.', task: taskSummary(task) };
      });
      return { result };
    }

    case 'set_task_done': {
      const result = await runTaskOperation(async () => {
        const done = boolArg(args, 'done');
        if (done === null) return { ok: false, error: 'done true ya false hona chahiye.' };

        const found = await findTask(textArg(args, 'task'));
        if (!found.ok) return found;

        const task = await setTaskDone(found.task.id, done);
        return {
          ok: true,
          message: done ? 'Task done mark ho gaya.' : 'Task wapas pending kar diya.',
          task: taskSummary(task),
        };
      });
      return { result };
    }

    case 'delete_task': {
      const result = await runTaskOperation(async () => {
        const found = await findTask(textArg(args, 'task'));
        if (!found.ok) return found;

        if (!hasDeleteConfirmation(context.history)) {
          return {
            ok: false,
            needs_confirmation: true,
            error: `Delete abhi nahi kiya. Pehle Uzair se confirmation lein: "Kya main \\"${found.task.title}\\" task pakka delete kar doon?" Unke agle message mein haan aane par hi delete_task call karein.`,
          };
        }

        await deleteTask(found.task.id);
        return { ok: true, message: 'Task delete ho gaya.', deleted: taskSummary(found.task) };
      });
      return { result };
    }

    case 'get_ravaluxe_stats': {
      const periodArg = textArg(args, 'period').toLowerCase();
      const period: StatPeriod = periodArg === 'yesterday' ? 'yesterday' : 'today';
      const result = await getRavaluxeStats(period);
      return { result };
    }

    case 'open_section': {
      const section = normalizeSection(textArg(args, 'section'));
      if (!section) {
        return {
          result: {
            ok: false,
            error: `Section nahi mila. Ye sections mojood hain: ${Object.keys(SECTION_PATHS).join(', ')}.`,
          },
        };
      }
      const href = SECTION_PATHS[section];
      return {
        result: { ok: true, section, message: `${section} section khol rahe hain.` },
        action: { type: 'navigate', href },
      };
    }

    default:
      return { result: { ok: false, error: `Unknown tool: ${name}` } };
  }
}
