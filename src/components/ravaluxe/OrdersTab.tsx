'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  IconAlert,
  IconCalendar,
  IconClipboard,
  IconClock,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconSend,
  IconStorefront,
} from '@/components/Icons';
import {
  ADVANCE_STATUS_LABELS,
  CHANNEL_LABELS,
  ITEM_PURCHASE_STATUS_LABELS,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  PICKUP_STATUS_LABELS,
  PURCHASE_STATUS_LABELS,
  SUPPLIER_STATUS_LABELS,
  type OrderStatus,
} from '@/lib/ravaluxe/constants';
import {
  formatPktDate,
  formatPktDateTime,
  formatRs,
  getOrderProfit,
  normalizePhone,
} from '@/lib/ravaluxe/calculations';
import type { Customer, Order, OrderItem } from '@/lib/ravaluxe/types';
import {
  Badge,
  CheckLine,
  ConfirmDialog,
  CopyButton,
  DeleteButton,
  EmptyState,
  Field,
  InfoNote,
  MediaManager,
  Modal,
  RlInput,
  RlSelect,
  RlTextarea,
  StatCard,
  useRavaluxe,
  type Tone,
} from './shared';

type View = 'orders' | 'customers' | 'history';

const HISTORY_STATUSES: OrderStatus[] = [
  'delivered',
  'delivery_failed',
  'return_initiated',
  'returned',
  'cancelled',
];

const POSTEX_BOOKING_BLOCKED_STATUSES: OrderStatus[] = [
  'delivered',
  'cancelled',
  'returned',
  'return_initiated',
  'delivery_failed',
];

type PostExPickupOption = {
  addressCode: string;
  cityName: string;
  address: string;
};

type PostExTrackingHistoryItem = {
  code: string;
  message: string;
  date: string;
};

type PostExTrackingDetail = {
  label: string;
  value: string;
};

type PostExTrackingView = {
  trackingNumber: string;
  status: string;
  statusCode: string;
  history: PostExTrackingHistoryItem[];
  details: PostExTrackingDetail[];
};

type PostExRawResult =
  | { ok: true; record: Record<string, unknown> }
  | { ok: false; error: string };

async function postExRawRequest(action: string, payload: Record<string, unknown>): Promise<PostExRawResult> {
  try {
    const response = await fetch('/api/ravaluxe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, payload }),
      cache: 'no-store',
    });
    let parsed: unknown = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }
    const record =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    if (response.status === 401) {
      return { ok: false, error: 'Session khatam ho gaya. Dobara login karein.' };
    }
    if (!response.ok || !record || record.ok !== true) {
      return {
        ok: false,
        error:
          record && typeof record.error === 'string' && record.error.trim()
            ? record.error
            : `PostEx request fail ho gayi (${response.status}). Dobara try karein.`,
      };
    }
    return { ok: true, record };
  } catch {
    return { ok: false, error: 'Server se rabta nahi ho raha. Internet check karein aur dobara try karein.' };
  }
}

function parsePostExPickupOptions(record: Record<string, unknown>): {
  pickups: PostExPickupOption[];
  defaultPickupCode: string | null;
} {
  const nested =
    record.data && typeof record.data === 'object' && !Array.isArray(record.data)
      ? (record.data as Record<string, unknown>)
      : record;
  const rawPickups = Array.isArray(nested.pickups) ? nested.pickups : [];
  const pickups: PostExPickupOption[] = [];
  for (const entry of rawPickups) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    const addressCode = typeof item.addressCode === 'string' ? item.addressCode.trim() : '';
    if (!addressCode) continue;
    pickups.push({
      addressCode,
      cityName: typeof item.cityName === 'string' ? item.cityName.trim() : '',
      address: typeof item.address === 'string' ? item.address.trim() : '',
    });
  }
  const rawDefault = typeof nested.defaultPickupCode === 'string' ? nested.defaultPickupCode.trim() : '';
  return {
    pickups,
    defaultPickupCode: rawDefault && pickups.some((pickup) => pickup.addressCode === rawDefault) ? rawDefault : null,
  };
}

function parsePostExTracking(record: Record<string, unknown>): PostExTrackingView | null {
  const rawTracking = record.tracking;
  if (!rawTracking || typeof rawTracking !== 'object' || Array.isArray(rawTracking)) return null;
  const tracking = rawTracking as Record<string, unknown>;
  const trackingNumber = typeof tracking.trackingNumber === 'string' ? tracking.trackingNumber.trim() : '';
  if (!trackingNumber) return null;
  const rawHistory = Array.isArray(tracking.history) ? tracking.history : [];
  const history: PostExTrackingHistoryItem[] = [];
  for (const entry of rawHistory) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    history.push({
      code: typeof item.code === 'string' ? item.code : '',
      message: typeof item.message === 'string' ? item.message : '',
      date: typeof item.date === 'string' ? item.date : '',
    });
  }
  const rawDetails = Array.isArray(tracking.details) ? tracking.details : [];
  const details: PostExTrackingDetail[] = [];
  for (const entry of rawDetails) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;
    if (typeof item.label !== 'string' || typeof item.value !== 'string') continue;
    details.push({ label: item.label, value: item.value });
  }
  return {
    trackingNumber,
    status: typeof tracking.status === 'string' && tracking.status.trim() ? tracking.status.trim() : 'PostEx status update',
    statusCode: typeof tracking.statusCode === 'string' ? tracking.statusCode : '',
    history,
    details,
  };
}

function postExOrderIssue(order: Order, items: OrderItem[]): string | null {
  if (order.tracking_number && order.tracking_number.trim()) {
    return 'Is order par pehle se tracking number hai. Duplicate PostEx booking nahi hogi.';
  }
  if (POSTEX_BOOKING_BLOCKED_STATUSES.includes(order.status)) {
    return 'Closed ya failed delivery order ke liye nayi PostEx shipment book nahi hoti.';
  }
  const pieces = items.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.qty) || 0)), 0);
  if (items.length === 0 || pieces <= 0) {
    return 'Order mein watch items aur quantity add karein; phir PostEx booking hogi.';
  }
  if (!order.customer_name.trim()) return 'Customer ka naam missing hai. Order edit karein.';
  const phone = normalizePhone(order.customer_phone ?? '');
  if (!/^03\d{9}$/.test(phone)) {
    return 'PostEx ke liye customer phone 03xxxxxxxxx format mein hona chahiye. Order edit karke phone theek karein.';
  }
  if (!(order.customer_city ?? '').trim()) return 'Customer ki city missing hai. PostEx booking se pehle order edit karein.';
  if (!(order.customer_address ?? '').trim()) {
    return 'Customer ka delivery address missing hai. PostEx booking se pehle order edit karein.';
  }
  const cod = Number(order.cod_amount);
  if (!Number.isFinite(cod) || cod < 0) return 'Order ka COD amount sahi nahi hai. Order edit karein.';
  return null;
}

function postExTrackingTone(tracking: PostExTrackingView): Tone {
  if (tracking.statusCode === '0005') return 'emerald';
  if (tracking.statusCode === '0002' || tracking.statusCode === '0006' || tracking.statusCode === '0007') return 'rose';
  if (tracking.statusCode === '0008') return 'amber';
  return 'sky';
}

function orderMatchesSearch(order: Order, items: Array<{ title: string; sku: string | null }>, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    order.order_no,
    order.customer_name,
    order.customer_phone,
    order.customer_phone_display ?? '',
    order.tracking_number ?? '',
    order.courier_name ?? '',
    order.customer_city ?? '',
    ...items.map((item) => `${item.title} ${item.sku ?? ''}`),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

function OrderStatusTone({ status }: { status: OrderStatus }) {
  return <Badge tone={ORDER_STATUS_TONES[status] as Tone}>{ORDER_STATUS_LABELS[status]}</Badge>;
}

export default function OrdersTab() {
  const { data, runAction, busyAction, openOrderForm } = useRavaluxe();
  const [view, setView] = useState<View>('orders');

  const ordersWithItems = useMemo(() => {
    return data.orders.map((order) => ({
      order,
      items: data.orderItems.filter((item) => item.order_id === order.id),
    }));
  }, [data.orders, data.orderItems]);

  return (
    <div className="rl-tab-stack">
      <div className="rl-section-head">
        <div>
          <h2>Orders, customers aur delivery history</h2>
          <p className="rl-muted">Har order ka status, advance, items stock aur profit ek hi jagah.</p>
        </div>
        <div className="rl-head-actions">
          <a className="btn btn-ghost btn-sm" href="/api/ravaluxe/export?format=csv&type=orders">
            Orders CSV
          </a>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openOrderForm()}>
            <IconPlus />
            Naya order
          </button>
        </div>
      </div>

      <div className="rl-subtabs" role="tablist" aria-label="Orders views">
        <button type="button" className={view === 'orders' ? 'is-active' : ''} onClick={() => setView('orders')}>
          <IconClipboard />
          Orders
          <span>{data.orders.length}</span>
        </button>
        <button type="button" className={view === 'customers' ? 'is-active' : ''} onClick={() => setView('customers')}>
          <IconStorefront />
          Customers
          <span>{data.customers.length}</span>
        </button>
        <button type="button" className={view === 'history' ? 'is-active' : ''} onClick={() => setView('history')}>
          <IconCalendar />
          Delivery history
          <span>{data.orders.filter((order) => HISTORY_STATUSES.includes(order.status)).length}</span>
        </button>
      </div>

      {view === 'orders' ? <OrdersView ordersWithItems={ordersWithItems} /> : null}
      {view === 'customers' ? <CustomersView /> : null}
      {view === 'history' ? <DeliveryHistory ordersWithItems={ordersWithItems} /> : null}
    </div>
  );
}

function OrdersView({
  ordersWithItems,
}: {
  ordersWithItems: Array<{ order: Order; items: OrderItem[] }>;
}) {
  const { data, runAction, busyAction, openOrderForm } = useRavaluxe();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [visibleCount, setVisibleCount] = useState(20);
  const [statusDialog, setStatusDialog] = useState<{ order: Order; nextStatus: OrderStatus } | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [postexDialog, setPostexDialog] = useState<{ mode: 'book' | 'track'; order: Order; items: OrderItem[] } | null>(null);

  const filtered = useMemo(() => {
    return ordersWithItems
      .filter(({ order, items }) => {
        if (statusFilter !== 'all' && order.status !== statusFilter) return false;
        return orderMatchesSearch(order, items, search);
      })
      .sort((a, b) => {
        if (a.order.order_date !== b.order.order_date) return a.order.order_date < b.order.order_date ? 1 : -1;
        return a.order.created_at < b.order.created_at ? 1 : -1;
      });
  }, [ordersWithItems, search, statusFilter]);

  const shown = filtered.slice(0, visibleCount);
  const totalValue = filtered.reduce((sum, { order }) => sum + Number(order.total || 0), 0);
  const totalOpenValue = filtered
    .filter(({ order }) => !['delivered', 'cancelled', 'returned'].includes(order.status))
    .reduce((sum, { order }) => sum + Number(order.total || 0), 0);

  function requestStatus(order: Order, nextStatus: OrderStatus) {
    if (nextStatus === order.status) return;
    setStatusNote('');
    setStatusDialog({ order, nextStatus });
  }

  async function confirmStatus() {
    if (!statusDialog) return;
    const result = await runAction(
      'update_order_status',
      { id: statusDialog.order.id, status: statusDialog.nextStatus, note: statusNote.trim() },
      'Order status update ho gaya.',
    );
    if (result.ok) setStatusDialog(null);
  }

  return (
    <>
      <div className="rl-toolbar">
        <RlInput
          placeholder="Search: order no, customer, phone, watch, tracking..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Orders search"
        />
        <RlSelect
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as 'all' | OrderStatus)}
          aria-label="Status filter"
        >
          <option value="all">Sab statuses</option>
          {ORDER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {ORDER_STATUS_LABELS[status]}
            </option>
          ))}
        </RlSelect>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            setSearch('');
            setStatusFilter('all');
          }}
        >
          Clear
        </button>
      </div>

      <div className="rl-stat-grid rl-stat-grid-3">
        <StatCard label="Filtered orders" value={filtered.length} sub={`Total ${ordersWithItems.length} orders`} tone="sky" />
        <StatCard label="Filtered total value" value={formatRs(totalValue)} tone="neutral" />
        <StatCard label="Open orders value" value={formatRs(totalOpenValue)} sub="Delivered / cancelled / returned ke ilawa" tone="amber" />
      </div>

      {shown.length === 0 ? (
        <EmptyState
          icon={<IconClipboard />}
          title={ordersWithItems.length === 0 ? 'Abhi koi order nahi' : 'Koi order match nahi hua'}
          text={
            ordersWithItems.length === 0
              ? 'Pehla order add karein. Customer ki history aur stock automatically link ho jayenge.'
              : 'Search ya status filter badal kar dobara dekhein.'
          }
          action={
            ordersWithItems.length === 0 ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openOrderForm()}>
                <IconPlus />
                Naya order
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="rl-order-list">
          {shown.map(({ order, items }) => {
            const profit = getOrderProfit(order, data.orderItems, data.allocations);
            const history = data.orderHistory
              .filter((entry) => entry.order_id === order.id)
              .sort((a, b) => (a.created_at > b.created_at ? 1 : -1));
            const allocations = data.allocations.filter((allocation) => allocation.order_id === order.id);
            const itemsPreview = items.map((item) => `${item.title} × ${item.qty}`).join(', ');
            const hasTracking = Boolean(order.tracking_number && order.tracking_number.trim());
            const isPostExCourier = !order.courier_name || /postex/i.test(order.courier_name);
            const bookingBlockedByStatus = POSTEX_BOOKING_BLOCKED_STATUSES.includes(order.status);
            return (
              <article key={order.id} className="rl-order-card">
                <div className="rl-order-head">
                  <div className="rl-order-title">
                    <div className="rl-chips">
                      <strong>{order.order_no}</strong>
                      <OrderStatusTone status={order.status} />
                      <Badge tone={order.advance_status === 'paid' ? 'emerald' : order.advance_status === 'requested' || order.advance_status === 'no_reply' ? 'amber' : 'slate'}>
                        {ADVANCE_STATUS_LABELS[order.advance_status]}
                      </Badge>
                      <Badge tone="slate">{CHANNEL_LABELS[order.source_channel]}</Badge>
                    </div>
                    <p className="rl-order-customer">
                      {order.customer_name} · {order.customer_phone_display ?? order.customer_phone}
                      {order.customer_city ? ` · ${order.customer_city}` : ''}
                    </p>
                    <p className="rl-muted rl-small">
                      {formatPktDate(order.order_date)} · {items.length} item(s){itemsPreview ? ` · ${itemsPreview}` : ''}
                    </p>
                  </div>
                  <div className="rl-order-side">
                    <div className="rl-order-amount">{formatRs(order.total)}</div>
                    <div className="rl-order-actions">
                      <RlSelect
                        className="rl-status-select"
                        value={order.status}
                        aria-label={`${order.order_no} status`}
                        onChange={(event) => requestStatus(order, event.target.value as OrderStatus)}
                        disabled={busyAction === 'update_order_status'}
                      >
                        {ORDER_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {ORDER_STATUS_LABELS[status]}
                          </option>
                        ))}
                      </RlSelect>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openOrderForm({ order })}>
                        <IconPencil />
                        Edit
                      </button>
                    </div>
                  </div>
                </div>

                <div className="rl-order-meta">
                  <span>Total: <strong>{formatRs(order.total)}</strong></span>
                  <span>Advance: <strong>{formatRs(order.advance_amount)}</strong></span>
                  <span>COD: <strong>{formatRs(order.cod_amount)}</strong></span>
                  <span>Profit: <strong>{formatRs(profit.profit)}</strong> <em>({profit.status === 'final' ? 'final' : profit.status === 'incomplete' ? 'incomplete' : 'estimated'})</em></span>
                </div>

                <details className="rl-order-details">
                  <summary>Poori tafseel, items, profit aur screenshots</summary>
                  <div className="rl-detail-body">
                    <div className="rl-detail-grid">
                      <div><span>Supplier status</span><strong>{SUPPLIER_STATUS_LABELS[order.supplier_status]}</strong></div>
                      <div><span>Purchase status</span><strong>{PURCHASE_STATUS_LABELS[order.purchase_status]}</strong></div>
                      <div><span>Pickup / courier status</span><strong>{PICKUP_STATUS_LABELS[order.pickup_status]}</strong></div>
                      <div><span>Courier</span><strong>{order.courier_name || '—'}</strong></div>
                      <div><span>Tracking number</span><strong>{order.tracking_number || '—'}</strong></div>
                      <div><span>Expected delivery</span><strong>{formatPktDate(order.expected_delivery_date)}</strong></div>
                      <div><span>Booking date</span><strong>{formatPktDate(order.booking_date)}</strong></div>
                      <div><span>Pickup date</span><strong>{formatPktDate(order.pickup_date)}</strong></div>
                      <div><span>Delivered at</span><strong>{formatPktDateTime(order.delivered_at)}</strong></div>
                      <div><span>Delivery attempts</span><strong>{order.delivery_attempts}</strong></div>
                      <div><span>Advance requested</span><strong>{formatRs(order.advance_requested_amount)}</strong></div>
                      <div><span>Advance received</span><strong>{formatRs(order.advance_amount)}</strong></div>
                      <div><span>Advance requested date</span><strong>{formatPktDate(order.advance_requested_at)}</strong></div>
                      <div><span>Advance received date</span><strong>{formatPktDate(order.advance_received_at)}</strong></div>
                      <div><span>Packing snapshot</span><strong>{formatRs(order.packaging_total)}</strong></div>
                      <div><span>Packaging detail</span><strong>{Object.entries(order.packaging_snapshot || {}).filter(([key]) => key !== 'total').map(([key, value]) => `${key} ${formatRs(Number(value))}`).join(', ') || '—'}</strong></div>
                    </div>

                    <div className="rl-postex-box">
                      <div className="rl-subhead-row">
                        <h4 className="rl-subtitle">PostEx shipment</h4>
                        <Badge tone={hasTracking ? 'sky' : data.integrations.postexConfigured ? 'slate' : 'amber'}>
                          {hasTracking
                            ? 'Tracking saved'
                            : data.integrations.postexConfigured
                              ? 'Official API connected'
                              : 'Manual portal'}
                        </Badge>
                      </div>
                      {!data.integrations.postexConfigured ? (
                        <p className="rl-inline-warning">
                          <IconAlert /> Official PostEx API connected nahi hai. <code>POSTEX_API_TOKEN</code> server par set karein; tab tak PostEx portal se manually book/track karein.
                        </p>
                      ) : null}
                      <div className="rl-inline-actions">
                        {hasTracking && isPostExCourier ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setPostexDialog({ mode: 'track', order, items })}
                            disabled={!data.integrations.postexConfigured}
                          >
                            <IconRefresh />
                            PostEx tracking check karein
                          </button>
                        ) : null}
                        {!hasTracking ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => setPostexDialog({ mode: 'book', order, items })}
                            disabled={!data.integrations.postexConfigured || bookingBlockedByStatus}
                          >
                            <IconSend />
                            PostEx se book karein
                          </button>
                        ) : null}
                      </div>
                      {hasTracking && !isPostExCourier ? (
                        <p className="rl-muted rl-small">
                          Tracking number saved hai, lekin courier PostEx nahi ({order.courier_name}). Tracking us courier ke portal se check karein.
                        </p>
                      ) : null}
                      {!hasTracking && bookingBlockedByStatus ? (
                        <p className="rl-muted rl-small">Closed ya failed delivery order ke liye nayi PostEx shipment book nahi hoti.</p>
                      ) : null}
                      {!hasTracking && !bookingBlockedByStatus ? (
                        <p className="rl-muted rl-small">
                          Booking se pehle pickup address, customer phone, city aur COD modal mein verify hote hain. Confirm karne par hi request jati hai.
                        </p>
                      ) : null}
                    </div>

                    <h4 className="rl-subtitle">Watch items</h4>
                    <div className="rl-table-wrap">
                      <table className="rl-table">
                        <thead>
                          <tr>
                            <th>Watch</th>
                            <th>SKU</th>
                            <th>Qty</th>
                            <th>Selling</th>
                            <th>Cost</th>
                            <th>Purchase</th>
                            <th>Stock</th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item) => (
                            <tr key={item.id}>
                              <td>{item.title}</td>
                              <td>{item.sku || '—'}</td>
                              <td>{item.qty}</td>
                              <td>{formatRs(item.unit_price)}</td>
                              <td>{formatRs(item.unit_cost)}</td>
                              <td>{ITEM_PURCHASE_STATUS_LABELS[item.purchase_status]}</td>
                              <td>{item.stock_state}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="rl-profit-box">
                      <div className="rl-subhead-row">
                        <h4 className="rl-subtitle">Profit breakdown</h4>
                        <Badge tone={profit.status === 'final' ? 'emerald' : profit.status === 'incomplete' ? 'rose' : 'amber'}>
                          {profit.status === 'final' ? 'Final profit' : profit.status === 'incomplete' ? 'Incomplete — cost missing' : 'Estimated profit'}
                        </Badge>
                      </div>
                      <div className="rl-profit-grid">
                        <div><span>Revenue</span><strong>{formatRs(profit.revenue)}</strong></div>
                        <div><span>Item cost</span><strong>{formatRs(profit.itemCost)}</strong></div>
                        <div><span>Packing</span><strong>{formatRs(profit.packagingCost)}</strong></div>
                        <div><span>Courier actual</span><strong>{profit.courierMissing ? 'Unknown' : formatRs(profit.courierCost)}</strong></div>
                        <div><span>Ad cost (allocated)</span><strong>{formatRs(profit.adCost)}</strong></div>
                        <div><span>Platform fee</span><strong>{formatRs(profit.platformFee)}</strong></div>
                        <div><span>Payment / COD fee</span><strong>{formatRs(profit.paymentFee)}</strong></div>
                        <div><span>Return / reattempt</span><strong>{formatRs(profit.returnReattemptCost)}</strong></div>
                        <div><span>Other cost</span><strong>{formatRs(profit.otherCost)}</strong></div>
                        <div><span>Total cost</span><strong>{formatRs(profit.totalCost)}</strong></div>
                        <div className="rl-profit-main"><span>Profit</span><strong>{formatRs(profit.profit)}</strong></div>
                        <div><span>Margin</span><strong>{profit.marginPercent}%</strong></div>
                      </div>
                      {profit.missing.length > 0 ? (
                        <p className="rl-inline-warning">
                          <IconAlert /> {profit.missing.join(' ')}
                        </p>
                      ) : null}
                      {allocations.length > 0 ? (
                        <p className="rl-muted rl-small">
                          Ad allocations: {allocations.map((allocation) => `${formatRs(allocation.amount)}`).join(' + ')} — Ads tab se manage karein.
                        </p>
                      ) : null}
                      {order.other_cost_note ? <p className="rl-muted rl-small">Other cost note: {order.other_cost_note}</p> : null}
                    </div>

                    <div className="rl-two-col">
                      <div>
                        <h4 className="rl-subtitle">Notes</h4>
                        <p className="rl-text-block"><strong>Customer:</strong> {order.customer_notes || '—'}</p>
                        <p className="rl-text-block"><strong>Internal:</strong> {order.notes || '—'}</p>
                        <h4 className="rl-subtitle rl-gap-top">Status history</h4>
                        {history.length === 0 ? (
                          <p className="rl-muted rl-small">Koi history nahi.</p>
                        ) : (
                          <ul className="rl-timeline">
                            {history.map((entry) => (
                              <li key={entry.id}>
                                <span>{formatPktDateTime(entry.created_at)}</span>
                                <strong>{ORDER_STATUS_LABELS[entry.status as OrderStatus] ?? entry.status}</strong>
                                {entry.note ? <em>{entry.note}</em> : null}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div>
                        <MediaManager
                          orderId={order.id}
                          defaultUsage="order_screenshot"
                          title="Order screenshots / attachments"
                        />
                      </div>
                    </div>

                    <div className="rl-danger-zone">
                      <div>
                        <strong>Order delete karein</strong>
                        <p className="rl-muted rl-small">Reserved stock wapas available ho jayega aur order ki media bhi delete hogi. Ye wapas nahi aata.</p>
                      </div>
                      <DeleteButton
                        compact={false}
                        label="Order delete"
                        title="Order delete karein?"
                        message={`${order.order_no} — ${order.customer_name}. Stock reserve wapas release hoga aur screenshots delete honge.`}
                        onConfirm={() => runAction('delete_order', { id: order.id }, 'Order delete ho gaya.')}
                      />
                    </div>
                  </div>
                </details>
              </article>
            );
          })}
          {filtered.length > shown.length ? (
            <button type="button" className="btn btn-ghost btn-sm rl-center-btn" onClick={() => setVisibleCount((count) => count + 20)}>
              Aur orders dikhayein ({filtered.length - shown.length} baqi)
            </button>
          ) : null}
        </div>
      )}

      {statusDialog ? (
        <ConfirmDialog
          title="Order status badlein?"
          message={`${statusDialog.order.order_no} ko "${ORDER_STATUS_LABELS[statusDialog.nextStatus]}" karein? Stock reservation / sold / returned is status ke mutabiq update ho sakta hai.`}
          confirmLabel="Status update karein"
          busy={busyAction === 'update_order_status'}
          onClose={() => setStatusDialog(null)}
          onConfirm={confirmStatus}
        >
          <div className="rl-status-dialog-info">
            <span>Purana status:</span> <Badge tone={ORDER_STATUS_TONES[statusDialog.order.status] as Tone}>{ORDER_STATUS_LABELS[statusDialog.order.status]}</Badge>
            <span>Naya status:</span> <Badge tone={ORDER_STATUS_TONES[statusDialog.nextStatus] as Tone}>{ORDER_STATUS_LABELS[statusDialog.nextStatus]}</Badge>
          </div>
          <Field label="Note (optional)">
            <RlTextarea
              rows={2}
              value={statusNote}
              onChange={(event) => setStatusNote(event.target.value)}
              placeholder="Misal: Supplier ne kal confirm kiya, customer ne advance bhej diya..."
              maxLength={500}
            />
          </Field>
        </ConfirmDialog>
      ) : null}

      {postexDialog?.mode === 'book' ? (
        <PostExBookingModal
          order={postexDialog.order}
          items={postexDialog.items}
          onClose={() => setPostexDialog(null)}
        />
      ) : null}
      {postexDialog?.mode === 'track' ? (
        <PostExTrackingModal
          order={postexDialog.order}
          onClose={() => setPostexDialog(null)}
        />
      ) : null}
    </>
  );
}

function PostExBookingModal({
  order,
  items,
  onClose,
}: {
  order: Order;
  items: OrderItem[];
  onClose: () => void;
}) {
  const { runAction, busyAction } = useRavaluxe();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pickups, setPickups] = useState<PostExPickupOption[]>([]);
  const [selectedPickupCode, setSelectedPickupCode] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadPickups() {
      setLoading(true);
      setLoadError(null);
      const result = await postExRawRequest('postex_options', {});
      if (!active) return;
      if (!result.ok) {
        setPickups([]);
        setSelectedPickupCode('');
        setLoadError(result.error);
        setLoading(false);
        return;
      }
      const parsed = parsePostExPickupOptions(result.record);
      setPickups(parsed.pickups);
      setSelectedPickupCode(
        parsed.defaultPickupCode ?? (parsed.pickups.length === 1 ? parsed.pickups[0].addressCode : ''),
      );
      setLoading(false);
    }
    void loadPickups();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const pieces = items.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.qty) || 0)), 0);
  const orderIssue = postExOrderIssue(order, items);
  const booking = busyAction === 'postex_book';
  const otherBusy = busyAction !== null && !booking;
  const canBook =
    !loading &&
    !loadError &&
    pickups.length > 0 &&
    Boolean(selectedPickupCode) &&
    confirmed &&
    !orderIssue &&
    !booking &&
    !otherBusy;

  async function handleBook() {
    setSubmitError(null);
    if (orderIssue) {
      setSubmitError(orderIssue);
      return;
    }
    if (!selectedPickupCode) {
      setSubmitError('Pickup address chunein.');
      return;
    }
    if (!confirmed) {
      setSubmitError('Booking confirm karne ke liye checkbox tick karein.');
      return;
    }
    const result = await runAction('postex_book', {
      order_id: order.id,
      pickup_address_code: selectedPickupCode,
      confirm: true,
    });
    if (result.ok) {
      onClose();
    } else {
      setSubmitError(result.error);
    }
  }

  return (
    <Modal
      title="PostEx se book karein"
      subtitle={`${order.order_no} · ${order.customer_name}`}
      onClose={onClose}
      size="md"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={booking}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleBook()}
            disabled={!canBook}
          >
            {booking ? <span className="spinner" /> : <IconSend />}
            {booking ? 'Book ho rahi hai...' : 'PostEx par book karein'}
          </button>
        </div>
      }
    >
      <InfoNote tone="amber">
        Ye asli PostEx booking hai. Confirm karne ke baad shipment account par ban jayegi. Agar response mein tracking number na mile to PostEx portal check karein aur dobara submit na karein.
      </InfoNote>
      {submitError ? (
        <div className="rl-form-error">
          <IconAlert />
          <span>{submitError}</span>
        </div>
      ) : null}
      {orderIssue ? <InfoNote tone="rose">{orderIssue}</InfoNote> : null}

      <div className="rl-detail-grid rl-postex-summary">
        <div><span>Customer</span><strong>{order.customer_name}</strong></div>
        <div><span>Phone</span><strong>{order.customer_phone_display ?? order.customer_phone}</strong></div>
        <div><span>City</span><strong>{order.customer_city || '—'}</strong></div>
        <div><span>COD</span><strong>{formatRs(order.cod_amount)}</strong></div>
        <div><span>Pieces</span><strong>{pieces}</strong></div>
        <div><span>Order ref</span><strong>{order.order_no}</strong></div>
        <div className="rl-span-2"><span>Delivery address</span><strong>{order.customer_address || '—'}</strong></div>
      </div>

      {loading ? (
        <p className="rl-muted rl-small">
          <span className="spinner" /> Pickup addresses load ho rahe hain...
        </p>
      ) : loadError ? (
        <div className="rl-form-error">
          <IconAlert />
          <span>{loadError}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReloadKey((key) => key + 1)}>
            Dobara load karein
          </button>
        </div>
      ) : pickups.length === 0 ? (
        <InfoNote tone="rose">
          PostEx account mein koi pickup address nahi mila. Pehle PostEx portal par pickup address add karein, phir dobara try karein.
        </InfoNote>
      ) : (
        <Field label="Pickup address" required hint="Pickup address PostEx account se load hote hain.">
          <RlSelect
            value={selectedPickupCode}
            onChange={(event) => setSelectedPickupCode(event.target.value)}
            disabled={booking}
          >
            <option value="">Pickup address chunein</option>
            {pickups.map((pickup) => (
              <option key={pickup.addressCode} value={pickup.addressCode}>
                {pickup.addressCode}
                {pickup.cityName ? ` — ${pickup.cityName}` : ''}
                {pickup.address ? ` · ${pickup.address}` : ''}
              </option>
            ))}
          </RlSelect>
        </Field>
      )}

      <div className="rl-postex-confirm">
        <CheckLine
          checked={confirmed}
          onChange={setConfirmed}
          label="Main confirm karta hoon ke ye shipment PostEx par book ho jaye."
          hint="Booking ke baad tracking number order mein save hoga. Order status khud nahi badlega."
        />
      </div>
    </Modal>
  );
}

function PostExTrackingModal({
  order,
  onClose,
}: {
  order: Order;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tracking, setTracking] = useState<PostExTrackingView | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadTracking() {
      setLoading(true);
      setError(null);
      const result = await postExRawRequest('postex_track', { order_id: order.id });
      if (!active) return;
      if (!result.ok) {
        setTracking(null);
        setError(result.error);
        setLoading(false);
        return;
      }
      const parsed = parsePostExTracking(result.record);
      if (!parsed) {
        setTracking(null);
        setError('PostEx tracking response samajh nahi aaya. Dobara try karein.');
        setLoading(false);
        return;
      }
      setTracking(parsed);
      setLoading(false);
    }
    void loadTracking();
    return () => {
      active = false;
    };
  }, [order.id, reloadKey]);

  return (
    <Modal
      title="PostEx tracking"
      subtitle={`${order.order_no} · ${order.tracking_number ?? ''}`}
      onClose={onClose}
      size="md"
      footer={
        <div className="rl-modal-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={loading}
          >
            {loading ? <span className="spinner" /> : <IconRefresh />}
            {loading ? 'Load ho raha hai...' : 'Dobara check karein'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Band karein
          </button>
        </div>
      }
    >
      <InfoNote tone="slate">
        Ye read-only tracking check hai. Order status, stock ya payment khud nahi badalte.
      </InfoNote>
      {error ? <InfoNote tone="rose">{error}</InfoNote> : null}
      {loading ? (
        <p className="rl-muted rl-small">
          <span className="spinner" /> PostEx tracking load ho rahi hai...
        </p>
      ) : tracking ? (
        <>
          <div className="rl-postex-track-head">
            <div>
              <span className="rl-muted rl-small">Tracking number</span>
              <strong>{tracking.trackingNumber}</strong>
            </div>
            <div className="rl-inline-actions">
              <Badge tone={postExTrackingTone(tracking)}>{tracking.status}</Badge>
              <CopyButton text={tracking.trackingNumber} label="Tracking copy" />
            </div>
          </div>
          {tracking.statusCode ? (
            <p className="rl-muted rl-small">PostEx status code: {tracking.statusCode}</p>
          ) : null}

          {tracking.details.length > 0 ? (
            <>
              <h4 className="rl-subtitle">Shipment details</h4>
              <div className="rl-detail-grid">
                {tracking.details.map((detail, index) => (
                  <div key={`${detail.label}-${index}`}>
                    <span>{detail.label}</span>
                    <strong>{detail.value}</strong>
                  </div>
                ))}
              </div>
            </>
          ) : null}

          <h4 className="rl-subtitle rl-gap-top">Tracking history</h4>
          {tracking.history.length === 0 ? (
            <p className="rl-muted rl-small">Abhi tracking history nahi mili.</p>
          ) : (
            <ul className="rl-timeline">
              {tracking.history.map((entry, index) => (
                <li key={`${entry.code}-${entry.date}-${index}`}>
                  <span>{entry.date || '—'}</span>
                  <strong>{entry.message || 'Status update'}</strong>
                  {entry.code ? <em>Code: {entry.code}</em> : null}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </Modal>
  );
}

function CustomersView() {
  const { data, runAction, openOrderForm } = useRavaluxe();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Customer | null | undefined>(undefined);

  const customers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.customers]
      .filter((customer) => {
        if (!q) return true;
        return [customer.name, customer.phone, customer.phone_display ?? '', customer.city ?? ''].join(' ').toLowerCase().includes(q);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.customers, search]);

  return (
    <>
      <div className="rl-toolbar">
        <RlInput placeholder="Customer name, phone ya city..." value={search} onChange={(event) => setSearch(event.target.value)} />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing(null)}>
          <IconPlus />
          Naya customer
        </button>
        <a className="btn btn-ghost btn-sm" href="/api/ravaluxe/export?format=csv&type=customers">
          Customers CSV
        </a>
      </div>

      {customers.length === 0 ? (
        <EmptyState
          icon={<IconStorefront />}
          title={data.customers.length === 0 ? 'Abhi koi customer nahi' : 'Koi customer match nahi hua'}
          text="Order save karte waqt customer khud add ho jata hai. Yahan se bhi manually add kar sakte hain."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing(null)}>
              <IconPlus />
              Naya customer
            </button>
          }
        />
      ) : (
        <div className="rl-card-grid">
          {customers.map((customer) => {
            const phoneKey = normalizePhone(customer.phone);
            const orders = data.orders
              .filter((order) => order.customer_id === customer.id || normalizePhone(order.customer_phone) === phoneKey)
              .sort((a, b) => (a.order_date < b.order_date ? 1 : -1));
            const delivered = orders.filter((order) => order.status === 'delivered');
            const deliveredValue = delivered.reduce((sum, order) => sum + Number(order.total || 0), 0);
            return (
              <article key={customer.id} className="rl-customer-card">
                <div className="rl-order-head">
                  <div>
                    <h3>{customer.name}</h3>
                    <p className="rl-muted rl-small">
                      {customer.phone_display ?? customer.phone}
                      {customer.city ? ` · ${customer.city}` : ''}
                    </p>
                  </div>
                  <div className="rl-inline-actions">
                    <CopyButton text={customer.phone_display ?? customer.phone} label="Phone" />
                    <button type="button" className="rl-icon-btn" onClick={() => setEditing(customer)} aria-label="Customer edit karein" title="Edit">
                      <IconPencil />
                    </button>
                    <DeleteButton
                      title="Customer delete karein?"
                      message={`${customer.name} delete ho jayega. Agar is ke orders hain to delete block ho sakta hai.`}
                      onConfirm={() => runAction('delete_customer', { id: customer.id }, 'Customer delete ho gaya.')}
                    />
                  </div>
                </div>
                {customer.address ? <p className="rl-customer-address">{customer.address}</p> : null}
                {customer.notes ? <p className="rl-muted rl-small">{customer.notes}</p> : null}
                <div className="rl-chips rl-gap-top">
                  <Badge tone="sky">{orders.length} orders</Badge>
                  <Badge tone="emerald">{delivered.length} delivered</Badge>
                  <Badge tone="neutral">{formatRs(deliveredValue)} delivered value</Badge>
                  {orders[0] ? <Badge tone="slate">Last: {formatPktDate(orders[0].order_date)}</Badge> : null}
                </div>
                <div className="rl-inline-actions rl-gap-top">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      openOrderForm({
                        presetCustomerId: customer.id,
                        presetCustomerName: customer.name,
                        presetCustomerPhone: customer.phone_display ?? customer.phone,
                        presetCustomerCity: customer.city ?? '',
                        presetCustomerAddress: customer.address ?? '',
                        presetStatus: 'new_inquiry',
                      })
                    }
                  >
                    <IconPlus />
                    Naya order
                  </button>
                </div>
                {orders.length > 0 ? (
                  <details className="rl-details">
                    <summary>Delivery history ({orders.length})</summary>
                    <div className="rl-list">
                      {orders.map((order) => (
                        <button
                          key={order.id}
                          type="button"
                          className="rl-list-row rl-list-button"
                          onClick={() => openOrderForm({ order })}
                        >
                          <div className="rl-list-main">
                            <strong>{order.order_no} · {formatRs(order.total)}</strong>
                            <small>{formatPktDate(order.order_date)} · {ADVANCE_STATUS_LABELS[order.advance_status]}</small>
                          </div>
                          <OrderStatusTone status={order.status} />
                        </button>
                      ))}
                    </div>
                  </details>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {editing !== undefined ? (
        <CustomerFormModal
          customer={editing}
          onClose={() => setEditing(undefined)}
        />
      ) : null}
    </>
  );
}

function CustomerFormModal({
  customer,
  onClose,
}: {
  customer: Customer | null;
  onClose: () => void;
}) {
  const { runAction, busyAction } = useRavaluxe();
  const [name, setName] = useState(customer?.name ?? '');
  const [phone, setPhone] = useState(customer?.phone_display ?? customer?.phone ?? '');
  const [phoneDisplay, setPhoneDisplay] = useState(customer?.phone_display ?? '');
  const [city, setCity] = useState(customer?.city ?? '');
  const [address, setAddress] = useState(customer?.address ?? '');
  const [notes, setNotes] = useState(customer?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'save_customer';

  async function handleSave() {
    setError(null);
    if (!name.trim()) {
      setError('Customer ka naam likhein.');
      return;
    }
    if (normalizePhone(phone).length < 10) {
      setError('Sahi phone number likhein (misal 03001234567).');
      return;
    }
    const result = await runAction(
      'save_customer',
      {
        ...(customer ? { id: customer.id } : {}),
        name: name.trim(),
        phone: phone.trim(),
        phone_display: phoneDisplay.trim(),
        city: city.trim(),
        address: address.trim(),
        notes: notes.trim(),
      },
      customer ? 'Customer update ho gaya.' : 'Customer add ho gaya.',
    );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title={customer ? 'Customer edit karein' : 'Naya customer'}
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
        <Field label="Naam" required>
          <RlInput value={name} onChange={(event) => setName(event.target.value)} maxLength={160} />
        </Field>
        <Field label="Phone / WhatsApp" required>
          <RlInput value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="03001234567" inputMode="tel" />
        </Field>
        <Field label="Phone display (optional)">
          <RlInput value={phoneDisplay} onChange={(event) => setPhoneDisplay(event.target.value)} placeholder="+92 300 1234567" />
        </Field>
        <Field label="City">
          <RlInput value={city} onChange={(event) => setCity(event.target.value)} />
        </Field>
        <Field label="Address" className="rl-span-2">
          <RlTextarea rows={2} value={address} onChange={(event) => setAddress(event.target.value)} />
        </Field>
        <Field label="Notes" className="rl-span-2">
          <RlTextarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Customer ki pasand, purani baat..." />
        </Field>
      </div>
    </Modal>
  );
}

function DeliveryHistory({
  ordersWithItems,
}: {
  ordersWithItems: Array<{ order: Order; items: OrderItem[] }>;
}) {
  const { openOrderForm } = useRavaluxe();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [visibleCount, setVisibleCount] = useState(20);

  const filtered = useMemo(() => {
    return ordersWithItems
      .filter(({ order, items }) => {
        if (!HISTORY_STATUSES.includes(order.status)) return false;
        if (statusFilter !== 'all' && order.status !== statusFilter) return false;
        return orderMatchesSearch(order, items, search);
      })
      .sort((a, b) => (a.order.order_date < b.order.order_date ? 1 : -1));
  }, [ordersWithItems, search, statusFilter]);

  const shown = filtered.slice(0, visibleCount);
  const delivered = filtered.filter(({ order }) => order.status === 'delivered');
  const deliveredValue = delivered.reduce((sum, { order }) => sum + Number(order.total || 0), 0);

  return (
    <>
      <div className="rl-toolbar">
        <RlInput
          placeholder="Customer, phone, order no, tracking..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <RlSelect value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | OrderStatus)}>
          <option value="all">Sab results</option>
          {HISTORY_STATUSES.map((status) => (
            <option key={status} value={status}>
              {ORDER_STATUS_LABELS[status]}
            </option>
          ))}
        </RlSelect>
      </div>
      <div className="rl-stat-grid rl-stat-grid-3">
        <StatCard label="Delivered orders" value={delivered.length} sub={`${formatRs(deliveredValue)} value`} tone="emerald" />
        <StatCard label="Failed deliveries" value={filtered.filter(({ order }) => order.status === 'delivery_failed').length} tone="rose" />
        <StatCard label="Returns / cancelled" value={filtered.filter(({ order }) => ['return_initiated', 'returned', 'cancelled'].includes(order.status)).length} tone="amber" />
      </div>
      {shown.length === 0 ? (
        <EmptyState
          icon={<IconClock />}
          title="Koi delivery history nahi"
          text="Delivered, failed, returned ya cancelled orders yahan apne customer, tracking aur items ke sath nazar aayenge."
        />
      ) : (
        <div className="rl-list">
          {shown.map(({ order, items }) => (
            <button key={order.id} type="button" className="rl-history-row" onClick={() => openOrderForm({ order })}>
              <div className="rl-history-main">
                <strong>
                  {order.order_no} · {order.customer_name}
                </strong>
                <small>
                  {formatPktDate(order.order_date)} · {order.customer_phone_display ?? order.customer_phone} · {items.length} item(s) · {formatRs(order.total)}
                  {order.tracking_number ? ` · ${order.courier_name || 'Courier'} ${order.tracking_number}` : ''}
                  {order.delivery_attempts > 0 ? ` · ${order.delivery_attempts} attempt(s)` : ''}
                </small>
                <small className="rl-history-items">{items.map((item) => `${item.title} × ${item.qty}`).join(', ') || 'Items nahi'}</small>
              </div>
              <OrderStatusTone status={order.status} />
            </button>
          ))}
          {filtered.length > shown.length ? (
            <button type="button" className="btn btn-ghost btn-sm rl-center-btn" onClick={() => setVisibleCount((count) => count + 20)}>
              Aur dikhayein ({filtered.length - shown.length} baqi)
            </button>
          ) : null}
        </div>
      )}
    </>
  );
}
