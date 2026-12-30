'use client';

import { useMemo, useState } from 'react';
import {
  IconAlert,
  IconPencil,
  IconPlus,
  IconSparkles,
  IconStorefront,
  IconTag,
} from '@/components/Icons';
import {
  AVAILABILITY_LABELS,
  AVAILABILITY_STATUSES,
  type AvailabilityStatus,
} from '@/lib/ravaluxe/constants';
import { formatPktDate, formatRs, todayPkt } from '@/lib/ravaluxe/calculations';
import type { SourcingEntry, Supplier } from '@/lib/ravaluxe/types';
import {
  Badge,
  CopyButton,
  DeleteButton,
  EmptyState,
  Field,
  MediaManager,
  Modal,
  RlInput,
  RlSelect,
  RlTextarea,
  StatCard,
  useRavaluxe,
  type Tone,
} from './shared';

type View = 'sourcing' | 'suppliers';

function availabilityTone(status: AvailabilityStatus): Tone {
  if (status === 'available') return 'emerald';
  if (status === 'waiting_supplier' || status === 'not_checked') return 'amber';
  if (status === 'price_changed') return 'violet';
  return 'rose';
}

export default function SourcingTab() {
  const { data, runAction, openProductForm } = useRavaluxe();
  const [view, setView] = useState<View>('sourcing');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AvailabilityStatus>('all');
  const [sourcingModal, setSourcingModal] = useState<SourcingEntry | null | undefined>(undefined);
  const [supplierModal, setSupplierModal] = useState<Supplier | null | undefined>(undefined);

  const sourcing = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.sourcing]
      .filter((entry) => {
        if (statusFilter !== 'all' && entry.availability_status !== statusFilter) return false;
        if (!q) return true;
        return [entry.supplier_name ?? '', entry.raw_text ?? '', entry.notes ?? '', entry.source_date ?? '']
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const aDate = a.source_date ?? a.created_at.slice(0, 10);
        const bDate = b.source_date ?? b.created_at.slice(0, 10);
        return aDate < bDate ? 1 : -1;
      });
  }, [data.sourcing, search, statusFilter]);

  const suppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.suppliers]
      .filter((supplier) => {
        if (!q) return true;
        return [supplier.name, supplier.contact_name ?? '', supplier.phone ?? '', supplier.source ?? '', supplier.notes ?? '']
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.suppliers, search]);

  const waitingCount = data.sourcing.filter((entry) => entry.availability_status === 'waiting_supplier').length;
  const availableCount = data.sourcing.filter((entry) => entry.availability_status === 'available').length;

  return (
    <div className="rl-tab-stack">
      <div className="rl-section-head">
        <div>
          <h2>Sourcing aur suppliers</h2>
          <p className="rl-muted">Supplier directory, quotes inbox aur “available / pending” tracking. WhatsApp scraping nahi — jo message aap paste karein wohi save hota hai.</p>
        </div>
        <div className="rl-head-actions">
          {view === 'sourcing' ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setSourcingModal(null)}>
              <IconPlus />
              Nayi sourcing entry
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setSupplierModal(null)}>
              <IconPlus />
              Naya supplier
            </button>
          )}
        </div>
      </div>

      <div className="rl-stat-grid">
        <StatCard label="Suppliers" value={data.suppliers.length} tone="sky" />
        <StatCard label="Sourcing entries" value={data.sourcing.length} sub="Supplier quotes / messages" tone="violet" />
        <StatCard label="Available quotes" value={availableCount} sub="Supplier ne available bataya" tone="emerald" />
        <StatCard label="Supplier reply pending" value={waitingCount} sub="Jawab ka intezar hai" tone="amber" />
      </div>

      <div className="rl-subtabs" role="tablist" aria-label="Sourcing views">
        <button
          type="button"
          className={view === 'sourcing' ? 'is-active' : ''}
          onClick={() => {
            setView('sourcing');
            setSearch('');
          }}
        >
          <IconTag />
          Sourcing inbox
          <span>{data.sourcing.length}</span>
        </button>
        <button
          type="button"
          className={view === 'suppliers' ? 'is-active' : ''}
          onClick={() => {
            setView('suppliers');
            setSearch('');
          }}
        >
          <IconStorefront />
          Suppliers
          <span>{data.suppliers.length}</span>
        </button>
      </div>

      {view === 'sourcing' ? (
        <>
          <div className="rl-toolbar">
            <RlInput
              placeholder="Search supplier, message, notes..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <RlSelect
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as 'all' | AvailabilityStatus)}
            >
              <option value="all">Sab availability</option>
              {AVAILABILITY_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {AVAILABILITY_LABELS[status]}
                </option>
              ))}
            </RlSelect>
          </div>
          {sourcing.length === 0 ? (
            <EmptyState
              icon={<IconTag />}
              title={data.sourcing.length === 0 ? 'Sourcing inbox khali hai' : 'Koi sourcing entry match nahi hui'}
              text="Supplier ke WhatsApp message ka text paste karein, quote price aur availability likhein. Baad mein is se product bana sakte hain."
              action={
                data.sourcing.length === 0 ? (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setSourcingModal(null)}>
                    <IconPlus />
                    Nayi sourcing entry
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="rl-stack">
              {sourcing.map((entry) => {
                const linkedProducts = data.products.filter((product) => product.sourcing_id === entry.id);
                const linkedSupplier = entry.supplier_id
                  ? data.suppliers.find((supplier) => supplier.id === entry.supplier_id)
                  : undefined;
                return (
                  <article key={entry.id} className="rl-sourcing-card">
                    <div className="rl-order-head">
                      <div className="rl-order-title">
                        <div className="rl-chips">
                          <strong>{entry.supplier_name || linkedSupplier?.name || 'Unknown supplier'}</strong>
                          <Badge tone={availabilityTone(entry.availability_status)}>
                            {AVAILABILITY_LABELS[entry.availability_status]}
                          </Badge>
                          {entry.quoted_price !== null ? <Badge tone="sky">{formatRs(entry.quoted_price)}</Badge> : null}
                          {linkedProducts.length > 0 ? (
                            <Badge tone="emerald">{linkedProducts.length} product(s)</Badge>
                          ) : null}
                        </div>
                        <p className="rl-muted rl-small">
                          {entry.source_date ? formatPktDate(entry.source_date) : 'Date nahi'} · Entry {formatPktDate(entry.created_at)}
                        </p>
                      </div>
                      <div className="rl-order-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            openProductForm({
                              preset: {
                                sourcing_id: entry.id,
                                supplier_id: entry.supplier_id ?? '',
                                supplier_name: entry.supplier_name ?? '',
                                supplier_quoted_price: entry.quoted_price,
                                source_method: entry.availability_status === 'available' ? 'stock_first' : 'order_first',
                                title: (entry.raw_text ?? '').split('\n')[0].slice(0, 120),
                              },
                              presetRawText: entry.raw_text ?? undefined,
                            })
                          }
                        >
                          <IconSparkles />
                          Product banayein
                        </button>
                        <button type="button" className="rl-icon-btn" onClick={() => setSourcingModal(entry)} aria-label="Sourcing edit karein" title="Edit">
                          <IconPencil />
                        </button>
                        <DeleteButton
                          title="Sourcing entry delete karein?"
                          message="Entry aur iski uploaded photos/videos delete ho jayengi. Linked product delete nahi hoga."
                          onConfirm={() => runAction('delete_sourcing', { id: entry.id }, 'Sourcing entry delete ho gayi.')}
                        />
                      </div>
                    </div>
                    {entry.raw_text ? <p className="rl-pre-line rl-quote-text">{entry.raw_text}</p> : null}
                    {entry.notes ? <p className="rl-muted rl-small">Notes: {entry.notes}</p> : null}
                    <details className="rl-order-details">
                      <summary>Supplier photos / videos</summary>
                      <div className="rl-detail-body">
                        <MediaManager sourcingId={entry.id} defaultUsage="supplier_original" title="Sourcing photos (original)" />
                      </div>
                    </details>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="rl-toolbar">
            <RlInput
              placeholder="Search supplier, contact, phone..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {suppliers.length === 0 ? (
            <EmptyState
              icon={<IconStorefront />}
              title={data.suppliers.length === 0 ? 'Abhi koi supplier nahi' : 'Koi supplier match nahi hua'}
              text="Suppliers yahan add karein taake product aur purchase records mein unse link kar sakein."
              action={
                data.suppliers.length === 0 ? (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setSupplierModal(null)}>
                    <IconPlus />
                    Naya supplier
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="rl-card-grid">
              {suppliers.map((supplier) => {
                const supplierProducts = data.products.filter((product) => product.supplier_id === supplier.id);
                const supplierEntries = data.sourcing.filter((entry) => entry.supplier_id === supplier.id);
                return (
                  <article key={supplier.id} className="rl-supplier-card">
                    <div className="rl-order-head">
                      <div>
                        <h3>{supplier.name}</h3>
                        <p className="rl-muted rl-small">
                          {supplier.contact_name || 'Contact nahi'}
                          {supplier.phone ? ` · ${supplier.phone}` : ''}
                        </p>
                      </div>
                      <div className="rl-inline-actions">
                        {supplier.phone ? <CopyButton text={supplier.phone} label="Phone" /> : null}
                        <button type="button" className="rl-icon-btn" onClick={() => setSupplierModal(supplier)} aria-label="Supplier edit karein" title="Edit">
                          <IconPencil />
                        </button>
                        <DeleteButton
                          title="Supplier delete karein?"
                          message={`${supplier.name} delete ho jayega. Linked products / sourcing ka link khatam ho sakta hai.`}
                          onConfirm={() => runAction('delete_supplier', { id: supplier.id }, 'Supplier delete ho gaya.')}
                        />
                      </div>
                    </div>
                    {supplier.whatsapp_group ? (
                      <p className="rl-small"><strong>WhatsApp group:</strong> {supplier.whatsapp_group}</p>
                    ) : null}
                    {supplier.source ? (
                      <p className="rl-small"><strong>Source:</strong> {supplier.source}</p>
                    ) : null}
                    {supplier.notes ? <p className="rl-muted rl-small">{supplier.notes}</p> : null}
                    <div className="rl-chips rl-gap-top">
                      <Badge tone="sky">{supplierProducts.length} products</Badge>
                      <Badge tone="violet">{supplierEntries.length} sourcing entries</Badge>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {sourcingModal !== undefined ? (
        <SourcingFormModal entry={sourcingModal} onClose={() => setSourcingModal(undefined)} />
      ) : null}
      {supplierModal !== undefined ? (
        <SupplierFormModal supplier={supplierModal} onClose={() => setSupplierModal(undefined)} />
      ) : null}
    </div>
  );
}

function SourcingFormModal({
  entry,
  onClose,
}: {
  entry: SourcingEntry | null;
  onClose: () => void;
}) {
  const { data, runAction, busyAction } = useRavaluxe();
  const [form, setForm] = useState({
    supplier_id: entry?.supplier_id ?? '',
    supplier_name: entry?.supplier_name ?? '',
    source_date: entry?.source_date ?? todayPkt(),
    quoted_price: entry?.quoted_price !== null && entry?.quoted_price !== undefined ? String(entry.quoted_price) : '',
    availability_status: entry?.availability_status ?? ('not_checked' as AvailabilityStatus),
    raw_text: entry?.raw_text ?? '',
    notes: entry?.notes ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'save_sourcing';

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function selectSupplier(supplierId: string) {
    const supplier = data.suppliers.find((row) => row.id === supplierId);
    setForm((prev) => ({
      ...prev,
      supplier_id: supplierId,
      supplier_name: supplier ? supplier.name : prev.supplier_name,
    }));
  }

  async function handleSave() {
    setError(null);
    if (!form.supplier_name.trim() && !form.raw_text.trim() && !form.notes.trim()) {
      setError('Supplier ka naam, message ya notes mein se kuch to likhein.');
      return;
    }
    const result = await runAction(
      'save_sourcing',
      {
        ...(entry ? { id: entry.id } : {}),
        supplier_id: form.supplier_id,
        supplier_name: form.supplier_name.trim(),
        source_date: form.source_date || '',
        quoted_price: form.quoted_price.trim(),
        availability_status: form.availability_status,
        raw_text: form.raw_text.trim(),
        notes: form.notes.trim(),
      },
      entry ? 'Sourcing entry update ho gayi.' : 'Sourcing entry save ho gayi.',
    );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title={entry ? 'Sourcing entry edit karein' : 'Nayi sourcing entry'}
      subtitle="Supplier ka message yahan paste karein. Ye AI content mein sirf confirmed fact ke tor par use hoga."
      onClose={onClose}
      size="lg"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <span className="spinner" /> : null}
            Save karein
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
      <div className="rl-grid rl-grid-3">
        <Field label="Supplier">
          <RlSelect value={form.supplier_id} onChange={(event) => selectSupplier(event.target.value)}>
            <option value="">Supplier select nahi</option>
            {data.suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
            ))}
          </RlSelect>
        </Field>
        <Field label="Supplier ka naam">
          <RlInput value={form.supplier_name} onChange={(event) => update('supplier_name', event.target.value)} maxLength={160} />
        </Field>
        <Field label="Source date">
          <RlInput type="date" value={form.source_date} onChange={(event) => update('source_date', event.target.value)} />
        </Field>
        <Field label="Quoted price (Rs)">
          <RlInput
            type="number"
            min={0}
            step="0.01"
            value={form.quoted_price}
            onChange={(event) => update('quoted_price', event.target.value)}
            placeholder="Rs"
          />
        </Field>
        <Field label="Availability status">
          <RlSelect
            value={form.availability_status}
            onChange={(event) => update('availability_status', event.target.value as AvailabilityStatus)}
          >
            {AVAILABILITY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {AVAILABILITY_LABELS[status]}
              </option>
            ))}
          </RlSelect>
        </Field>
      </div>
      <Field label="Supplier ka original message / quote" className="rl-gap-top">
        <RlTextarea
          rows={7}
          value={form.raw_text}
          onChange={(event) => update('raw_text', event.target.value)}
          placeholder="Misal: Casio MTP-1374D available hai, rate 4500, 2 pieces, box ke sath..."
          maxLength={12000}
        />
      </Field>
      <Field label="Aapke notes (optional)" className="rl-gap-top">
        <RlTextarea rows={2} value={form.notes} onChange={(event) => update('notes', event.target.value)} maxLength={4000} />
      </Field>
    </Modal>
  );
}

function SupplierFormModal({
  supplier,
  onClose,
}: {
  supplier: Supplier | null;
  onClose: () => void;
}) {
  const { runAction, busyAction } = useRavaluxe();
  const [form, setForm] = useState({
    name: supplier?.name ?? '',
    contact_name: supplier?.contact_name ?? '',
    phone: supplier?.phone ?? '',
    whatsapp_group: supplier?.whatsapp_group ?? '',
    source: supplier?.source ?? '',
    notes: supplier?.notes ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'save_supplier';

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    setError(null);
    if (!form.name.trim()) {
      setError('Supplier ka naam likhein.');
      return;
    }
    const result = await runAction(
      'save_supplier',
      {
        ...(supplier ? { id: supplier.id } : {}),
        name: form.name.trim(),
        contact_name: form.contact_name.trim(),
        phone: form.phone.trim(),
        whatsapp_group: form.whatsapp_group.trim(),
        source: form.source.trim(),
        notes: form.notes.trim(),
      },
      supplier ? 'Supplier update ho gaya.' : 'Supplier add ho gaya.',
    );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title={supplier ? 'Supplier edit karein' : 'Naya supplier'}
      onClose={onClose}
      size="md"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <span className="spinner" /> : null}
            Save karein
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
        <Field label="Supplier ka naam" required>
          <RlInput value={form.name} onChange={(event) => update('name', event.target.value)} maxLength={160} />
        </Field>
        <Field label="Contact person">
          <RlInput value={form.contact_name} onChange={(event) => update('contact_name', event.target.value)} maxLength={120} />
        </Field>
        <Field label="Phone / WhatsApp">
          <RlInput value={form.phone} onChange={(event) => update('phone', event.target.value)} maxLength={80} />
        </Field>
        <Field label="Source / market">
          <RlInput value={form.source} onChange={(event) => update('source', event.target.value)} placeholder="Misal: Karachi watch market" maxLength={200} />
        </Field>
        <Field label="WhatsApp group (naam ya link)" className="rl-span-2">
          <RlInput value={form.whatsapp_group} onChange={(event) => update('whatsapp_group', event.target.value)} maxLength={500} />
        </Field>
        <Field label="Notes" className="rl-span-2">
          <RlTextarea rows={3} value={form.notes} onChange={(event) => update('notes', event.target.value)} maxLength={4000} />
        </Field>
      </div>
    </Modal>
  );
}
