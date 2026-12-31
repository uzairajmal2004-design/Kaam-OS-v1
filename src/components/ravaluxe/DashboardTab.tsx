'use client';

import {
  IconAlert,
  IconArrowRight,
  IconBell,
  IconCalendar,
  IconCheckCircle,
  IconClipboard,
  IconPlus,
  IconRefresh,
  IconSparkles,
  IconStorefront,
  IconTag,
} from '@/components/Icons';
import {
  ADVANCE_STATUS_LABELS,
  INCOMPLETE_LISTING_STATUSES,
  OPEN_ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TONES,
  REMINDER_CATEGORY_LABELS,
} from '@/lib/ravaluxe/constants';
import {
  buildSalesReport,
  formatPktDate,
  formatPktDateTime,
  formatRs,
  monthStartPkt,
  todayPkt,
} from '@/lib/ravaluxe/calculations';
import { Badge, EmptyState, InfoNote, StatCard, useRavaluxe, type TabKey, type Tone } from './shared';

export default function DashboardTab() {
  const { data, setTab, openOrderForm, refresh, busyAction } = useRavaluxe();
  const nowMs = Date.now();

  const openOrders = data.orders.filter((order) => OPEN_ORDER_STATUSES.includes(order.status));
  const advancePending = openOrders.filter(
    (order) =>
      (order.advance_status === 'requested' || order.advance_status === 'no_reply') &&
      order.status !== 'cancelled',
  );
  const supplierPending = openOrders.filter(
    (order) =>
      order.status === 'supplier_availability_to_confirm' ||
      order.status === 'supplier_confirmed' ||
      (order.supplier_status === 'to_confirm' && !['new_inquiry', 'waiting_customer_reply', 'advance_requested', 'advance_declined', 'no_reply_after_advance_request'].includes(order.status)),
  );
  const purchasePending = openOrders.filter(
    (order) =>
      order.purchase_status === 'needed' &&
      ['order_confirmed', 'supplier_confirmed', 'purchase_needed', 'purchased'].includes(order.status),
  );
  const packingPending = openOrders.filter(
    (order) => order.status === 'preparing_parcel' || order.status === 'ready_for_courier',
  );
  const bookingPending = openOrders.filter(
    (order) => order.status === 'postex_booking_pending' || order.pickup_status === 'booking_pending',
  );
  const pickupPending = openOrders.filter(
    (order) => order.status === 'awaiting_pickup' || order.status === 'booked' || order.pickup_status === 'awaiting_pickup',
  );
  const transitOrders = openOrders.filter(
    (order) => order.status === 'in_transit' || order.status === 'picked_up' || order.pickup_status === 'in_transit',
  );
  const failedOrders = openOrders.filter(
    (order) => order.status === 'delivery_failed' || order.pickup_status === 'failed',
  );
  const returnOrders = openOrders.filter(
    (order) => order.status === 'return_initiated' || order.pickup_status === 'return_initiated',
  );
  const lowStock = data.products.filter(
    (product) =>
      product.status !== 'archived' &&
      (product.source_method === 'stock_first' || Number(product.qty_purchased) > 0) &&
      Number(product.qty_available) <= Math.max(0, Number(product.low_stock_threshold)),
  );
  const incompleteListings = data.listings.filter((listing) => INCOMPLETE_LISTING_STATUSES.includes(listing.status));
  const pendingReminders = data.reminders
    .filter((reminder) => reminder.status === 'pending')
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
  const dueReminders = pendingReminders.filter((reminder) => new Date(reminder.due_at).getTime() <= nowMs);

  const monthFrom = monthStartPkt();
  const monthTo = todayPkt();
  const report = buildSalesReport(data, monthFrom, monthTo);
  const last30From = todayPkt(new Date(Date.now() - 29 * 86400000));
  const last30 = buildSalesReport(data, last30From, monthTo);

  const queues: Array<{
    title: string;
    count: number;
    text: string;
    tab: TabKey;
    tone: Tone;
  }> = [
    { title: 'Naye / open orders', count: openOrders.length, text: 'Jin orders par abhi kaam baqi hai.', tab: 'orders', tone: 'sky' },
    { title: 'Advance follow-up', count: advancePending.length, text: 'Advance manga hua hai ya reply nahi aaya.', tab: 'orders', tone: 'amber' },
    { title: 'Supplier confirm', count: supplierPending.length, text: 'Supplier se availability / price confirm karni hai.', tab: 'orders', tone: 'amber' },
    { title: 'Purchase karna hai', count: purchasePending.length, text: 'Order confirm hai magar purchase pending.', tab: 'orders', tone: 'amber' },
    { title: 'Packing / parcel', count: packingPending.length, text: 'Parcel tayyar kar ke courier ke liye ready karna hai.', tab: 'orders', tone: 'violet' },
    { title: 'PostEx booking pending', count: bookingPending.length, text: 'Courier booking pending hai — Orders tab se PostEx book karein ya portal manually use karein.', tab: 'orders', tone: 'amber' },
    { title: 'Pickup ka intezar', count: pickupPending.length, text: 'Booked parcels jinhe pickup karna hai.', tab: 'orders', tone: 'sky' },
    { title: 'Transit mein', count: transitOrders.length, text: 'Raste mein hain — delivery track karein.', tab: 'orders', tone: 'sky' },
    { title: 'Failed delivery', count: failedOrders.length, text: 'Customer se rabta karein ya return process karein.', tab: 'orders', tone: 'rose' },
    { title: 'Return follow-up', count: returnOrders.length, text: 'Return initiate hua hai, parcel wapas aana hai.', tab: 'orders', tone: 'rose' },
    { title: 'Low stock', count: lowStock.length, text: 'Stock threshold se neeche ya khatam.', tab: 'products', tone: 'rose' },
    { title: 'Adhoori listings', count: incompleteListings.length, text: 'Content ready / review / update pending listings.', tab: 'content', tone: 'violet' },
  ];

  return (
    <div className="rl-tab-stack">
      <div className="rl-hero-card">
        <div>
          <p className="rl-kicker">Ravaluxe dashboard</p>
          <h2>Watch business ka poora hisaab — ek jagah</h2>
          <p className="rl-muted">
            Orders, advance, supplier, purchase, courier, profit aur ads. Jo kaam abhi baqi hai wo neeche queues mein hai.
          </p>
        </div>
        <div className="rl-hero-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openOrderForm()}>
            <IconPlus />
            Naya order
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void refresh()}>
            {busyAction === 'refresh' ? <span className="spinner" /> : <IconRefresh />}
            Refresh
          </button>
        </div>
      </div>

      {!data.integrations.aiConfigured ? (
        <InfoNote tone="amber">
          AI key configured nahi hai. Manual content likh sakte hain; AI generate button tab tak kaam nahi karega jab tak <code>AI_API_KEY</code> set na ho.
        </InfoNote>
      ) : null}

      <div className="rl-stat-grid">
        <StatCard
          label="Open orders"
          value={openOrders.length}
          sub={`${data.orders.length} total orders`}
          tone="sky"
        />
        <StatCard
          label="Is mahine delivered sales"
          value={formatRs(report.totalSales)}
          sub={`${report.deliveredCount} delivered · ${report.incompleteDeliveredCount} incomplete`}
          tone="emerald"
        />
        <StatCard
          label="Is mahine final profit"
          value={formatRs(report.finalProfit)}
          sub={report.incompleteDeliveredCount > 0 ? `Estimated — ${report.incompleteDeliveredCount} order mein cost baqi` : 'Final cost-based profit'}
          tone={report.incompleteDeliveredCount > 0 ? 'amber' : 'emerald'}
        />
        <StatCard
          label="Last 30 days sales"
          value={formatRs(last30.totalSales)}
          sub={`Final profit ${formatRs(last30.finalProfit)}`}
          tone="violet"
        />
        <StatCard
          label="Available stock"
          value={data.products.reduce((sum, product) => sum + Number(product.qty_available || 0), 0)}
          sub={`${data.products.length} products · ${lowStock.length} low stock`}
          tone="neutral"
        />
        <StatCard
          label="Pending reminders"
          value={pendingReminders.length}
          sub={dueReminders.length > 0 ? `${dueReminders.length} due / overdue` : 'Koi overdue nahi'}
          tone={dueReminders.length > 0 ? 'rose' : 'neutral'}
        />
      </div>

      <section className="rl-panel">
        <div className="rl-panel-head">
          <div>
            <h3>Aaj ka kaam</h3>
            <p className="rl-muted">Queue par click kar ke usi section mein chale jayein.</p>
          </div>
        </div>
        <div className="rl-queue-grid">
          {queues.map((queue) => (
            <button
              key={queue.title}
              type="button"
              className={`rl-queue-card rl-queue-${queue.tone}${queue.count === 0 ? ' rl-queue-zero' : ''}`}
              onClick={() => setTab(queue.tab)}
            >
              <span className="rl-queue-count">{queue.count}</span>
              <span className="rl-queue-body">
                <strong>{queue.title}</strong>
                <small>{queue.text}</small>
              </span>
              <IconArrowRight />
            </button>
          ))}
        </div>
      </section>

      <div className="rl-two-col">
        <section className="rl-panel">
          <div className="rl-panel-head">
            <div>
              <h3>Open orders</h3>
              <p className="rl-muted">Jo orders abhi complete nahi hue.</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab('orders')}>
              Sab dekhein
            </button>
          </div>
          {openOrders.length === 0 ? (
            <EmptyState
              icon={<IconClipboard />}
              title="Koi open order nahi"
              text="Naya order aaye to yahan se turant add karein. Customer ki purani history automatically jud jayegi."
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={() => openOrderForm()}>
                  <IconPlus />
                  Naya order
                </button>
              }
            />
          ) : (
            <div className="rl-list">
              {[...openOrders]
                .sort((a, b) => (a.order_date < b.order_date ? 1 : -1))
                .slice(0, 6)
                .map((order) => (
                  <button
                    key={order.id}
                    type="button"
                    className="rl-list-row rl-list-button"
                    onClick={() => openOrderForm({ order })}
                  >
                    <div className="rl-list-main">
                      <strong>
                        {order.customer_name} <span className="rl-muted">· {order.order_no}</span>
                      </strong>
                      <small>
                        {formatPktDate(order.order_date)} · {formatRs(order.total)} · {ADVANCE_STATUS_LABELS[order.advance_status]}
                        {order.advance_status === 'paid' && Number(order.advance_amount) > 0 ? ` (${formatRs(order.advance_amount)})` : ''}
                      </small>
                    </div>
                    <Badge tone={ORDER_STATUS_TONES[order.status] as Tone}>{ORDER_STATUS_LABELS[order.status]}</Badge>
                  </button>
                ))}
            </div>
          )}
        </section>

        <section className="rl-panel">
          <div className="rl-panel-head">
            <div>
              <h3>Reminders</h3>
              <p className="rl-muted">Aaj aur aane wale follow-ups.</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab('settings')}>
              Manage
            </button>
          </div>
          {pendingReminders.length === 0 ? (
            <EmptyState
              icon={<IconBell />}
              title="Koi pending reminder nahi"
              text="Customer reply, supplier check, pickup ya listing ke reminders Settings tab se add karein."
            />
          ) : (
            <div className="rl-list">
              {pendingReminders.slice(0, 6).map((reminder) => {
                const overdue = new Date(reminder.due_at).getTime() < nowMs;
                return (
                  <div key={reminder.id} className="rl-list-row">
                    <div className="rl-list-main">
                      <strong>{reminder.title}</strong>
                      <small>
                        {REMINDER_CATEGORY_LABELS[reminder.category]} · {formatPktDateTime(reminder.due_at)}
                      </small>
                    </div>
                    <Badge tone={overdue ? 'rose' : 'amber'}>{overdue ? 'Overdue' : 'Pending'}</Badge>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="rl-two-col">
        <section className="rl-panel">
          <div className="rl-panel-head">
            <div>
              <h3>Is mahine ka khulasa</h3>
              <p className="rl-muted">
                {formatPktDate(monthFrom)} — {formatPktDate(monthTo)} · delivered orders ki final sales
              </p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab('reports')}>
              Poori report
            </button>
          </div>
          <div className="rl-mini-grid">
            <div>
              <span>Delivered sales</span>
              <strong>{formatRs(report.totalSales)}</strong>
            </div>
            <div>
              <span>Final profit</span>
              <strong>{formatRs(report.finalProfit)}</strong>
            </div>
            <div>
              <span>Pipeline revenue</span>
              <strong>{formatRs(report.pipelineRevenue)}</strong>
            </div>
            <div>
              <span>Pipeline estimated profit</span>
              <strong>{formatRs(report.estimatedPipelineProfit)}</strong>
            </div>
            <div>
              <span>Advance received</span>
              <strong>{formatRs(report.totalAdvance)}</strong>
            </div>
            <div>
              <span>COD baqi</span>
              <strong>{formatRs(report.totalCod)}</strong>
            </div>
          </div>
        </section>

        <section className="rl-panel">
          <div className="rl-panel-head">
            <div>
              <h3>Recent activity</h3>
              <p className="rl-muted">Kya kab change hua.</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab('settings')}>
              Sab dekhein
            </button>
          </div>
          {data.activity.length === 0 ? (
            <p className="rl-muted rl-small">Abhi koi activity record nahi.</p>
          ) : (
            <div className="rl-list">
              {data.activity.slice(0, 7).map((entry) => (
                <div key={entry.id} className="rl-list-row">
                  <div className="rl-list-main">
                    <strong>{entry.summary}</strong>
                    <small>{formatPktDateTime(entry.created_at)}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="rl-quick-grid">
        <button type="button" className="rl-quick-card" onClick={() => setTab('content')}>
          <span className="rl-quick-icon"><IconSparkles /></span>
          <span>
            <strong>AI content aur listings</strong>
            <small>Product ki sachai se caption, description aur ad copy tayyar karein.</small>
          </span>
        </button>
        <button type="button" className="rl-quick-card" onClick={() => setTab('products')}>
          <span className="rl-quick-icon"><IconTag /></span>
          <span>
            <strong>Products aur stock</strong>
            <small>SKU, landed cost, stock aur photos manage karein.</small>
          </span>
        </button>
        <button type="button" className="rl-quick-card" onClick={() => setTab('sourcing')}>
          <span className="rl-quick-icon"><IconStorefront /></span>
          <span>
            <strong>Supplier sourcing</strong>
            <small>Supplier list, quotes aur availability inbox.</small>
          </span>
        </button>
        <button type="button" className="rl-quick-card" onClick={() => setTab('purchases')}>
          <span className="rl-quick-icon"><IconCalendar /></span>
          <span>
            <strong>Purchase trips</strong>
            <small>Petrol aur extra cost har watch par allocate karein.</small>
          </span>
        </button>
        <button type="button" className="rl-quick-card" onClick={() => setTab('reports')}>
          <span className="rl-quick-icon"><IconCheckCircle /></span>
          <span>
            <strong>Sales aur profit reports</strong>
            <small>Final aur estimated profit, channel aur product performance.</small>
          </span>
        </button>
        <button type="button" className="rl-quick-card" onClick={() => setTab('ads')}>
          <span className="rl-quick-icon"><IconAlert /></span>
          <span>
            <strong>Ads aur campaigns</strong>
            <small>Spend aur order allocations se asli ad cost nikalta hai.</small>
          </span>
        </button>
      </div>
    </div>
  );
}
