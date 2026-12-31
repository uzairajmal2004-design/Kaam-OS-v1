'use client';

import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  IconAlert,
  IconBell,
  IconCalendar,
  IconCheck,
  IconClipboard,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconSettings,
  IconShield,
  IconSparkles,
} from '@/components/Icons';
import {
  REMINDER_CATEGORIES,
  REMINDER_CATEGORY_LABELS,
  type ReminderCategory,
} from '@/lib/ravaluxe/constants';
import {
  formatPktDateTime,
  formatRs,
  isoToPktDateTimeInput,
  reminderIsOverdue,
} from '@/lib/ravaluxe/calculations';
import type { RavaluxeReminder, RavaluxeSettings } from '@/lib/ravaluxe/types';
import {
  Badge,
  DeleteButton,
  EmptyState,
  Field,
  InfoNote,
  Modal,
  RlInput,
  RlSelect,
  RlTextarea,
  useRavaluxe,
} from './shared';

const PACKING_FIELDS = [
  { key: 'packing_box', label: 'Box' },
  { key: 'packing_sticker', label: 'Sticker' },
  { key: 'packing_bag', label: 'Bag' },
  { key: 'packing_bubble', label: 'Bubble wrap' },
  { key: 'packing_flyer', label: 'Flyer' },
  { key: 'packing_print', label: 'Print' },
  { key: 'packing_tape', label: 'Tape' },
] as const;

type PackingKey = (typeof PACKING_FIELDS)[number]['key'];
type SettingsFormState = { markup_percent: string; default_courier: string } & Record<PackingKey, string>;

function formFromSettings(settings: RavaluxeSettings): SettingsFormState {
  return {
    markup_percent: String(settings.markup_percent ?? 40),
    default_courier: settings.default_courier ?? '',
    packing_box: String(settings.packing_box ?? 0),
    packing_sticker: String(settings.packing_sticker ?? 0),
    packing_bag: String(settings.packing_bag ?? 0),
    packing_bubble: String(settings.packing_bubble ?? 0),
    packing_flyer: String(settings.packing_flyer ?? 0),
    packing_print: String(settings.packing_print ?? 0),
    packing_tape: String(settings.packing_tape ?? 0),
  };
}

const REMINDER_STATUS_LABELS: Record<RavaluxeReminder['status'], string> = {
  pending: 'Pending',
  done: 'Done',
  cancelled: 'Cancelled',
};

const REMINDER_STATUS_TONES: Record<RavaluxeReminder['status'], 'amber' | 'emerald' | 'slate'> = {
  pending: 'amber',
  done: 'emerald',
  cancelled: 'slate',
};

function defaultReminderDue(): string {
  return isoToPktDateTimeInput(new Date(Date.now() + 60 * 60 * 1000).toISOString());
}

type IntegrationKey = 'ai' | 'storage' | 'woocommerce' | 'postex' | 'publer' | 'social' | 'ads' | 'imageAi';

type IntegrationCheck = {
  configured?: boolean;
  connected?: boolean;
  mode?: string;
  message?: string;
  site_url?: string | null;
};

type IntegrationStatusData = Partial<Record<IntegrationKey, IntegrationCheck>>;

type IntegrationStatusResponse = {
  ok?: boolean;
  data?: IntegrationStatusData;
  error?: string;
};

const INTEGRATION_META: { key: IntegrationKey; label: string; note: string }[] = [
  { key: 'ai', label: 'AI content', note: 'Draft generation (approval aap karte hain)' },
  { key: 'storage', label: 'Supabase Storage', note: 'Private photos/videos bucket' },
  { key: 'woocommerce', label: 'WooCommerce', note: 'Official REST API — draft aur publish' },
  { key: 'postex', label: 'PostEx', note: 'Official API — confirm par booking, read-only tracking' },
  { key: 'publer', label: 'Publer', note: 'Social scheduling manual' },
  { key: 'social', label: 'Social / marketplaces', note: 'Instagram, Facebook, TikTok, Daraz, OLX' },
  { key: 'ads', label: 'Meta Ads / Google Ads', note: 'Spend aur campaigns manual' },
  { key: 'imageAi', label: 'AI image generation', note: 'Fal.ai / OpenAI image generate/edit — approve aap karte hain' },
];

const EXPORT_LINKS = [
  { label: 'Orders CSV', href: '/api/ravaluxe/export?format=csv&type=orders' },
  { label: 'Products CSV', href: '/api/ravaluxe/export?format=csv&type=products' },
  { label: 'Stock CSV', href: '/api/ravaluxe/export?format=csv&type=stock' },
  { label: 'Customers CSV', href: '/api/ravaluxe/export?format=csv&type=customers' },
  { label: 'Sales CSV (is mahina)', href: '/api/ravaluxe/export?format=csv&type=sales' },
  { label: 'Purchases CSV', href: '/api/ravaluxe/export?format=csv&type=purchases' },
  { label: 'Ads CSV (is mahina)', href: '/api/ravaluxe/export?format=csv&type=ads' },
];

function integrationBadge(check: IntegrationCheck | undefined): { tone: 'emerald' | 'amber' | 'rose' | 'slate' | 'neutral'; label: string } {
  if (!check) return { tone: 'neutral', label: 'Status nahi' };
  if (check.connected) return { tone: 'emerald', label: 'Connected' };
  if (check.configured) return { tone: 'amber', label: 'Configured, check failed' };
  if (check.mode === 'manual') return { tone: 'slate', label: 'Manual' };
  return { tone: 'rose', label: 'Not connected' };
}

export default function SettingsTab() {
  const { data, runAction, busyAction } = useRavaluxe();
  const [form, setForm] = useState<SettingsFormState>(() => formFromSettings(data.settings));
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const savingSettings = busyAction === 'save_settings';

  function updateForm<K extends keyof SettingsFormState>(key: K, value: SettingsFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const packingTotal = PACKING_FIELDS.reduce((sum, field) => sum + (Number(form[field.key]) || 0), 0);
  const markupPercent = Number(form.markup_percent);
  const samplePrice =
    Number.isFinite(markupPercent) && markupPercent >= 0 ? Math.round(1000 * (1 + markupPercent / 100)) : null;

  async function saveSettings() {
    setSettingsError(null);
    if (form.markup_percent.trim() === '' || !Number.isFinite(Number(form.markup_percent)) || Number(form.markup_percent) < 0) {
      setSettingsError('Markup percent 0 ya us se zyada likhein.');
      return;
    }
    for (const field of PACKING_FIELDS) {
      const value = Number(form[field.key]);
      if (form[field.key].trim() === '' || !Number.isFinite(value) || value < 0) {
        setSettingsError(`${field.label} ki cost 0 ya us se zyada likhein.`);
        return;
      }
    }
    const result = await runAction('save_settings', {
      markup_percent: form.markup_percent,
      default_courier: form.default_courier.trim(),
      packing_box: form.packing_box,
      packing_sticker: form.packing_sticker,
      packing_bag: form.packing_bag,
      packing_bubble: form.packing_bubble,
      packing_flyer: form.packing_flyer,
      packing_print: form.packing_print,
      packing_tape: form.packing_tape,
    });
    if (!result.ok) setSettingsError(result.error);
  }

  return (
    <div className="rl-tab-stack">
      <div className="rl-section-head">
        <div>
          <h2>Settings aur integrations</h2>
          <p className="rl-muted">Packing cost, markup, reminders, integration status, backup aur activity log.</p>
        </div>
      </div>

      <section className="rl-panel">
        <div className="rl-panel-head">
          <div>
            <h3><IconSettings /> Packing aur pricing settings</h3>
            <p className="rl-muted">Ye settings sirf naye orders par apply hongi. Purane orders ka packing snapshot badalta nahi.</p>
          </div>
        </div>
        {settingsError ? (
          <div className="rl-form-error">
            <IconAlert />
            <span>{settingsError}</span>
          </div>
        ) : null}
        <div className="rl-grid rl-grid-2">
          <Field label="Markup percent (%)" required hint={`Suggested price = landed cost × (1 + ${Number.isFinite(markupPercent) ? markupPercent : 0} ÷ 100). Rs 1000 cost par suggested ≈ ${samplePrice !== null ? formatRs(samplePrice) : '—'}. Ye net profit nahi, sirf guidance hai.`}>
            <RlInput
              type="number"
              min={0}
              max={1000}
              step="0.01"
              value={form.markup_percent}
              onChange={(event) => updateForm('markup_percent', event.target.value)}
            />
          </Field>
          <Field label="Default courier" hint="Order form mein prefill hoga; har order par change ho sakta hai.">
            <RlInput
              value={form.default_courier}
              onChange={(event) => updateForm('default_courier', event.target.value)}
              maxLength={120}
              placeholder="Misal: PostEx"
            />
          </Field>
        </div>
        <div className="rl-subhead">
          <h4>Packing cost per order</h4>
          <Badge tone={packingTotal > 0 ? 'sky' : 'slate'}>Total: {formatRs(packingTotal)}</Badge>
        </div>
        <div className="rl-packing-grid">
          {PACKING_FIELDS.map((field) => (
            <Field key={field.key} label={`${field.label} (Rs)`}>
              <RlInput
                type="number"
                min={0}
                step="0.01"
                value={form[field.key]}
                onChange={(event) => updateForm(field.key, event.target.value)}
              />
            </Field>
          ))}
        </div>
        <div className="rl-form-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(formFromSettings(data.settings))} disabled={savingSettings}>
            Saved values wapas laayein
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveSettings()} disabled={savingSettings}>
            {savingSettings ? <span className="spinner" /> : null}
            Settings save karein
          </button>
        </div>
      </section>

      <RemindersSection />

      <IntegrationsSection data={data} />

      <section className="rl-panel">
        <div className="rl-panel-head">
          <div>
            <h3><IconShield /> Backup, export aur restore</h3>
            <p className="rl-muted">Backup JSON mein Ravaluxe database ka saara data aur settings aata hai; media files alag hoti hain.</p>
          </div>
        </div>
        <div className="rl-backup-actions">
          <a className="btn btn-primary btn-sm" href="/api/ravaluxe/export?format=json" download>
            <IconClipboard />
            Full backup JSON download
          </a>
        </div>
        <div className="rl-export-links">
          {EXPORT_LINKS.map((link) => (
            <a key={link.href} className="rl-chip-link" href={link.href}>
              {link.label}
            </a>
          ))}
        </div>
        <p className="rl-muted rl-small">
          Backup JSON mein suppliers, sourcing, products, trips, purchase items, customers, orders, order items, history, listings, drafts, media records, campaigns, allocations, reminders, activity aur settings shamil hain. Supabase Storage ki asal media files backup JSON ka hissa nahi; unka alag backup rakhna hoga.
        </p>
        <RestorePanel />
      </section>

      <section className="rl-panel">
        <div className="rl-panel-head">
          <div>
            <h3><IconCalendar /> Recent activity</h3>
            <p className="rl-muted">Latest {Math.min(data.activity.length, 60)} actions.</p>
          </div>
        </div>
        {data.activity.length === 0 ? (
          <EmptyState icon={<IconClipboard />} title="Koi activity nahi" text="Orders, products ya settings mein tabdeeli ke baad yahan history dikhegi." />
        ) : (
          <div className="rl-activity-list">
            {[...data.activity]
              .sort((a, b) => b.created_at.localeCompare(a.created_at))
              .slice(0, 60)
              .map((entry) => (
                <div key={entry.id} className="rl-activity-item">
                  <div className="rl-activity-main">
                    <Badge tone="slate">{entry.action}</Badge>
                    <span>{entry.summary}</span>
                  </div>
                  <time>{formatPktDateTime(entry.created_at)}</time>
                </div>
              ))}
          </div>
        )}
      </section>
    </div>
  );
}

function RemindersSection() {
  const { data, runAction, busyAction } = useRavaluxe();
  const [filter, setFilter] = useState<'pending' | 'done' | 'cancelled' | 'all'>('pending');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RavaluxeReminder | null>(null);
  const statusBusy = busyAction === 'set_reminder_status';

  const counts = useMemo(() => {
    return {
      pending: data.reminders.filter((reminder) => reminder.status === 'pending').length,
      done: data.reminders.filter((reminder) => reminder.status === 'done').length,
      cancelled: data.reminders.filter((reminder) => reminder.status === 'cancelled').length,
      all: data.reminders.length,
    };
  }, [data.reminders]);

  const reminders = useMemo(() => {
    const filtered = filter === 'all' ? data.reminders : data.reminders.filter((reminder) => reminder.status === filter);
    return [...filtered].sort((a, b) => {
      const aPending = a.status === 'pending' ? 0 : 1;
      const bPending = b.status === 'pending' ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      if (a.status === 'pending' && b.status === 'pending') return a.due_at.localeCompare(b.due_at);
      return (b.completed_at ?? b.created_at).localeCompare(a.completed_at ?? a.created_at);
    });
  }, [data.reminders, filter]);

  function openNew() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(reminder: RavaluxeReminder) {
    setEditing(reminder);
    setModalOpen(true);
  }

  async function changeStatus(id: string, status: RavaluxeReminder['status']) {
    await runAction('set_reminder_status', { id, status });
  }

  return (
    <section className="rl-panel">
      <div className="rl-panel-head">
        <div>
          <h3><IconBell /> Reminders</h3>
          <p className="rl-muted">Customer reply, supplier check, purchase, packing, PostEx pickup, return ya listing ke reminders.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
          <IconPlus />
          Nayi reminder
        </button>
      </div>

      <div className="rl-preset-buttons">
        {(['pending', 'done', 'cancelled', 'all'] as const).map((key) => (
          <button
            key={key}
            type="button"
            className={`rl-chip-btn ${filter === key ? 'rl-chip-btn-active' : ''}`.trim()}
            onClick={() => setFilter(key)}
          >
            {key === 'all' ? 'Sab' : REMINDER_STATUS_LABELS[key]} ({counts[key]})
          </button>
        ))}
      </div>

      {reminders.length === 0 ? (
        <EmptyState
          icon={<IconBell />}
          title="Is filter mein koi reminder nahi"
          text="Nayi reminder set karein taake koi kaam miss na ho."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
              <IconPlus />
              Nayi reminder
            </button>
          }
        />
      ) : (
        <div className="rl-reminder-list">
          {reminders.map((reminder) => {
            const overdue = reminderIsOverdue(reminder);
            const order = reminder.related_order_id ? data.orders.find((row) => row.id === reminder.related_order_id) : undefined;
            const product = reminder.related_product_id ? data.products.find((row) => row.id === reminder.related_product_id) : undefined;
            return (
              <article key={reminder.id} className={`rl-reminder-item ${overdue ? 'rl-reminder-overdue' : ''}`.trim()}>
                <div className="rl-reminder-head">
                  <div className="rl-chips">
                    <strong>{reminder.title}</strong>
                    <Badge tone={REMINDER_STATUS_TONES[reminder.status]}>{REMINDER_STATUS_LABELS[reminder.status]}</Badge>
                    {overdue ? <Badge tone="rose">Overdue</Badge> : null}
                    <Badge tone="sky">{REMINDER_CATEGORY_LABELS[reminder.category] ?? reminder.category}</Badge>
                  </div>
                  <div className="rl-inline-actions">
                    {reminder.status === 'pending' ? (
                      <>
                        <button type="button" className="btn btn-secondary btn-sm" disabled={statusBusy} onClick={() => void changeStatus(reminder.id, 'done')}>
                          <IconCheck />
                          Done
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={statusBusy} onClick={() => void changeStatus(reminder.id, 'cancelled')}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-secondary btn-sm" disabled={statusBusy} onClick={() => void changeStatus(reminder.id, 'pending')}>
                        <IconRefresh />
                        Reopen
                      </button>
                    )}
                    <button type="button" className="rl-icon-btn" onClick={() => openEdit(reminder)} aria-label="Reminder edit karein" title="Edit">
                      <IconPencil />
                    </button>
                    <DeleteButton
                      title="Reminder delete karein?"
                      message={`"${reminder.title}" permanently delete ho jayega.`}
                      onConfirm={() => runAction('delete_reminder', { id: reminder.id })}
                    />
                  </div>
                </div>
                <div className="rl-reminder-meta">
                  <span><IconCalendar /> Due: {formatPktDateTime(reminder.due_at)}</span>
                  {order ? <span>Order: {order.order_no} — {order.customer_name}</span> : null}
                  {product ? <span>Product: {product.sku} — {product.title}</span> : null}
                  {reminder.completed_at ? <span>Closed: {formatPktDateTime(reminder.completed_at)}</span> : null}
                </div>
                {reminder.notes ? <p className="rl-muted rl-small">{reminder.notes}</p> : null}
              </article>
            );
          })}
        </div>
      )}

      {modalOpen ? (
        <ReminderFormModal
          reminder={editing}
          onClose={() => {
            setModalOpen(false);
            setEditing(null);
          }}
        />
      ) : null}
    </section>
  );
}

function ReminderFormModal({ reminder, onClose }: { reminder: RavaluxeReminder | null; onClose: () => void }) {
  const { data, runAction, busyAction } = useRavaluxe();
  const [form, setForm] = useState({
    title: reminder?.title ?? '',
    category: reminder?.category ?? ('other' as ReminderCategory),
    due_at: reminder ? isoToPktDateTimeInput(reminder.due_at) : defaultReminderDue(),
    related_order_id: reminder?.related_order_id ?? '',
    related_product_id: reminder?.related_product_id ?? '',
    notes: reminder?.notes ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'save_reminder';

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    setError(null);
    if (!form.title.trim()) {
      setError('Reminder ka naam likhein.');
      return;
    }
    if (!form.due_at) {
      setError('Reminder ka date aur waqt chunein.');
      return;
    }
    const result = await runAction('save_reminder', {
      ...(reminder ? { id: reminder.id } : {}),
      title: form.title.trim(),
      category: form.category,
      due_at: form.due_at,
      related_order_id: form.related_order_id || null,
      related_product_id: form.related_product_id || null,
      notes: form.notes.trim(),
    });
    if (result.ok) onClose();
    else setError(result.error);
  }

  const orders = useMemo(() => [...data.orders].sort((a, b) => b.order_date.localeCompare(a.order_date)), [data.orders]);
  const products = useMemo(() => [...data.products].sort((a, b) => a.title.localeCompare(b.title)), [data.products]);

  return (
    <Modal
      title={reminder ? 'Reminder edit karein' : 'Nayi reminder'}
      onClose={onClose}
      size="md"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <span className="spinner" /> : null}
            {reminder ? 'Update karein' : 'Reminder set karein'}
          </button>
        </div>
      }
    >
      {error ? (
        <div className="rl-form-error">
          <IconAlert />
          <span>{error}</span>
        </div>
      ) : null}
      <div className="rl-grid rl-grid-2">
        <Field label="Reminder ka naam" required className="rl-span-2">
          <RlInput value={form.title} onChange={(event) => update('title', event.target.value)} maxLength={300} placeholder="Misal: Ahmed ko advance ke liye follow up" />
        </Field>
        <Field label="Category" required>
          <RlSelect value={form.category} onChange={(event) => update('category', event.target.value as ReminderCategory)}>
            {REMINDER_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {REMINDER_CATEGORY_LABELS[category]}
              </option>
            ))}
          </RlSelect>
        </Field>
        <Field label="Due date aur time (PKT)" required>
          <RlInput type="datetime-local" value={form.due_at} onChange={(event) => update('due_at', event.target.value)} />
        </Field>
        <Field label="Related order (optional)">
          <RlSelect value={form.related_order_id} onChange={(event) => update('related_order_id', event.target.value)}>
            <option value="">Koi order nahi</option>
            {orders.map((order) => (
              <option key={order.id} value={order.id}>
                {order.order_no} — {order.customer_name}
              </option>
            ))}
          </RlSelect>
        </Field>
        <Field label="Related product (optional)">
          <RlSelect value={form.related_product_id} onChange={(event) => update('related_product_id', event.target.value)}>
            <option value="">Koi product nahi</option>
            {products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.sku} — {product.title}
              </option>
            ))}
          </RlSelect>
        </Field>
        <Field label="Notes" className="rl-span-2">
          <RlTextarea rows={3} value={form.notes} onChange={(event) => update('notes', event.target.value)} maxLength={2000} placeholder="Kya karna hai, kis se baat karni hai..." />
        </Field>
      </div>
      {reminder && reminder.status !== 'pending' ? (
        <p className="rl-muted rl-small">Ye reminder {REMINDER_STATUS_LABELS[reminder.status]} hai. Edit karne se status nahi badlega; wapas pending karne ke liye Reopen dabayein.</p>
      ) : null}
    </Modal>
  );
}

function IntegrationsSection({ data }: { data: ReturnType<typeof useRavaluxe>['data'] }) {
  const [status, setStatus] = useState<IntegrationStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadStatus() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/ravaluxe/integrations', { cache: 'no-store' });
      const payload = (await response.json()) as IntegrationStatusResponse;
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? 'Integration status check nahi ho saka.');
        return;
      }
      setStatus(payload.data ?? {});
    } catch {
      setError('Integration status check nahi ho saka. Internet aur server check karein.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStatus();
  }, []);

  const webhookSite = status?.woocommerce?.site_url;

  return (
    <section className="rl-panel">
      <div className="rl-panel-head">
        <div>
          <h3><IconSparkles /> Integrations aur connection status</h3>
          <p className="rl-muted">Jo connected nahi hain wahan manual workflow chalta hai — koi unofficial automation nahi.</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void loadStatus()} disabled={loading}>
          {loading ? <span className="spinner" /> : <IconRefresh />}
          Status check karein
        </button>
      </div>

      {error ? <InfoNote tone="rose">{error}</InfoNote> : null}

      <div className="rl-integration-grid">
        {INTEGRATION_META.map((item) => {
          const check = status?.[item.key];
          const badge = loading && !status ? { tone: 'slate' as const, label: 'Check ho raha hai' } : integrationBadge(check);
          return (
            <article key={item.key} className="rl-integration-card">
              <div className="rl-integration-head">
                <div>
                  <strong>{item.label}</strong>
                  <span className="rl-muted rl-small">{item.note}</span>
                </div>
                <Badge tone={badge.tone}>{badge.label}</Badge>
              </div>
              <p className="rl-small">
                {check?.message ??
                  (loading
                    ? 'Status load ho raha hai...'
                    : item.key === 'ai' && data.integrations.aiConfigured
                      ? 'AI key configured hai.'
                      : item.key === 'woocommerce' && data.integrations.woocommerceConfigured
                        ? 'WooCommerce keys configured hain.'
                        : item.key === 'postex' && data.integrations.postexConfigured
                          ? 'PostEx token configured hai; status check karein.'
                          : item.key === 'imageAi' && data.integrations.imageAiConfigured
                            ? 'AI image key configured hai; status check karein.'
                            : 'Status abhi nahi mila.')}
              </p>
              {item.key === 'woocommerce' && webhookSite ? (
                <p className="rl-muted rl-small">Site: {webhookSite}</p>
              ) : null}
              {check?.mode ? <span className="rl-mode-tag">{check.mode}</span> : null}
            </article>
          );
        })}
      </div>

      <div className="rl-integration-help">
        <h4>Server environment variables (Vercel / `.env.local`)</h4>
        <ul>
          <li><code>AI_API_KEY</code> (ya <code>GEMINI_API_KEY</code> / <code>GOOGLE_AI_STUDIO_API_KEY</code> / <code>GROQ_API_KEY</code>) — AI content draft ke liye.</li>
          <li><code>WOOCOMMERCE_URL</code>, <code>WOOCOMMERCE_CONSUMER_KEY</code>, <code>WOOCOMMERCE_CONSUMER_SECRET</code> — official WooCommerce REST API (read/write permissions chahiye).</li>
          <li><code>POSTEX_API_TOKEN</code> — official PostEx API. Optional: <code>POSTEX_BASE_URL</code> (default <code>https://api.postex.pk</code>) aur <code>POSTEX_PICKUP_ADDRESS_CODE</code> (default pickup; warna booking modal mein account se chuna jata hai).</li>
          <li><code>FAL_KEY</code> — Fal.ai image generation/edit ke liye (recommended). Optional: <code>FAL_IMAGE_MODEL</code> (sab generation ke liye override), <code>FAL_IMAGE_HIGH_MODEL</code> (default <code>fal-ai/flux/dev</code>), <code>FAL_IMAGE_EDIT_MODEL</code> (default <code>fal-ai/flux-pro/kontext</code>), <code>FAL_BASE_URL</code>.</li>
          <li><code>OPENAI_API_KEY</code> — optional OpenAI fallback. Optional: <code>OPENAI_IMAGE_MODEL</code>, <code>OPENAI_BASE_URL</code>. Dono keys set hon to Fal default hai; <code>IMAGE_AI_PROVIDER=openai</code> ya <code>fal</code> se force karein.</li>
          <li>Keys add karne ke baad Vercel par redeploy ya local server restart zaroori hai. Keys kabhi browser mein expose nahi hoti.</li>
        </ul>
        <p className="rl-muted rl-small">
          PostEx aur AI image generation official APIs se connect hote hain jab server env keys set hon. PostEx booking sirf confirmation ke baad hoti hai, tracking read-only hai, aur AI photo approve hone tak public listing mein nahi jati. Publer, Instagram/Facebook/TikTok, Daraz, OLX aur Meta Ads manual hain. Customers ko automatic message, auto publish ya live price change kabhi nahi hota.
        </p>
      </div>
    </section>
  );
}

function RestorePanel() {
  const { runAction, busyAction } = useRavaluxe();
  const [backupFile, setBackupFile] = useState<{ name: string; backup: Record<string, unknown> } | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const busy = busyAction === 'restore_backup';

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    setBackupFile(null);
    setConfirmText('');
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setError('Backup file 25 MB se bari hai. Is app ke export ki hui JSON file chunein.');
      return;
    }
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || (parsed as Record<string, unknown>).app !== 'ravaluxe') {
        setError('Ye Ravaluxe ki backup JSON file nahi lagti (app: "ravaluxe" missing hai).');
        return;
      }
      const record = parsed as Record<string, unknown>;
      const tables = record.tables;
      if (!tables || typeof tables !== 'object' || Array.isArray(tables)) {
        setError('Backup mein tables ka data missing ya galat hai.');
        return;
      }
      setBackupFile({ name: file.name, backup: record });
    } catch {
      setError('File padhi nahi ja saki. Sahi JSON backup file chunein.');
    }
  }

  async function restore() {
    if (!backupFile || confirmText !== 'RESTORE') return;
    setError(null);
    const result = await runAction('restore_backup', { backup: backupFile.backup, confirm: 'RESTORE' });
    if (result.ok) {
      setBackupFile(null);
      setConfirmText('');
      setInputKey((prev) => prev + 1);
    } else {
      setError(result.error);
    }
  }

  return (
    <div className="rl-restore-box">
      <div>
        <h4><IconAlert /> Backup restore (destructive)</h4>
        <p className="rl-muted rl-small">
          Restore purana backup le kar Ravaluxe ka current database data replace kar dega. Ye kaam wapas undo nahi hota. Restore se pehle current data ka fresh backup download karein. Supabase Storage ki media files is process se delete ya restore nahi hoti.
        </p>
      </div>
      {error ? (
        <div className="rl-form-error">
          <IconAlert />
          <span>{error}</span>
        </div>
      ) : null}
      <div className="rl-restore-controls">
        <Field label="Backup JSON file chunein">
          <input
            key={inputKey}
            type="file"
            accept="application/json,.json"
            className="rl-file-input"
            onChange={(event) => void handleFileChange(event)}
            disabled={busy}
          />
        </Field>
        {backupFile ? (
          <>
            <p className="rl-small"><strong>Selected:</strong> {backupFile.name} — backup ka app “ravaluxe” verify ho gaya.</p>
            <Field label='Confirm karne ke liye "RESTORE" likhein' required>
              <RlInput
                value={confirmText}
                onChange={(event) => setConfirmText(event.target.value)}
                placeholder="RESTORE"
                autoComplete="off"
                disabled={busy}
              />
            </Field>
          </>
        ) : null}
      </div>
      {backupFile ? (
        <div className="rl-form-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() => {
              setBackupFile(null);
              setConfirmText('');
              setInputKey((prev) => prev + 1);
            }}
          >
            File hatayein
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={busy || confirmText !== 'RESTORE'}
            onClick={() => void restore()}
          >
            {busy ? <span className="spinner" /> : null}
            Restore karein (data replace hoga)
          </button>
        </div>
      ) : null}
    </div>
  );
}
