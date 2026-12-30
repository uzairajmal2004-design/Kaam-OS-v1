'use client';

import { useMemo, useState } from 'react';
import {
  IconAlert,
  IconPlus,
  IconTrash,
} from '@/components/Icons';
import {
  ADVANCE_STATUSES,
  ADVANCE_STATUS_LABELS,
  CHANNELS,
  CHANNEL_LABELS,
  ITEM_PURCHASE_STATUSES,
  ITEM_PURCHASE_STATUS_LABELS,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  PICKUP_STATUSES,
  PICKUP_STATUS_LABELS,
  PURCHASE_STATUSES,
  PURCHASE_STATUS_LABELS,
  SUPPLIER_STATUSES,
  SUPPLIER_STATUS_LABELS,
  type AdvanceStatus,
  type Channel,
  type ItemPurchaseStatus,
  type OrderStatus,
  type PickupStatus,
  type PurchaseStatus,
  type SupplierStatus,
} from '@/lib/ravaluxe/constants';
import {
  calculateOrderTotals,
  formatRs,
  getProductCostInfo,
  normalizePhone,
  suggestedPrice,
  todayPkt,
} from '@/lib/ravaluxe/calculations';
import type { Order, OrderItem, Product } from '@/lib/ravaluxe/types';
import {
  Field,
  InfoNote,
  Modal,
  RlInput,
  RlSelect,
  RlTextarea,
  useRavaluxe,
  type OrderFormOptions,
} from './shared';

type ItemDraft = {
  key: string;
  id?: string;
  product_id: string;
  sku: string;
  title: string;
  qty: string;
  unit_price: string;
  unit_cost: string;
  purchase_status: ItemPurchaseStatus;
};

type FormState = {
  order_no: string;
  customer_name: string;
  customer_phone: string;
  customer_phone_display: string;
  customer_city: string;
  customer_address: string;
  source_channel: Channel;
  status: OrderStatus;
  supplier_status: SupplierStatus;
  purchase_status: PurchaseStatus;
  order_date: string;
  expected_delivery_date: string;
  notes: string;
  customer_notes: string;
  discount: string;
  delivery_charged: string;
  advance_status: AdvanceStatus;
  advance_requested_amount: string;
  advance_amount: string;
  advance_requested_at: string;
  advance_received_at: string;
  courier_name: string;
  tracking_number: string;
  booking_date: string;
  pickup_status: PickupStatus;
  pickup_date: string;
  delivery_attempts: string;
  actual_courier_cost: string;
  platform_fee: string;
  payment_fee: string;
  return_reattempt_cost: string;
  other_cost: string;
  other_cost_note: string;
};

function moneyInput(value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function makeKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function itemFromOrder(item: OrderItem): ItemDraft {
  return {
    key: item.id,
    id: item.id,
    product_id: item.product_id ?? '',
    sku: item.sku ?? '',
    title: item.title,
    qty: String(item.qty),
    unit_price: moneyInput(item.unit_price),
    unit_cost: moneyInput(item.unit_cost),
    purchase_status: item.purchase_status,
  };
}

export default function OrderFormModal({
  options,
  onClose,
}: {
  options: OrderFormOptions;
  onClose: () => void;
}) {
  const { data, runAction, busyAction } = useRavaluxe();
  const existing: Order | null = options.order ?? null;
  const existingItems = useMemo(
    () => (existing ? data.orderItems.filter((item) => item.order_id === existing.id) : []),
    [data.orderItems, existing],
  );

  const presetCustomer = options.presetCustomerId
    ? data.customers.find((customer) => customer.id === options.presetCustomerId)
    : undefined;
  const [selectedCustomerId, setSelectedCustomerId] = useState(options.presetCustomerId ?? '');
  const [form, setForm] = useState<FormState>(() => ({
    order_no: existing?.order_no ?? '',
    customer_name: existing?.customer_name ?? options.presetCustomerName ?? presetCustomer?.name ?? '',
    customer_phone:
      existing?.customer_phone_display ??
      existing?.customer_phone ??
      options.presetCustomerPhone ??
      presetCustomer?.phone_display ??
      presetCustomer?.phone ??
      '',
    customer_phone_display: existing?.customer_phone_display ?? presetCustomer?.phone_display ?? '',
    customer_city: existing?.customer_city ?? options.presetCustomerCity ?? presetCustomer?.city ?? '',
    customer_address: existing?.customer_address ?? options.presetCustomerAddress ?? presetCustomer?.address ?? '',
    source_channel: existing?.source_channel ?? options.presetSourceChannel ?? 'whatsapp',
    status: existing?.status ?? options.presetStatus ?? 'new_inquiry',
    supplier_status: existing?.supplier_status ?? 'to_confirm',
    purchase_status: existing?.purchase_status ?? 'needed',
    order_date: existing?.order_date ?? todayPkt(),
    expected_delivery_date: existing?.expected_delivery_date ?? '',
    notes: existing?.notes ?? '',
    customer_notes: existing?.customer_notes ?? '',
    discount: moneyInput(existing?.discount ?? 0),
    delivery_charged: moneyInput(existing?.delivery_charged ?? 0),
    advance_status: existing?.advance_status ?? 'not_requested',
    advance_requested_amount: moneyInput(existing?.advance_requested_amount ?? 0),
    advance_amount: moneyInput(existing?.advance_amount ?? 0),
    advance_requested_at: existing?.advance_requested_at ? existing.advance_requested_at.slice(0, 10) : '',
    advance_received_at: existing?.advance_received_at ? existing.advance_received_at.slice(0, 10) : '',
    courier_name: existing?.courier_name ?? data.settings.default_courier ?? '',
    tracking_number: existing?.tracking_number ?? '',
    booking_date: existing?.booking_date ?? '',
    pickup_status: existing?.pickup_status ?? 'not_booked',
    pickup_date: existing?.pickup_date ?? '',
    delivery_attempts: moneyInput(existing?.delivery_attempts ?? 0),
    actual_courier_cost: moneyInput(existing?.actual_courier_cost ?? null),
    platform_fee: moneyInput(existing?.platform_fee ?? 0),
    payment_fee: moneyInput(existing?.payment_fee ?? 0),
    return_reattempt_cost: moneyInput(existing?.return_reattempt_cost ?? 0),
    other_cost: moneyInput(existing?.other_cost ?? 0),
    other_cost_note: existing?.other_cost_note ?? '',
  }));
  const [items, setItems] = useState<ItemDraft[]>(() =>
    existingItems.length > 0
      ? existingItems.map(itemFromOrder)
      : [
          {
            key: makeKey(),
            product_id: '',
            sku: '',
            title: '',
            qty: '1',
            unit_price: '',
            unit_cost: '',
            purchase_status: 'pending',
          },
        ],
  );
  const [formError, setFormError] = useState<string | null>(null);

  const saving = busyAction === 'save_order';
  const packagingTotal = existing
    ? Number(existing.packaging_total || 0)
    : Number(data.settings.packing_box || 0) +
      Number(data.settings.packing_sticker || 0) +
      Number(data.settings.packing_bag || 0) +
      Number(data.settings.packing_bubble || 0) +
      Number(data.settings.packing_flyer || 0) +
      Number(data.settings.packing_print || 0) +
      Number(data.settings.packing_tape || 0);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function applyCustomer(customerId: string) {
    setSelectedCustomerId(customerId);
    const customer = data.customers.find((row) => row.id === customerId);
    if (!customer) return;
    setForm((prev) => ({
      ...prev,
      customer_name: customer.name,
      customer_phone: customer.phone_display ?? customer.phone,
      customer_phone_display: customer.phone_display ?? '',
      customer_city: customer.city ?? '',
      customer_address: customer.address ?? '',
    }));
  }

  function autofillCustomerByPhone() {
    const key = normalizePhone(form.customer_phone);
    if (key.length < 10) return;
    const match = data.customers.find((customer) => normalizePhone(customer.phone) === key);
    if (!match) return;
    setSelectedCustomerId(match.id);
    setForm((prev) => ({
      ...prev,
      customer_name: prev.customer_name.trim() ? prev.customer_name : match.name,
      customer_phone_display: prev.customer_phone_display.trim() ? prev.customer_phone_display : match.phone_display ?? match.phone,
      customer_city: prev.customer_city.trim() ? prev.customer_city : match.city ?? '',
      customer_address: prev.customer_address.trim() ? prev.customer_address : match.address ?? '',
    }));
  }

  function updateItem(key: string, patch: Partial<ItemDraft>) {
    setItems((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function selectProduct(key: string, productId: string) {
    const product: Product | undefined = data.products.find((row) => row.id === productId);
    if (!product) {
      updateItem(key, { product_id: '', sku: '', title: '' });
      return;
    }
    const costInfo = getProductCostInfo(product, data.trips, data.purchaseItems);
    const baseCost =
      costInfo.landed_cost > 0
        ? costInfo.landed_cost
        : Number(product.purchase_price ?? product.supplier_quoted_price ?? 0);
    const selling = baseCost > 0 ? suggestedPrice(baseCost, Number(data.settings.markup_percent || 0)) : 0;
    updateItem(key, {
      product_id: product.id,
      sku: product.sku,
      title: product.title,
      unit_cost: String(Math.round(baseCost * 100) / 100),
      unit_price: selling > 0 ? String(Math.round(selling)) : '',
    });
  }

  function addItem() {
    setItems((prev) => [
      ...prev,
      {
        key: makeKey(),
        product_id: '',
        sku: '',
        title: '',
        qty: '1',
        unit_price: '',
        unit_cost: '',
        purchase_status: 'pending',
      },
    ]);
  }

  function removeItem(key: string) {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((item) => item.key !== key)));
  }

  const totals = calculateOrderTotals(
    items.map((item) => ({ qty: Number(item.qty || 0), unit_price: Number(item.unit_price || 0) })),
    Number(form.discount || 0),
    Number(form.delivery_charged || 0),
    form.advance_status === 'paid' ? Number(form.advance_amount || 0) : 0,
  );

  async function handleSave() {
    setFormError(null);
    if (!form.customer_name.trim()) {
      setFormError('Customer ka naam likhein.');
      return;
    }
    if (normalizePhone(form.customer_phone).length < 10) {
      setFormError('Customer ka sahi phone number likhein (misal: 03001234567).');
      return;
    }
    if (items.length === 0 || items.some((item) => !item.title.trim())) {
      setFormError('Har item ka watch naam likhein, ya product chunein.');
      return;
    }
    const payload: Record<string, unknown> = {
      ...(existing ? { id: existing.id } : {}),
      order_no: form.order_no.trim(),
      customer_name: form.customer_name.trim(),
      customer_phone: form.customer_phone.trim(),
      customer_phone_display: form.customer_phone_display.trim(),
      customer_city: form.customer_city.trim(),
      customer_address: form.customer_address.trim(),
      source_channel: form.source_channel,
      status: form.status,
      supplier_status: form.supplier_status,
      purchase_status: form.purchase_status,
      order_date: form.order_date,
      expected_delivery_date: form.expected_delivery_date || '',
      notes: form.notes.trim(),
      customer_notes: form.customer_notes.trim(),
      discount: form.discount,
      delivery_charged: form.delivery_charged,
      advance_status: form.advance_status,
      advance_requested_amount: form.advance_requested_amount,
      advance_amount: form.advance_status === 'paid' ? form.advance_amount : '0',
      advance_requested_at: form.advance_requested_at || '',
      advance_received_at: form.advance_status === 'paid' ? form.advance_received_at || '' : '',
      courier_name: form.courier_name.trim(),
      tracking_number: form.tracking_number.trim(),
      booking_date: form.booking_date || '',
      pickup_status: form.pickup_status,
      pickup_date: form.pickup_date || '',
      delivery_attempts: form.delivery_attempts,
      actual_courier_cost: form.actual_courier_cost.trim(),
      platform_fee: form.platform_fee,
      payment_fee: form.payment_fee,
      return_reattempt_cost: form.return_reattempt_cost,
      other_cost: form.other_cost,
      other_cost_note: form.other_cost_note.trim(),
      items: items.map((item) => ({
        ...(item.id ? { id: item.id } : {}),
        product_id: item.product_id,
        sku: item.sku.trim(),
        title: item.title.trim(),
        qty: item.qty,
        unit_price: item.unit_price,
        unit_cost: item.unit_cost,
        purchase_status: item.purchase_status,
      })),
    };
    const result = await runAction('save_order', payload, existing ? 'Order update ho gaya.' : 'Order save ho gaya.');
    if (result.ok) onClose();
  }

  const selectedProductFor = (productId: string) => data.products.find((product) => product.id === productId);

  return (
    <Modal
      title={existing ? `Order edit: ${existing.order_no}` : 'Naya order'}
      subtitle="Customer, watch, advance aur delivery ki tafseel. Advance optional hai."
      onClose={onClose}
      size="lg"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <span className="spinner" aria-hidden="true" /> : null}
            {existing ? 'Update karein' : 'Order save karein'}
          </button>
        </div>
      }
    >
      {formError ? (
        <div className="rl-form-error">
          <IconAlert />
          <span>{formError}</span>
        </div>
      ) : null}

      <div className="rl-form-section">
        <h3 className="rl-form-section-title">Customer</h3>
        <div className="rl-grid rl-grid-3">
          <Field label="Purana customer chunein" hint="Naam ya phone se purani delivery history milegi.">
            <RlSelect value={selectedCustomerId} onChange={(event) => applyCustomer(event.target.value)}>
              <option value="">Naya customer / khud likhein</option>
              {data.customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} — {customer.phone_display ?? customer.phone}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Customer ka naam" required>
            <RlInput
              value={form.customer_name}
              onChange={(event) => update('customer_name', event.target.value)}
              placeholder="Misal: Ahmed Ali"
              maxLength={160}
            />
          </Field>
          <Field label="WhatsApp / phone" required>
            <RlInput
              value={form.customer_phone}
              onChange={(event) => update('customer_phone', event.target.value)}
              onBlur={autofillCustomerByPhone}
              placeholder="03001234567"
              inputMode="tel"
            />
          </Field>
          <Field label="Phone display (optional)" hint="Jaisa customer ne diya, misal +92 300 1234567">
            <RlInput
              value={form.customer_phone_display}
              onChange={(event) => update('customer_phone_display', event.target.value)}
              placeholder="+92 300 1234567"
            />
          </Field>
          <Field label="City">
            <RlInput value={form.customer_city} onChange={(event) => update('customer_city', event.target.value)} placeholder="Misal: Lahore" />
          </Field>
          <Field label="Address">
            <RlInput value={form.customer_address} onChange={(event) => update('customer_address', event.target.value)} placeholder="Poora address" />
          </Field>
        </div>
      </div>

      <div className="rl-form-section">
        <div className="rl-subhead-row">
          <h3 className="rl-form-section-title">Watch items</h3>
          <button type="button" className="btn btn-secondary btn-sm" onClick={addItem}>
            <IconPlus />
            Item add karein
          </button>
        </div>
        <div className="rl-order-items">
          {items.map((item, index) => {
            const product = selectedProductFor(item.product_id);
            const margin = (Number(item.unit_price || 0) - Number(item.unit_cost || 0)) * Number(item.qty || 0);
            return (
              <div key={item.key} className="rl-order-item">
                <div className="rl-order-item-head">
                  <strong>Item {index + 1}</strong>
                  <div className="rl-order-item-head-right">
                    {item.id ? <span className="rl-muted rl-small">Purana item</span> : null}
                    <button
                      type="button"
                      className="rl-icon-btn rl-icon-danger"
                      onClick={() => removeItem(item.key)}
                      disabled={items.length <= 1}
                      aria-label="Item remove karein"
                    >
                      <IconTrash />
                    </button>
                  </div>
                </div>
                <div className="rl-grid rl-grid-3">
                  <Field label="Product (stock se link karein)" hint={product ? `${product.sku} · Available ${product.qty_available}, reserved ${product.qty_reserved}` : 'Custom watch hai to khali chhod dein.'}>
                    <RlSelect value={item.product_id} onChange={(event) => selectProduct(item.key, event.target.value)}>
                      <option value="">Custom watch / product nahi</option>
                      {data.products.map((row) => (
                        <option key={row.id} value={row.id}>
                          {row.sku} — {row.title} ({row.qty_available} available)
                        </option>
                      ))}
                    </RlSelect>
                  </Field>
                  <Field label="Watch ka naam" required>
                    <RlInput
                      value={item.title}
                      onChange={(event) => updateItem(item.key, { title: event.target.value })}
                      placeholder="Brand / model / description"
                      maxLength={240}
                    />
                  </Field>
                  <Field label="SKU / code">
                    <RlInput value={item.sku} onChange={(event) => updateItem(item.key, { sku: event.target.value })} placeholder="Misal: RL-001" />
                  </Field>
                  <Field label="Quantity">
                    <RlInput
                      type="number"
                      min={1}
                      step={1}
                      value={item.qty}
                      onChange={(event) => updateItem(item.key, { qty: event.target.value })}
                    />
                  </Field>
                  <Field label="Selling price (per watch)">
                    <RlInput
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.unit_price}
                      onChange={(event) => updateItem(item.key, { unit_price: event.target.value })}
                      placeholder="Rs"
                    />
                  </Field>
                  <Field label="Actual item cost (per watch)" hint="Profit isi cost se nikalta hai.">
                    <RlInput
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.unit_cost}
                      onChange={(event) => updateItem(item.key, { unit_cost: event.target.value })}
                      placeholder="Rs"
                    />
                  </Field>
                  <Field label="Item purchase status">
                    <RlSelect
                      value={item.purchase_status}
                      onChange={(event) => updateItem(item.key, { purchase_status: event.target.value as ItemPurchaseStatus })}
                    >
                      {ITEM_PURCHASE_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {ITEM_PURCHASE_STATUS_LABELS[status]}
                        </option>
                      ))}
                    </RlSelect>
                  </Field>
                  <div className="rl-order-item-margin">
                    <span>Line margin (before other costs)</span>
                    <strong>{formatRs(margin)}</strong>
                  </div>
                </div>
                {product && product.source_method === 'order_first' && Number(product.qty_available) === 0 ? (
                  <p className="rl-inline-warning">
                    <IconAlert /> Ye order-first product hai. Stock tab reserve hoga jab supplier confirm karega / status aage barhega.
                  </p>
                ) : null}
                {product && product.source_method === 'stock_first' && Number(product.qty_available) < Number(item.qty || 0) ? (
                  <p className="rl-inline-warning">
                    <IconAlert /> Stock-first product mein sirf {product.qty_available} available hain. Order confirm karne se pehle stock check karein.
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="rl-form-section">
        <h3 className="rl-form-section-title">Order, payment aur advance</h3>
        <div className="rl-grid rl-grid-3">
          <Field label="Order number" hint="Khali chhodein to system naya number banayega.">
            <RlInput value={form.order_no} onChange={(event) => update('order_no', event.target.value)} placeholder="Auto" maxLength={60} />
          </Field>
          <Field label="Order status">
            <RlSelect value={form.status} onChange={(event) => update('status', event.target.value as OrderStatus)}>
              {ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {ORDER_STATUS_LABELS[status]}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Order date">
            <RlInput type="date" value={form.order_date} onChange={(event) => update('order_date', event.target.value)} />
          </Field>
          <Field label="Order kahan se aaya">
            <RlSelect value={form.source_channel} onChange={(event) => update('source_channel', event.target.value as Channel)}>
              {CHANNELS.map((channel) => (
                <option key={channel} value={channel}>
                  {CHANNEL_LABELS[channel]}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Expected delivery date">
            <RlInput type="date" value={form.expected_delivery_date} onChange={(event) => update('expected_delivery_date', event.target.value)} />
          </Field>
          <Field label="Discount">
            <RlInput type="number" min={0} step="0.01" value={form.discount} onChange={(event) => update('discount', event.target.value)} />
          </Field>
          <Field label="Delivery charge (customer se liya)">
            <RlInput type="number" min={0} step="0.01" value={form.delivery_charged} onChange={(event) => update('delivery_charged', event.target.value)} />
          </Field>
          <Field label="Supplier status">
            <RlSelect value={form.supplier_status} onChange={(event) => update('supplier_status', event.target.value as SupplierStatus)}>
              {SUPPLIER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {SUPPLIER_STATUS_LABELS[status]}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Purchase status">
            <RlSelect value={form.purchase_status} onChange={(event) => update('purchase_status', event.target.value as PurchaseStatus)}>
              {PURCHASE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PURCHASE_STATUS_LABELS[status]}
                </option>
              ))}
            </RlSelect>
          </Field>
        </div>

        <div className="rl-grid rl-grid-4 rl-gap-top">
          <Field label="Advance status">
            <RlSelect value={form.advance_status} onChange={(event) => update('advance_status', event.target.value as AdvanceStatus)}>
              {ADVANCE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {ADVANCE_STATUS_LABELS[status]}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Advance requested (Rs)">
            <RlInput
              type="number"
              min={0}
              step="0.01"
              value={form.advance_requested_amount}
              onChange={(event) => update('advance_requested_amount', event.target.value)}
            />
          </Field>
          <Field label="Advance received (Rs)" hint={form.advance_status === 'paid' ? 'Customer se mila hua amount.' : 'Sirf "Mil gaya" par count hota hai.'}>
            <RlInput
              type="number"
              min={0}
              step="0.01"
              value={form.advance_amount}
              onChange={(event) => update('advance_amount', event.target.value)}
              disabled={form.advance_status !== 'paid'}
            />
          </Field>
          <Field label="Advance requested date">
            <RlInput type="date" value={form.advance_requested_at} onChange={(event) => update('advance_requested_at', event.target.value)} />
          </Field>
          <Field label="Advance received date">
            <RlInput
              type="date"
              value={form.advance_received_at}
              onChange={(event) => update('advance_received_at', event.target.value)}
              disabled={form.advance_status !== 'paid'}
            />
          </Field>
          <div className="rl-field rl-field-end">
            <span className="rl-label">Advance ki policy</span>
            <p className="rl-hint">Advance optional hai. Na dene par order reject nahi hoga.</p>
          </div>
        </div>
      </div>

      <div className="rl-form-section">
        <h3 className="rl-form-section-title">Courier aur delivery</h3>
        <div className="rl-grid rl-grid-3">
          <Field label="Courier company">
            <RlInput value={form.courier_name} onChange={(event) => update('courier_name', event.target.value)} placeholder="Misal: PostEx" />
          </Field>
          <Field label="Tracking number">
            <RlInput value={form.tracking_number} onChange={(event) => update('tracking_number', event.target.value)} />
          </Field>
          <Field label="Pickup / courier status">
            <RlSelect value={form.pickup_status} onChange={(event) => update('pickup_status', event.target.value as PickupStatus)}>
              {PICKUP_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PICKUP_STATUS_LABELS[status]}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Booking date">
            <RlInput type="date" value={form.booking_date} onChange={(event) => update('booking_date', event.target.value)} />
          </Field>
          <Field label="Pickup date">
            <RlInput type="date" value={form.pickup_date} onChange={(event) => update('pickup_date', event.target.value)} />
          </Field>
          <Field label="Delivery attempts">
            <RlInput
              type="number"
              min={0}
              step={1}
              value={form.delivery_attempts}
              onChange={(event) => update('delivery_attempts', event.target.value)}
            />
          </Field>
        </div>
      </div>

      <details className="rl-details" open={Boolean(existing && (Number(existing.actual_courier_cost) > 0 || Number(existing.platform_fee) > 0 || Number(existing.payment_fee) > 0 || Number(existing.other_cost) > 0))}>
        <summary>Actual costs (final profit ke liye — baad mein bhi bhar sakte hain)</summary>
        <div className="rl-grid rl-grid-4">
          <Field label="Actual courier cost" hint="Khali = abhi unknown (profit estimated rahega).">
            <RlInput
              type="number"
              min={0}
              step="0.01"
              value={form.actual_courier_cost}
              onChange={(event) => update('actual_courier_cost', event.target.value)}
              placeholder="Rs"
            />
          </Field>
          <Field label="Platform fee">
            <RlInput type="number" min={0} step="0.01" value={form.platform_fee} onChange={(event) => update('platform_fee', event.target.value)} />
          </Field>
          <Field label="Payment / COD fee">
            <RlInput type="number" min={0} step="0.01" value={form.payment_fee} onChange={(event) => update('payment_fee', event.target.value)} />
          </Field>
          <Field label="Return / reattempt cost">
            <RlInput type="number" min={0} step="0.01" value={form.return_reattempt_cost} onChange={(event) => update('return_reattempt_cost', event.target.value)} />
          </Field>
          <Field label="Other cost">
            <RlInput type="number" min={0} step="0.01" value={form.other_cost} onChange={(event) => update('other_cost', event.target.value)} />
          </Field>
          <Field label="Other cost note" className="rl-span-2">
            <RlInput value={form.other_cost_note} onChange={(event) => update('other_cost_note', event.target.value)} placeholder="Misal: gift wrap, extra packing" />
          </Field>
        </div>
      </details>

      <div className="rl-form-section">
        <h3 className="rl-form-section-title">Notes</h3>
        <div className="rl-grid rl-grid-2">
          <Field label="Customer notes / instructions">
            <RlTextarea value={form.customer_notes} onChange={(event) => update('customer_notes', event.target.value)} rows={2} placeholder="Customer ne kya kaha, kya promise kiya..." />
          </Field>
          <Field label="Internal notes">
            <RlTextarea value={form.notes} onChange={(event) => update('notes', event.target.value)} rows={2} placeholder="Sirf aapke liye notes" />
          </Field>
        </div>
      </div>

      <div className="rl-order-total-box">
        <div>
          <span>Items subtotal</span>
          <strong>{formatRs(totals.itemsSubtotal)}</strong>
        </div>
        <div>
          <span>Discount</span>
          <strong>- {formatRs(Number(form.discount || 0))}</strong>
        </div>
        <div>
          <span>Delivery charged</span>
          <strong>+ {formatRs(Number(form.delivery_charged || 0))}</strong>
        </div>
        <div className="rl-order-total-main">
          <span>Order total</span>
          <strong>{formatRs(totals.total)}</strong>
        </div>
        <div>
          <span>Advance received</span>
          <strong>{formatRs(form.advance_status === 'paid' ? Number(form.advance_amount || 0) : 0)}</strong>
        </div>
        <div>
          <span>COD / baqi amount</span>
          <strong>{formatRs(totals.codAmount)}</strong>
        </div>
        <div>
          <span>Packing cost (order par snapshot)</span>
          <strong>{formatRs(packagingTotal)}</strong>
        </div>
        {!existing ? (
          <p className="rl-order-total-note">
            Packing cost order ke waqt snapshot ho jaati hai; settings baad mein badalne se purane order ka hisaab nahi badlega.
          </p>
        ) : (
          <p className="rl-order-total-note">Packing snapshot: {Object.entries(existing.packaging_snapshot || {}).filter(([key]) => key !== 'total').map(([key, value]) => `${key} ${formatRs(Number(value))}`).join(', ') || '—'}</p>
        )}
      </div>

      <InfoNote tone="slate">
        Ad cost campaign allocations se, aur baqi final profit actual item cost + packing + courier + fees + return/other costs se nikalta hai. <strong>40% markup sirf suggested price hai, net profit nahi.</strong>
      </InfoNote>
    </Modal>
  );
}
