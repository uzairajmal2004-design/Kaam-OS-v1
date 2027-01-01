import {
  DB_ERROR,
  addTask,
  deleteTask,
  getTasks,
  setTaskDone,
  updateTaskTitle,
  type Task,
} from '@/lib/tasks';
import {
  MEMORY_DB_ERROR,
  MEMORY_SETUP_ERROR,
  SetupRequiredError,
  addMemory,
  addReminder,
  deleteMemory,
  formatPktDateTime,
  getMemories,
  getPendingReminders,
  getPktNowIso,
  getReminders,
  memoryFriendlyError,
  memorySummary,
  parsePktDateTime,
  reminderSummary,
  searchMemories,
  setReminderStatus,
  type Memory,
  type Reminder,
} from '@/lib/memory';
import { getRavaluxeStats, type StatPeriod } from './ravaluxe';
import {
  addOrderFollowupTool,
  addSheetOrderTool,
  bookPostexParcelTool,
  getPostExStatusTool,
  searchSheetOrdersTool,
  trackParcelTool,
  updateSheetOrderTool,
} from './order-tools';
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
  memories: '/memories',
  reminders: '/memories',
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
      name: 'save_memory',
      description:
        "Save an important fact, order detail, research summary or instruction in Uzair's long-term memory so it can be recalled later. Call this whenever Uzair asks to save or remember something ('save karo', 'yaad rakho'), or asks you to research something and save it. Never save OTPs, passwords, PINs, card or bank details.",
      parameters: {
        type: 'object',
        properties: {
          content: {
            type: 'string',
            description:
              'The fact to remember, self-contained and clear. For research, include a concise summary plus source names/URLs.',
          },
          category: {
            type: 'string',
            description: 'Optional short category, e.g. order, business, research, personal, idea, other.',
          },
        },
        required: ['content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_memories',
      description:
        "Search Uzair's saved long-term memories. Use this before answering anything he may have asked you to remember (orders, clients, notes, research). Leave query empty to list the most recent memories.",
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Keywords to search for, e.g. "PostEx order".' },
          limit: { type: 'integer', description: 'Maximum memories to return (1-50). Defaults to 20.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_memory',
      description:
        'Permanently delete a saved memory. ONLY call this after Uzair has explicitly confirmed the deletion in a later message.',
      parameters: {
        type: 'object',
        properties: {
          memory: { type: 'string', description: "Memory id (e.g. '4') or part of the saved text." },
        },
        required: ['memory'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_reminder',
      description:
        "Create a one-time reminder that notifies Uzair at a specific time. Use for 'yaad dilana' requests that include a time. Always compute due_at from CURRENT CONTEXT in Pakistan time and include the +05:00 offset, e.g. 2026-12-27T17:00:00+05:00.",
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'What to remind about, preserving Uzair\'s wording, e.g. "PostEx par book karna hai".',
          },
          due_at: {
            type: 'string',
            description: 'Exact date-time in ISO 8601 with +05:00, e.g. 2026-12-27T17:00:00+05:00.',
          },
          speech_text: {
            type: 'string',
            description:
              'Short natural reminder sentence Aashi will speak, in Urdu script, e.g. "عزیر، یاد ہے آپ نے پانچ بجے پوست ایکس پر کتاب کرنا تھا۔"',
          },
        },
        required: ['title', 'due_at'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_reminders',
      description:
        "List Uzair's reminders with their due times. Use this before saying there are no reminders. Defaults to pending reminders.",
      parameters: {
        type: 'object',
        properties: {
          filter: {
            type: 'string',
            enum: ['pending', 'all', 'done', 'cancelled'],
            description: 'Which reminders to list. Defaults to pending.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_reminder',
      description:
        'Mark a pending reminder as done or cancelled. Identify it by id or part of its title.',
      parameters: {
        type: 'object',
        properties: {
          reminder: { type: 'string', description: "Reminder id (e.g. '3') or part of the reminder title." },
          status: {
            type: 'string',
            enum: ['done', 'cancelled'],
            description: 'done = completed, cancelled = cancelled.',
          },
        },
        required: ['reminder', 'status'],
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
      name: 'search_sheet_orders',
      description:
        "Search Uzair's Google Sheet order ledger for customers, orders, products, phones, PostEx tracking numbers, delivery status, payments and profit. Use for any order/customer/parcel lookup. The sheet has NO order date column, so latest rows are not necessarily today's orders. Leave query empty for latest rows; use status to filter.",
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description:
              'Customer name, product keyword, phone number, tracking number, or sheet row number. Leave empty to list latest orders.',
          },
          status: {
            type: 'string',
            enum: ['all', 'delivered', 'undelivered', 'returned', 'pending'],
            description: 'Optional status filter. Defaults to all.',
          },
          limit: {
            type: 'integer',
            description: 'Maximum orders to return (1-30). Defaults to 8.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_sheet_order',
      description:
        "Add a new order row to Uzair's Google Sheet. Use only when Uzair explicitly asks to add/save a new order. Required: customer, product, phone, and price (sale/COD). Do not invent missing values; ask Uzair. If the tool returns needs_setup, do not claim the order was saved.",
      parameters: {
        type: 'object',
        properties: {
          customer: { type: 'string', description: 'Customer full name.' },
          product: { type: 'string', description: 'Product name/details.' },
          phone: { type: 'string', description: 'Customer phone, e.g. 03001234567 or 3001234567.' },
          price: { type: 'number', description: 'Sale price / COD amount (column B).' },
          delivery: { type: 'number', description: 'Delivery charges (column C). Defaults to 0 if not given.' },
          extra: { type: 'number', description: 'Extra deduction/discount (column I). Defaults to 0.' },
          cost: { type: 'number', description: 'Product cost (column K), if known.' },
          status: { type: 'string', description: 'Delivery status, e.g. UNDELIVED or DELIVERED. Defaults to UNDELIVED.' },
          tracking: { type: 'string', description: 'PostEx tracking number, if any.' },
          note: { type: 'string', description: 'Return/courier note (column F), if any.' },
          aashi_note: { type: 'string', description: 'Optional note for the Aashi Note column (R).' },
          city: { type: 'string', description: 'Customer city (column S), if known.' },
          address: { type: 'string', description: 'Customer complete delivery address (column T), if known.' },
        },
        required: ['customer', 'product', 'phone', 'price'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_sheet_order',
      description:
        "Update an existing order in Uzair's Google Sheet after Uzair explicitly asks. Identify the order by sheet row, tracking number, phone or customer name. Only allowed order columns can be changed; deletion is not possible. If multiple orders match, ask Uzair which row. Change status, tracking, price or cost only on explicit request.",
      parameters: {
        type: 'object',
        properties: {
          order: {
            type: 'string',
            description: 'Order reference: sheet row number, tracking number, phone, or customer name.',
          },
          customer: { type: 'string', description: 'New customer name.' },
          product: { type: 'string', description: 'New product.' },
          phone: { type: 'string', description: 'New customer phone.' },
          price: { type: 'number', description: 'New sale/COD price.' },
          delivery: { type: 'number', description: 'New delivery charges.' },
          extra: { type: 'number', description: 'New extra deduction.' },
          cost: { type: 'number', description: 'New cost.' },
          status: {
            type: 'string',
            description: 'New status, e.g. DELIVERED, UNDELIVED, RETURNED, CANCELLED.',
          },
          tracking: { type: 'string', description: 'New PostEx tracking number.' },
          note: { type: 'string', description: 'New return/courier note.' },
          aashi_note: { type: 'string', description: 'New Aashi note.' },
          city: { type: 'string', description: 'New city.' },
          address: { type: 'string', description: 'New delivery address.' },
        },
        required: ['order'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_order_followup',
      description:
        "Set a native timed reminder for Uzair to follow up on an order/customer, and log it in the Google Sheet 'Aashi Follow-ups' tab and the order's Aashi Note. Use for order follow-up reminders. Aashi only reminds Uzair; it never contacts the customer. Defaults to 24 hours from now if no time is given. If the sheet write setup is pending, the reminder is still created; report sheet_logged false honestly.",
      parameters: {
        type: 'object',
        properties: {
          order: {
            type: 'string',
            description: 'Order reference (row, tracking, phone, or customer name) when available.',
          },
          customer: { type: 'string', description: 'Customer name if no order reference is available.' },
          hours_from_now: {
            type: 'number',
            description: 'Hours from now for the follow-up (e.g. 24 for kal, 48 for 2 din). Defaults to 24.',
          },
          due_at: {
            type: 'string',
            description: 'Exact follow-up time in ISO 8601 with +05:00, e.g. 2027-01-02T11:00:00+05:00. Use instead of hours_from_now when user gives a specific time.',
          },
          note: { type: 'string', description: 'What to follow up about, e.g. "Confirm delivery / ask about return".' },
          speech_text: {
            type: 'string',
            description: 'Short natural reminder sentence Aashi will speak, in Urdu script.',
          },
        },
        required: ['note'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_postex_status',
      description:
        'Check live PostEx API connection and pickup address availability. Use this whenever Uzair asks whether PostEx is connected or before claiming it is not available. Never say PostEx is not connected without checking.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'track_parcel',
      description:
        "Track a PostEx parcel live by tracking number or by a Google Sheet order reference (row/tracking/customer/phone). Read-only: it does not change the order or Google Sheet status. Use for 'parcel kahan hai', 'tracking check karo', or delivery status questions.",
      parameters: {
        type: 'object',
        properties: {
          tracking_number: { type: 'string', description: 'PostEx tracking number, if known.' },
          order: {
            type: 'string',
            description: 'Google Sheet order reference (row, phone, tracking, or customer name) to look up its tracking number.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'book_postex_parcel',
      description:
        "Book a PostEx shipment for an existing Google Sheet order. Only for orders with no tracking number that are not delivered, returned or cancelled. Collect any missing required details from Uzair first (city, complete delivery address, valid phone, COD/sale price, pieces). This tool refuses booking unless Uzair explicitly confirmed in the immediately preceding message after your confirmation question mentioning PostEx and the customer/row. On success it saves the tracking number and city/address to the sheet. If it returns needs_confirmation, ask Uzair the exact confirmation question and wait; after he says yes, call again with the same details. If a booking call errors or times out, do not retry blindly; ask Uzair to check the PostEx portal first.",
      parameters: {
        type: 'object',
        properties: {
          order: {
            type: 'string',
            description: 'Google Sheet order reference (row number, tracking, phone, or customer name).',
          },
          city: { type: 'string', description: 'Delivery city (optional if already saved on the sheet).' },
          address: { type: 'string', description: 'Complete delivery address (optional if saved).' },
          phone: { type: 'string', description: 'Customer phone in 03xxxxxxxxx format (optional if sheet phone is valid).' },
          cod_amount: { type: 'number', description: 'COD amount (optional; defaults to sheet sale price).' },
          pieces: { type: 'integer', description: 'Number of pieces. Defaults to 1.' },
          customer_name: { type: 'string', description: 'Customer name if different from sheet.' },
          order_detail: { type: 'string', description: 'Item description for PostEx; defaults to sheet product.' },
          pickup_address_code: { type: 'string', description: 'PostEx pickup address code if multiple pickups exist.' },
          order_ref_number: { type: 'string', description: 'PostEx order reference, defaults to SHEET-R<row>.' },
        },
        required: ['order'],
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

type MemoryToolFailure = { ok: false; error: string; needs_setup?: boolean };

async function runMemoryOperation<T>(
  operation: () => Promise<T>,
): Promise<T | MemoryToolFailure> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof SetupRequiredError) {
      return { ok: false, error: MEMORY_SETUP_ERROR, needs_setup: true };
    }
    console.error(
      'Aashi memory tool failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return { ok: false, error: error instanceof Error && error.name === 'ValidationError' ? error.message : MEMORY_DB_ERROR };
  }
}

function memoryPreview(memory: Memory) {
  return {
    id: memory.id,
    content: memory.content.length > 240 ? `${memory.content.slice(0, 240)}…` : memory.content,
    category: memory.category,
  };
}

type FindMemoryResult =
  | { ok: true; memory: Memory }
  | { ok: false; error: string; memories?: ReturnType<typeof memoryPreview>[] };

async function findMemory(ref: string): Promise<FindMemoryResult> {
  const clean = ref.trim();
  if (!clean) return { ok: false, error: 'Memory ka id ya uski baat batayein.' };

  const memories = await getMemories(500);

  if (/^\d+$/.test(clean)) {
    const byId = memories.find((memory) => memory.id === Number(clean));
    if (byId) return { ok: true, memory: byId };
    return {
      ok: false,
      error: `Memory #${clean} nahi mili.`,
      memories: memories.slice(0, 10).map(memoryPreview),
    };
  }

  const query = clean.toLowerCase();
  const exact = memories.find((memory) => memory.content.trim().toLowerCase() === query);
  if (exact) return { ok: true, memory: exact };

  const matches = memories.filter((memory) => memory.content.toLowerCase().includes(query));
  if (matches.length === 1) return { ok: true, memory: matches[0] };
  if (matches.length > 1) {
    return {
      ok: false,
      error: 'Ek se zyada memories is se match hui hain. Poori baat ya memory id batayein.',
      memories: matches.slice(0, 8).map(memoryPreview),
    };
  }

  return {
    ok: false,
    error: `"${clean}" wali koi memory nahi mili.`,
    memories: memories.slice(0, 10).map(memoryPreview),
  };
}

type FindReminderResult =
  | { ok: true; reminder: Reminder }
  | { ok: false; error: string; reminders?: ReturnType<typeof reminderSummary>[] };

async function findPendingReminder(ref: string): Promise<FindReminderResult> {
  const clean = ref.trim();
  if (!clean) return { ok: false, error: 'Reminder ka id ya uska naam batayein.' };

  const reminders = await getPendingReminders(300);

  if (/^\d+$/.test(clean)) {
    const byId = reminders.find((reminder) => reminder.id === Number(clean));
    if (byId) return { ok: true, reminder: byId };
    return {
      ok: false,
      error: `Pending reminder #${clean} nahi mila.`,
      reminders: reminders.slice(0, 10).map(reminderSummary),
    };
  }

  const query = clean.toLowerCase();
  const exact = reminders.find((reminder) => reminder.title.trim().toLowerCase() === query);
  if (exact) return { ok: true, reminder: exact };

  const matches = reminders.filter((reminder) => reminder.title.toLowerCase().includes(query));
  if (matches.length === 1) return { ok: true, reminder: matches[0] };
  if (matches.length > 1) {
    return {
      ok: false,
      error: 'Ek se zyada reminders is naam se match hue. Poora naam ya reminder id batayein.',
      reminders: matches.slice(0, 8).map(reminderSummary),
    };
  }

  return {
    ok: false,
    error: `"${clean}" naam ka koi pending reminder nahi mila.`,
    reminders: reminders.slice(0, 10).map(reminderSummary),
  };
}

function integerArg(args: Record<string, unknown>, key: string, fallback: number): number {
  const value = args[key];
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.floor(parsed), 1), 50);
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

    case 'save_memory': {
      const result = await runMemoryOperation(async () => {
        const memory = await addMemory(textArg(args, 'content'), textArg(args, 'category') || null);
        return { ok: true, message: 'Memory save ho gayi.', memory: memorySummary(memory) };
      });
      return { result };
    }

    case 'search_memories': {
      const result = await runMemoryOperation(async () => {
        const query = textArg(args, 'query');
        const limit = integerArg(args, 'limit', 20);
        const memories = await searchMemories(query, limit);
        return {
          ok: true,
          query,
          count: memories.length,
          memories: memories.map(memorySummary),
        };
      });
      return { result };
    }

    case 'delete_memory': {
      const result = await runMemoryOperation(async () => {
        const found = await findMemory(textArg(args, 'memory'));
        if (!found.ok) return found;

        if (!hasDeleteConfirmation(context.history)) {
          const preview =
            found.memory.content.length > 160
              ? `${found.memory.content.slice(0, 160)}…`
              : found.memory.content;
          return {
            ok: false,
            needs_confirmation: true,
            error: `Delete abhi nahi kiya. Pehle Uzair se confirmation lein: "Kya main yeh memory pakka delete kar doon: \\"${preview}\\"?" Unke agle message mein haan aane par hi delete_memory call karein.`,
          };
        }

        await deleteMemory(found.memory.id);
        return {
          ok: true,
          message: 'Memory delete ho gayi.',
          deleted: memorySummary(found.memory),
        };
      });
      return { result };
    }

    case 'add_reminder': {
      const result = await runMemoryOperation(async () => {
        const title = textArg(args, 'title');
        const dueRaw = textArg(args, 'due_at') || textArg(args, 'dueAt');
        const parsed = parsePktDateTime(dueRaw);
        if (!parsed) {
          return {
            ok: false,
            error:
              'due_at theek nahi hai. ISO format mein +05:00 ke sath bhejein, jaise 2026-12-27T17:00:00+05:00.',
          };
        }

        const now = Date.now();
        if (parsed.getTime() < now - 2 * 60 * 1000) {
          return {
            ok: false,
            error: `Reminder ka waqt guzar chuka hai (${formatPktDateTime(parsed)} PKT). Abhi ka waqt ${formatPktDateTime(new Date(now))} PKT hai; naya waqt batayein.`,
          };
        }

        const finalDue =
          parsed.getTime() <= now ? new Date(now + 10000).toISOString() : parsed.toISOString();
        const reminder = await addReminder({
          title,
          dueAt: finalDue,
          speechText: textArg(args, 'speech_text') || textArg(args, 'speechText') || null,
        });
        return {
          ok: true,
          message: 'Reminder set ho gaya.',
          reminder: reminderSummary(reminder),
        };
      });
      return { result };
    }

    case 'list_reminders': {
      const result = await runMemoryOperation(async () => {
        const filter = textArg(args, 'filter').toLowerCase();
        let reminders: Reminder[];
        if (filter === 'pending' || !filter) {
          reminders = await getPendingReminders(200);
        } else {
          const all = await getReminders(500);
          reminders =
            filter === 'all' ? all : all.filter((reminder) => reminder.status === filter);
        }
        return {
          ok: true,
          filter: filter || 'pending',
          count: reminders.length,
          current_time_pkt: getPktNowIso(),
          reminders: reminders.slice(0, 100).map(reminderSummary),
        };
      });
      return { result };
    }

    case 'update_reminder': {
      const result = await runMemoryOperation(async () => {
        const status = textArg(args, 'status').toLowerCase();
        if (status !== 'done' && status !== 'cancelled') {
          return { ok: false, error: 'status sirf done ya cancelled ho sakta hai.' };
        }

        const found = await findPendingReminder(textArg(args, 'reminder'));
        if (!found.ok) return found;

        const updated = await setReminderStatus(found.reminder.id, status);
        return {
          ok: true,
          message: status === 'done' ? 'Reminder done mark ho gaya.' : 'Reminder cancel ho gaya.',
          reminder: updated.reminder ? reminderSummary(updated.reminder) : null,
        };
      });
      return { result };
    }

    case 'get_ravaluxe_stats': {
      const periodArg = textArg(args, 'period').toLowerCase();
      const period: StatPeriod = periodArg === 'yesterday' ? 'yesterday' : 'today';
      const result = await getRavaluxeStats(period);
      return { result };
    }

    case 'search_sheet_orders': {
      return { result: await searchSheetOrdersTool(args) };
    }

    case 'add_sheet_order': {
      return { result: await addSheetOrderTool(args) };
    }

    case 'update_sheet_order': {
      return { result: await updateSheetOrderTool(args) };
    }

    case 'add_order_followup': {
      return { result: await addOrderFollowupTool(args) };
    }

    case 'get_postex_status': {
      return { result: await getPostExStatusTool() };
    }

    case 'track_parcel': {
      return { result: await trackParcelTool(args) };
    }

    case 'book_postex_parcel': {
      return { result: await bookPostexParcelTool(args, context.history) };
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
