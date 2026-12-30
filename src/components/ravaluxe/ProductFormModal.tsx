'use client';

import { useState } from 'react';
import { IconAlert, IconSparkles } from '@/components/Icons';
import {
  PRODUCT_STATUSES,
  PRODUCT_STATUS_LABELS,
  SOURCE_METHODS,
  SOURCE_METHOD_LABELS,
  type ProductStatus,
  type SourceMethod,
} from '@/lib/ravaluxe/constants';
import { formatRs, getProductCostInfo, suggestedPrice } from '@/lib/ravaluxe/calculations';
import {
  Field,
  InfoNote,
  Modal,
  RlInput,
  RlSelect,
  RlTextarea,
  useRavaluxe,
  type ProductFormOptions,
} from './shared';

function moneyText(value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

export default function ProductFormModal({
  options,
  onClose,
}: {
  options: ProductFormOptions;
  onClose: () => void;
}) {
  const { data, runAction, busyAction } = useRavaluxe();
  const existing = options.product ?? null;
  const preset = options.preset ?? {};
  const [form, setForm] = useState(() => ({
    sku: existing?.sku ?? preset.sku ?? '',
    title: existing?.title ?? preset.title ?? '',
    brand: existing?.brand ?? preset.brand ?? '',
    model: existing?.model ?? preset.model ?? '',
    source_method: existing?.source_method ?? preset.source_method ?? ('order_first' as SourceMethod),
    status: existing?.status ?? preset.status ?? ('draft' as ProductStatus),
    supplier_id: existing?.supplier_id ?? preset.supplier_id ?? '',
    supplier_name: existing?.supplier_name ?? preset.supplier_name ?? '',
    sourcing_id: existing?.sourcing_id ?? preset.sourcing_id ?? '',
    supplier_quoted_price: moneyText(existing?.supplier_quoted_price ?? preset.supplier_quoted_price),
    purchase_price: moneyText(existing?.purchase_price ?? preset.purchase_price),
    low_stock_threshold: String(existing?.low_stock_threshold ?? preset.low_stock_threshold ?? 1),
    initial_stock: '0',
    description:
      existing?.description ??
      preset.description ??
      (options.presetRawText ? `Supplier quote:\n${options.presetRawText}` : ''),
    confirmed_details: existing?.confirmed_details ?? preset.confirmed_details ?? '',
    unconfirmed_details: existing?.unconfirmed_details ?? preset.unconfirmed_details ?? '',
    public_notes: existing?.public_notes ?? preset.public_notes ?? '',
    internal_notes: existing?.internal_notes ?? preset.internal_notes ?? '',
  }));
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'save_product';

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

  function selectSourcing(sourcingId: string) {
    const entry = data.sourcing.find((row) => row.id === sourcingId);
    if (!entry) {
      update('sourcing_id', '');
      return;
    }
    const supplier = entry.supplier_id ? data.suppliers.find((row) => row.id === entry.supplier_id) : undefined;
    setForm((prev) => ({
      ...prev,
      sourcing_id: sourcingId,
      supplier_id: prev.supplier_id || entry.supplier_id || '',
      supplier_name: prev.supplier_name || entry.supplier_name || supplier?.name || '',
      supplier_quoted_price:
        prev.supplier_quoted_price || entry.quoted_price === null || entry.quoted_price === undefined
          ? prev.supplier_quoted_price
          : String(entry.quoted_price),
      description: prev.description
        ? prev.description
        : entry.raw_text
          ? `Supplier quote:\n${entry.raw_text}`.trim()
          : '',
    }));
  }

  const landedInfo = existing ? getProductCostInfo(existing, data.trips, data.purchaseItems) : null;
  const costBasis = Number(
    form.purchase_price || form.supplier_quoted_price || landedInfo?.landed_cost || 0,
  );
  const markup = Number(data.settings.markup_percent || 0);
  const suggested = costBasis > 0 ? suggestedPrice(costBasis, markup) : 0;

  async function handleSave() {
    setError(null);
    if (!form.sku.trim()) {
      setError('SKU / product code likhein.');
      return;
    }
    if (!form.title.trim()) {
      setError('Product ka naam / title likhein.');
      return;
    }
    if (!existing && form.source_method === 'stock_first' && Number(form.initial_stock || 0) < 0) {
      setError('Initial stock 0 ya zyada hona chahiye.');
      return;
    }
    const payload: Record<string, unknown> = {
      ...(existing ? { id: existing.id } : {}),
      sku: form.sku.trim(),
      title: form.title.trim(),
      brand: form.brand.trim(),
      model: form.model.trim(),
      source_method: form.source_method,
      status: form.status,
      supplier_id: form.supplier_id,
      supplier_name: form.supplier_name.trim(),
      sourcing_id: form.sourcing_id,
      supplier_quoted_price: form.supplier_quoted_price.trim(),
      purchase_price: form.purchase_price.trim(),
      low_stock_threshold: form.low_stock_threshold,
      description: form.description.trim(),
      confirmed_details: form.confirmed_details.trim(),
      unconfirmed_details: form.unconfirmed_details.trim(),
      public_notes: form.public_notes.trim(),
      internal_notes: form.internal_notes.trim(),
    };
    if (!existing) payload.initial_stock = form.initial_stock;
    const result = await runAction(
      'save_product',
      payload,
      existing ? 'Product update ho gaya.' : 'Product save ho gaya. Ab details mein photos upload karein.',
    );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title={existing ? `Product edit: ${existing.sku}` : 'Naya product'}
      subtitle="Watch ki asli maloomat, cost aur stock. Sirf confirmed baatein public content mein jayengi."
      onClose={onClose}
      size="lg"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <span className="spinner" aria-hidden="true" /> : null}
            {existing ? 'Update karein' : 'Product save karein'}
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

      <div className="rl-form-section">
        <h3 className="rl-form-section-title">Basic maloomat</h3>
        <div className="rl-grid rl-grid-3">
          <Field label="SKU / code" required hint="Unique code, misal RL-001 ya brand-model.">
            <RlInput value={form.sku} onChange={(event) => update('sku', event.target.value)} maxLength={80} placeholder="RL-001" />
          </Field>
          <Field label="Product title" required className="rl-span-2">
            <RlInput
              value={form.title}
              onChange={(event) => update('title', event.target.value)}
              maxLength={240}
              placeholder="Misal: Casio MTP-1374D Steel Watch"
            />
          </Field>
          <Field label="Brand">
            <RlInput value={form.brand} onChange={(event) => update('brand', event.target.value)} maxLength={120} />
          </Field>
          <Field label="Model">
            <RlInput value={form.model} onChange={(event) => update('model', event.target.value)} maxLength={120} />
          </Field>
          <Field label="Product status">
            <RlSelect value={form.status} onChange={(event) => update('status', event.target.value as ProductStatus)}>
              {PRODUCT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PRODUCT_STATUS_LABELS[status]}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Sourcing method" hint="Order-first: customer order ke baad khareedein. Stock-first: pehle se stock rakhein.">
            <RlSelect value={form.source_method} onChange={(event) => update('source_method', event.target.value as SourceMethod)}>
              {SOURCE_METHODS.map((method) => (
                <option key={method} value={method}>
                  {SOURCE_METHOD_LABELS[method]}
                </option>
              ))}
            </RlSelect>
          </Field>
          {!existing && form.source_method === 'stock_first' ? (
            <Field label="Initial stock" hint="Abhi available kitni watches hain.">
              <RlInput
                type="number"
                min={0}
                step={1}
                value={form.initial_stock}
                onChange={(event) => update('initial_stock', event.target.value)}
              />
            </Field>
          ) : null}
        </div>
      </div>

      <div className="rl-form-section">
        <h3 className="rl-form-section-title">Supplier aur sourcing</h3>
        <div className="rl-grid rl-grid-3">
          <Field label="Supplier">
            <RlSelect value={form.supplier_id} onChange={(event) => selectSupplier(event.target.value)}>
              <option value="">Koi supplier select nahi</option>
              {data.suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Supplier ka naam (agar list mein nahi)">
            <RlInput value={form.supplier_name} onChange={(event) => update('supplier_name', event.target.value)} maxLength={160} />
          </Field>
          <Field label="Sourcing entry se link karein">
            <RlSelect value={form.sourcing_id} onChange={(event) => selectSourcing(event.target.value)}>
              <option value="">Sourcing se link nahi</option>
              {data.sourcing.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.source_date ? `${entry.source_date} · ` : ''}
                  {entry.supplier_name ?? 'Supplier'} · {(entry.raw_text ?? 'Quote').slice(0, 45)}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Supplier quoted price (Rs)" hint="Supplier ne jo price bataya.">
            <RlInput
              type="number"
              min={0}
              step="0.01"
              value={form.supplier_quoted_price}
              onChange={(event) => update('supplier_quoted_price', event.target.value)}
              placeholder="Rs"
            />
          </Field>
          <Field label="Actual purchase price (Rs)" hint="Jo aapne actually diya. Profit isi se nikalta hai.">
            <RlInput
              type="number"
              min={0}
              step="0.01"
              value={form.purchase_price}
              onChange={(event) => update('purchase_price', event.target.value)}
              placeholder="Rs"
            />
          </Field>
          <Field label="Low stock threshold" hint="Is se neeche stock par warning aayegi.">
            <RlInput
              type="number"
              min={0}
              step={1}
              value={form.low_stock_threshold}
              onChange={(event) => update('low_stock_threshold', event.target.value)}
            />
          </Field>
        </div>
        {landedInfo && landedInfo.from_purchase_record ? (
          <p className="rl-muted rl-small">
            Purchase record ke mutabiq landed cost: <strong>{formatRs(landedInfo.landed_cost, true)}</strong> (watch {formatRs(landedInfo.purchase_price, true)} + petrol share {formatRs(landedInfo.petrol_share, true)} + extra {formatRs(landedInfo.extra_share, true)}).
          </p>
        ) : null}
        <div className="rl-price-preview">
          <div>
            <span>Cost basis</span>
            <strong>{costBasis > 0 ? formatRs(costBasis, true) : '—'}</strong>
          </div>
          <div>
            <span>Markup setting</span>
            <strong>{markup}%</strong>
          </div>
          <div>
            <span>Suggested selling price</span>
            <strong>{suggested > 0 ? formatRs(suggested) : '—'}</strong>
          </div>
          <p>
            <IconSparkles /> Suggested price sirf guideline hai. <strong>{markup}% markup net profit nahi</strong> — packing, courier, ads, fees aur return cost alag hain.
          </p>
        </div>
      </div>

      <div className="rl-form-section">
        <h3 className="rl-form-section-title">Product details aur sachai</h3>
        <div className="rl-grid rl-grid-2">
          <Field label="Product description">
            <RlTextarea
              rows={3}
              value={form.description}
              onChange={(event) => update('description', event.target.value)}
              placeholder="Watch ka description, supplier quote..."
              maxLength={12000}
            />
          </Field>
          <Field label="Internal notes (sirf aapke liye)">
            <RlTextarea
              rows={3}
              value={form.internal_notes}
              onChange={(event) => update('internal_notes', event.target.value)}
              maxLength={6000}
            />
          </Field>
          <Field label="Confirmed details" hint="Jo cheezein supplier / inspection se confirm hain.">
            <RlTextarea
              rows={3}
              value={form.confirmed_details}
              onChange={(event) => update('confirmed_details', event.target.value)}
              placeholder="Misal: Dial color black, strap stainless steel, movement quartz (confirmed)."
              maxLength={8000}
            />
          </Field>
          <Field label="Unconfirmed / missing details" hint="AI inhe public content mein claim nahi karega; 'Confirm karna hai' likha jayega.">
            <RlTextarea
              rows={3}
              value={form.unconfirmed_details}
              onChange={(event) => update('unconfirmed_details', event.target.value)}
              placeholder="Misal: Water resistance, warranty, original box — confirm karna hai."
              maxLength={8000}
            />
          </Field>
          <Field label="Public notes">
            <RlTextarea
              rows={2}
              value={form.public_notes}
              onChange={(event) => update('public_notes', event.target.value)}
              maxLength={4000}
            />
          </Field>
        </div>
        <InfoNote tone="amber">
          Watch ki originaliyat, warranty, water resistance, material ya box ke bare mein jo confirm nahi, usay public listing / AI content mein claim na karein. AI sirf confirmed details use karega aur missing cheezein <strong>“Confirm karna hai”</strong> likhega.
        </InfoNote>
      </div>
    </Modal>
  );
}
