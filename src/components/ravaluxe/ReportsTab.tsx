'use client';

import { useMemo, useState } from 'react';
import {
  IconAlert,
  IconCalendar,
  IconClipboard,
  IconTag,
} from '@/components/Icons';
import {
  ADVANCE_STATUS_LABELS,
  CAMPAIGN_PLATFORM_LABELS,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
} from '@/lib/ravaluxe/constants';
import {
  buildSalesReport,
  formatPktDate,
  formatRs,
  monthStartPkt,
  todayPkt,
} from '@/lib/ravaluxe/calculations';
import {
  Badge,
  EmptyState,
  Field,
  InfoNote,
  RlInput,
  StatCard,
  useRavaluxe,
} from './shared';

export default function ReportsTab() {
  const { data } = useRavaluxe();
  const [from, setFrom] = useState(monthStartPkt());
  const [to, setTo] = useState(todayPkt());

  const rangeValid = Boolean(from && to && from <= to);
  const report = useMemo(() => {
    if (!rangeValid) return null;
    return buildSalesReport(data, from, to);
  }, [data, from, to, rangeValid]);

  function setPreset(preset: 'today' | '7d' | '30d' | 'month' | 'last_month' | 'all') {
    const now = new Date();
    if (preset === 'today') {
      setFrom(todayPkt());
      setTo(todayPkt());
    } else if (preset === '7d') {
      setFrom(todayPkt(new Date(now.getTime() - 6 * 86400000)));
      setTo(todayPkt());
    } else if (preset === '30d') {
      setFrom(todayPkt(new Date(now.getTime() - 29 * 86400000)));
      setTo(todayPkt());
    } else if (preset === 'month') {
      setFrom(monthStartPkt());
      setTo(todayPkt());
    } else if (preset === 'last_month') {
      const anchor = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      setFrom(monthStartPkt(anchor));
      setTo(todayPkt(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0)));
    } else {
      const dates = [...data.orders.map((order) => order.order_date), ...data.trips.map((trip) => trip.trip_date)]
        .filter(Boolean)
        .sort();
      setFrom(dates[0] ?? '2020-01-01');
      setTo(todayPkt());
    }
  }

  const exportBase = `/api/ravaluxe/export?format=csv&type=sales&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const purchasesExport = `/api/ravaluxe/export?format=csv&type=purchases&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const adsExport = `/api/ravaluxe/export?format=csv&type=ads&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

  const totalReportedCost = report
    ? report.totalItemCost +
      report.totalPackagingCost +
      report.totalCourierCost +
      report.totalAdCost +
      report.totalPlatformFee +
      report.totalPaymentFee +
      report.totalReturnReattemptCost +
      report.totalOtherCost
    : 0;

  return (
    <div className="rl-tab-stack">
      <div className="rl-section-head">
        <div>
          <h2>Reports aur profitability</h2>
          <p className="rl-muted">Delivered orders ka final profit, pipeline ka estimated profit, channels, products, campaigns aur purchases.</p>
        </div>
        <div className="rl-head-actions">
          <a className="btn btn-ghost btn-sm" href={exportBase}>Sales CSV</a>
          <a className="btn btn-ghost btn-sm" href={purchasesExport}>Purchases CSV</a>
          <a className="btn btn-ghost btn-sm" href={adsExport}>Ads CSV</a>
        </div>
      </div>

      <section className="rl-panel">
        <div className="rl-panel-head">
          <div>
            <h3>Date range</h3>
            <p className="rl-muted">Report order date / trip date par filter hoti hai.</p>
          </div>
        </div>
        <div className="rl-filter-row">
          <Field label="From">
            <RlInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </Field>
          <Field label="To">
            <RlInput type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </Field>
          <div className="rl-preset-buttons">
            <button type="button" className="rl-chip-btn" onClick={() => setPreset('today')}>Aaj</button>
            <button type="button" className="rl-chip-btn" onClick={() => setPreset('7d')}>7 din</button>
            <button type="button" className="rl-chip-btn" onClick={() => setPreset('30d')}>30 din</button>
            <button type="button" className="rl-chip-btn" onClick={() => setPreset('month')}>Is mahina</button>
            <button type="button" className="rl-chip-btn" onClick={() => setPreset('last_month')}>Pichla mahina</button>
            <button type="button" className="rl-chip-btn" onClick={() => setPreset('all')}>Sab</button>
          </div>
        </div>
      </section>

      {!rangeValid || !report ? (
        <InfoNote tone="rose">
          Date range theek nahi hai. “From” date “To” date se pehle ya barabar honi chahiye.
        </InfoNote>
      ) : (
        <>
          <div className="rl-range-banner">
            <IconCalendar />
            <span>
              <strong>{formatPktDate(report.from)} — {formatPktDate(report.to)}</strong> · {report.rangeOrders.length} orders in range
            </span>
          </div>

          <InfoNote tone="slate">
            <strong>Final profit</strong> sirf un delivered orders ka hai jinme watch cost (&gt; 0) aur actual courier cost dono mojood hain. Jo delivered orders adhure hain unki sales total mein hain magar profit final mein nahi — unhe “Incomplete” mein dekhein. Pipeline profit <strong>estimated</strong> hai. Suggested 40% markup net profit nahi.
          </InfoNote>

          <div className="rl-stat-grid">
            <StatCard
              label="Delivered sales"
              value={formatRs(report.totalSales)}
              sub={`${report.deliveredCount} delivered orders`}
              tone="emerald"
            />
            <StatCard
              label="Final profit"
              value={formatRs(report.finalProfit)}
              sub={`${report.completeDeliveredCount} complete delivered orders`}
              tone={report.incompleteDeliveredCount > 0 ? 'amber' : 'emerald'}
            />
            <StatCard
              label="Incomplete delivered"
              value={report.incompleteDeliveredCount}
              sub={`${formatRs(report.incompleteDeliveredValue)} sales — cost missing`}
              tone={report.incompleteDeliveredCount > 0 ? 'rose' : 'neutral'}
            />
            <StatCard
              label="Pipeline revenue"
              value={formatRs(report.pipelineRevenue)}
              sub={`${report.pipelineCount} orders · ${report.pipelineIncompleteCount} with missing cost`}
              tone="sky"
            />
            <StatCard
              label="Pipeline estimated profit"
              value={formatRs(report.estimatedPipelineProfit)}
              sub="Estimated — final nahi"
              tone="amber"
            />
            <StatCard
              label="Advance / COD"
              value={`${formatRs(report.totalAdvance)} / ${formatRs(report.totalCod)}`}
              sub="Range orders par"
              tone="violet"
            />
          </div>

          <div className="rl-two-col">
            <section className="rl-panel">
              <div className="rl-panel-head">
                <div>
                  <h3>Delivered revenue aur cost breakdown</h3>
                  <p className="rl-muted">Sab delivered orders (complete + incomplete) ka total.</p>
                </div>
              </div>
              <div className="rl-mini-grid">
                <div><span>Delivered revenue (order total)</span><strong>{formatRs(report.totalSales)}</strong></div>
                <div><span>Discount given</span><strong>{formatRs(report.totalDiscount)}</strong></div>
                <div><span>Delivery charged</span><strong>{formatRs(report.totalDeliveryCharged)}</strong></div>
                <div><span>Item cost</span><strong>{formatRs(report.totalItemCost)}</strong></div>
                <div><span>Packing cost (snapshot)</span><strong>{formatRs(report.totalPackagingCost)}</strong></div>
                <div><span>Actual courier cost</span><strong>{formatRs(report.totalCourierCost)}</strong></div>
                <div><span>Ad cost (allocated)</span><strong>{formatRs(report.totalAdCost)}</strong></div>
                <div><span>Platform fees</span><strong>{formatRs(report.totalPlatformFee)}</strong></div>
                <div><span>Payment / COD fees</span><strong>{formatRs(report.totalPaymentFee)}</strong></div>
                <div><span>Return / reattempt cost</span><strong>{formatRs(report.totalReturnReattemptCost)}</strong></div>
                <div><span>Other costs</span><strong>{formatRs(report.totalOtherCost)}</strong></div>
                <div><span>Total recorded costs</span><strong>{formatRs(totalReportedCost)}</strong></div>
              </div>
              <p className="rl-muted rl-small">
                Recorded cost mein missing actual courier cost 0 count hoti hai; is liye final profit sirf complete orders ka alag diya gaya hai.
              </p>
            </section>

            <section className="rl-panel">
              <div className="rl-panel-head">
                <div>
                  <h3>Orders ke outcomes</h3>
                  <p className="rl-muted">Range ke tamam orders ka status snapshot.</p>
                </div>
              </div>
              <div className="rl-stat-pairs">
                <div><span>Delivered</span><strong>{report.deliveredCount}</strong></div>
                <div><span>Pipeline / open</span><strong>{report.pipelineCount}</strong></div>
                <div><span>Cancelled</span><strong>{report.cancelledCount}</strong></div>
                <div><span>Returned</span><strong>{report.returnedCount}</strong></div>
                <div><span>Failed deliveries</span><strong>{report.failedCount}</strong></div>
                <div><span>Delivery attempts</span><strong>{report.deliveryAttempts}</strong></div>
                <div><span>Return / reattempt costs</span><strong>{formatRs(report.returnCosts)}</strong></div>
                <div><span>Total orders in range</span><strong>{report.rangeOrders.length}</strong></div>
              </div>
              <details className="rl-details">
                <summary>Sab statuses ki counts</summary>
                <div className="rl-status-count-list">
                  {ORDER_STATUSES.map((status) => (
                    <div key={status}>
                      <span>{ORDER_STATUS_LABELS[status]}</span>
                      <strong>{report.statusCounts[status] ?? 0}</strong>
                    </div>
                  ))}
                </div>
              </details>
            </section>
          </div>

          <section className="rl-panel">
            <div className="rl-panel-head">
              <div>
                <h3>Channel performance</h3>
                <p className="rl-muted">Delivered orders only. “Incomplete” wale orders ka profit final mein add nahi hua.</p>
              </div>
            </div>
            {report.channelRows.length === 0 ? (
              <EmptyState icon={<IconClipboard />} title="Is range mein koi delivered order nahi" text="Date range badlein ya orders ko delivered mark karein." />
            ) : (
              <div className="rl-table-wrap">
                <table className="rl-table">
                  <thead>
                    <tr>
                      <th>Channel</th>
                      <th>Delivered orders</th>
                      <th>Revenue</th>
                      <th>Final profit</th>
                      <th>Incomplete orders</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...report.channelRows]
                      .sort((a, b) => b.revenue - a.revenue)
                      .map((row) => (
                        <tr key={row.channel}>
                          <td><strong>{row.label}</strong></td>
                          <td>{row.orders}</td>
                          <td>{formatRs(row.revenue)}</td>
                          <td><strong>{formatRs(row.profit)}</strong></td>
                          <td>{row.incomplete > 0 ? <Badge tone="rose">{row.incomplete}</Badge> : '0'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rl-panel">
            <div className="rl-panel-head">
              <div>
                <h3>Product performance</h3>
                <p className="rl-muted">Delivered orders ke items. Gross profit = selling price − item cost (packing, courier, ads, fees alag hain).</p>
              </div>
            </div>
            {report.productRows.length === 0 ? (
              <EmptyState icon={<IconTag />} title="Koi product sales nahi" text="Delivered orders ke items yahan product-wise dikhenge." />
            ) : (
              <div className="rl-table-wrap">
                <table className="rl-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>SKU</th>
                      <th>Qty sold</th>
                      <th>Revenue</th>
                      <th>Item cost</th>
                      <th>Gross profit</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.productRows.map((row) => (
                      <tr key={row.key}>
                        <td><strong>{row.title}</strong></td>
                        <td>{row.sku}</td>
                        <td>{row.qty}</td>
                        <td>{formatRs(row.revenue)}</td>
                        <td>{formatRs(row.item_cost)}</td>
                        <td><strong>{formatRs(row.gross_profit)}</strong></td>
                        <td>{row.incomplete ? <Badge tone="rose">Cost missing</Badge> : <Badge tone="emerald">Complete</Badge>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rl-panel">
            <div className="rl-panel-head">
              <div>
                <h3>Campaign performance</h3>
                <p className="rl-muted">Linked delivered orders ka revenue, spend aur ROAS. Campaign period range se overlap karta hai.</p>
              </div>
            </div>
            {report.campaigns.length === 0 ? (
              <EmptyState icon={<IconTag />} title="Is range mein koi campaign nahi" text="Campaign start/end date range ke andar ho to yahan perform karega." />
            ) : (
              <div className="rl-table-wrap">
                <table className="rl-table">
                  <thead>
                    <tr>
                      <th>Campaign</th>
                      <th>Platform</th>
                      <th>Linked delivered</th>
                      <th>Linked revenue</th>
                      <th>Gross profit before ads</th>
                      <th>Actual spend</th>
                      <th>Profit after spend</th>
                      <th>ROAS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.campaigns.map((row) => (
                      <tr key={row.campaign.id}>
                        <td>
                          <strong>{row.campaign.name}</strong>
                          {row.incomplete ? <div><Badge tone="amber">Incomplete data</Badge></div> : null}
                        </td>
                        <td>{CAMPAIGN_PLATFORM_LABELS[row.campaign.platform]}</td>
                        <td>{row.linked_orders}</td>
                        <td>{formatRs(row.linked_revenue)}</td>
                        <td>{formatRs(row.gross_profit_before_ads)}</td>
                        <td>{formatRs(row.campaign.actual_spend)}</td>
                        <td><strong>{formatRs(row.profit_after_spend)}</strong></td>
                        <td>{row.roas !== null ? `${row.roas.toFixed(2)}x` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="rl-two-col">
            <section className="rl-panel">
              <div className="rl-panel-head">
                <div>
                  <h3>Advance summary</h3>
                  <p className="rl-muted">Range ke orders mein advance status.</p>
                </div>
              </div>
              <div className="rl-table-wrap">
                <table className="rl-table">
                  <thead>
                    <tr>
                      <th>Advance status</th>
                      <th>Orders</th>
                      <th>Received amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.advanceSummary.map((row) => (
                      <tr key={row.status}>
                        <td>{ADVANCE_STATUS_LABELS[row.status]}</td>
                        <td>{row.count}</td>
                        <td>{formatRs(row.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rl-panel">
              <div className="rl-panel-head">
                <div>
                  <h3>Stock aur purchases snapshot</h3>
                  <p className="rl-muted">Stock current hai; purchases range ke trips se.</p>
                </div>
              </div>
              <div className="rl-mini-grid">
                <div><span>Purchased (all time)</span><strong>{report.stock.purchased}</strong></div>
                <div><span>Available</span><strong>{report.stock.available}</strong></div>
                <div><span>Reserved</span><strong>{report.stock.reserved}</strong></div>
                <div><span>Sold</span><strong>{report.stock.sold}</strong></div>
                <div><span>Returned</span><strong>{report.stock.returned}</strong></div>
                <div><span>Damaged</span><strong>{report.stock.damaged}</strong></div>
                <div><span>Unavailable</span><strong>{report.stock.unavailable}</strong></div>
                <div><span>Low / out of stock (stock-first)</span><strong>{report.stock.lowStock} / {report.stock.outOfStock}</strong></div>
                <div><span>Trips in range</span><strong>{report.purchases.trips}</strong></div>
                <div><span>Watches purchased in range</span><strong>{report.purchases.watches}</strong></div>
                <div><span>Petrol in range</span><strong>{formatRs(report.purchases.petrol)}</strong></div>
                <div><span>Extra trip cost in range</span><strong>{formatRs(report.purchases.extra)}</strong></div>
                <div><span>Goods value in range</span><strong>{formatRs(report.purchases.goods)}</strong></div>
                <div><span>Landed total in range</span><strong>{formatRs(report.purchases.landed)}</strong></div>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
