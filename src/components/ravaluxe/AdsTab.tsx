'use client';

import { useMemo, useState } from 'react';
import {
  IconAlert,
  IconPencil,
  IconPlus,
  IconTag,
} from '@/components/Icons';
import {
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_PLATFORM_LABELS,
  ORDER_STATUS_LABELS,
  type CampaignPlatform,
} from '@/lib/ravaluxe/constants';
import { formatPktDate, formatRs } from '@/lib/ravaluxe/calculations';
import type { AdAllocation, Campaign } from '@/lib/ravaluxe/types';
import {
  Badge,
  DeleteButton,
  EmptyState,
  Field,
  Modal,
  RlInput,
  RlSelect,
  RlTextarea,
  StatCard,
  useRavaluxe,
} from './shared';

export default function AdsTab() {
  const { data, runAction } = useRavaluxe();
  const [campaignModal, setCampaignModal] = useState<Campaign | null | undefined>(undefined);
  const [allocationCampaign, setAllocationCampaign] = useState<Campaign | null>(null);

  const campaigns = useMemo(
    () => [...data.campaigns].sort((a, b) => (a.start_date ?? '') < (b.start_date ?? '') ? 1 : -1),
    [data.campaigns],
  );
  const totalBudget = campaigns.reduce((sum, campaign) => sum + Number(campaign.budget || 0), 0);
  const totalActualSpend = campaigns.reduce((sum, campaign) => sum + Number(campaign.actual_spend || 0), 0);
  const totalAllocated = data.allocations.reduce((sum, allocation) => sum + Number(allocation.amount || 0), 0);
  const linkedOrderIds = new Set(data.allocations.map((allocation) => allocation.order_id));
  const linkedOrders = data.orders.filter((order) => linkedOrderIds.has(order.id));
  const linkedDeliveredRevenue = linkedOrders
    .filter((order) => order.status === 'delivered')
    .reduce((sum, order) => sum + Number(order.total || 0), 0);
  const overallRoas = totalActualSpend > 0 ? linkedDeliveredRevenue / totalActualSpend : null;

  return (
    <div className="rl-tab-stack">
      <div className="rl-section-head">
        <div>
          <h2>Ads aur campaigns</h2>
          <p className="rl-muted">
            Campaign budget / actual spend record karein aur har order par ad cost allocate karein — isi se order ka asli (real) profit nikalta hai.
          </p>
        </div>
        <div className="rl-head-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setCampaignModal(null)}>
            <IconPlus />
            Nayi campaign
          </button>
        </div>
      </div>

      <div className="rl-note rl-note-slate">
        <IconAlert />
        <div>
          Ad spend tab tak order ke profit mein nahi jata jab tak aap us order par allocation na karein. Meta Ads / Google Ads API connected nahi hain — spend manually enter karein. Koi auto ad launch ya change nahi hota.
        </div>
      </div>

      <div className="rl-stat-grid">
        <StatCard label="Campaigns" value={campaigns.length} tone="violet" />
        <StatCard label="Total budget" value={formatRs(totalBudget)} tone="sky" />
        <StatCard label="Actual ad spend" value={formatRs(totalActualSpend)} sub={`${formatRs(totalAllocated)} orders par allocated`} tone="amber" />
        <StatCard label="Linked delivered revenue" value={formatRs(linkedDeliveredRevenue)} sub={overallRoas !== null ? `ROAS ${overallRoas.toFixed(2)}x (actual spend par)` : 'Actual spend 0 hai'} tone="emerald" />
      </div>

      {campaigns.length === 0 ? (
        <EmptyState
          icon={<IconTag />}
          title="Abhi koi campaign nahi"
          text="Pehli ad campaign add karein: platform, budget, actual spend aur product link karein. Phir orders par ad cost allocate karein."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCampaignModal(null)}>
              <IconPlus />
              Nayi campaign
            </button>
          }
        />
      ) : (
        <div className="rl-stack">
          {campaigns.map((campaign) => {
            const allocations = data.allocations.filter((allocation) => allocation.campaign_id === campaign.id);
            const allocatedTotal = allocations.reduce((sum, allocation) => sum + Number(allocation.amount || 0), 0);
            const orderIds = new Set(allocations.map((allocation) => allocation.order_id));
            const campaignOrders = data.orders.filter((order) => orderIds.has(order.id));
            const deliveredRevenue = campaignOrders
              .filter((order) => order.status === 'delivered')
              .reduce((sum, order) => sum + Number(order.total || 0), 0);
            const actualSpend = Number(campaign.actual_spend || 0);
            const roas = actualSpend > 0 ? deliveredRevenue / actualSpend : null;
            const product = campaign.product_id ? data.products.find((row) => row.id === campaign.product_id) : undefined;
            return (
              <article key={campaign.id} className="rl-campaign-card">
                <div className="rl-order-head">
                  <div className="rl-order-title">
                    <div className="rl-chips">
                      <strong>{campaign.name}</strong>
                      <Badge tone="violet">{CAMPAIGN_PLATFORM_LABELS[campaign.platform]}</Badge>
                      {product ? <Badge tone="sky">{product.sku}</Badge> : null}
                      {campaign.start_date || campaign.end_date ? (
                        <Badge tone="slate">
                          {campaign.start_date ? formatPktDate(campaign.start_date) : '—'} → {campaign.end_date ? formatPktDate(campaign.end_date) : '—'}
                        </Badge>
                      ) : null}
                    </div>
                    {product ? <p className="rl-muted rl-small">{product.title}</p> : null}
                  </div>
                  <div className="rl-inline-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAllocationCampaign(campaign)}>
                      <IconPlus />
                      Ad cost allocate karein
                    </button>
                    <button type="button" className="rl-icon-btn" onClick={() => setCampaignModal(campaign)} aria-label="Campaign edit karein" title="Edit">
                      <IconPencil />
                    </button>
                    <DeleteButton
                      title="Campaign delete karein?"
                      message={`${campaign.name} aur iski saari order ad-cost allocations delete ho jayengi. Orders delete nahi honge.`}
                      onConfirm={() => runAction('delete_campaign', { id: campaign.id }, 'Campaign delete ho gayi.')}
                    />
                  </div>
                </div>

                <div className="rl-cost-strip">
                  <div>
                    <span>Budget</span>
                    <strong>{formatRs(campaign.budget)}</strong>
                  </div>
                  <div>
                    <span>Actual spend</span>
                    <strong>{formatRs(actualSpend)}</strong>
                  </div>
                  <div>
                    <span>Orders par allocated</span>
                    <strong>{formatRs(allocatedTotal)}</strong>
                  </div>
                  <div>
                    <span>Unallocated / over</span>
                    <strong>{formatRs(actualSpend - allocatedTotal)}</strong>
                  </div>
                  <div>
                    <span>Inquiries</span>
                    <strong>{campaign.inquiries}</strong>
                  </div>
                </div>

                <div className="rl-chips rl-gap-top">
                  <Badge tone="sky">{campaignOrders.length} linked orders</Badge>
                  <Badge tone="emerald">{formatRs(deliveredRevenue)} delivered revenue</Badge>
                  <Badge tone={roas !== null ? (roas >= 1 ? 'emerald' : 'rose') : 'slate'}>
                    {roas !== null ? `ROAS ${roas.toFixed(2)}x` : 'ROAS —'}
                  </Badge>
                  <Badge tone="slate">Allocated spend delivery revenue se compare nahi karta</Badge>
                </div>
                {campaign.creative_notes ? <p className="rl-text-block"><strong>Creative notes:</strong> {campaign.creative_notes}</p> : null}
                {campaign.notes ? <p className="rl-muted rl-small">{campaign.notes}</p> : null}

                <details className="rl-order-details">
                  <summary>Allocated orders ({allocations.length})</summary>
                  <div className="rl-detail-body">
                    {allocations.length === 0 ? (
                      <p className="rl-muted rl-small">Abhi kisi order par ad cost allocate nahi hui. “Ad cost allocate karein” dabayein.</p>
                    ) : (
                      <div className="rl-table-wrap">
                        <table className="rl-table">
                          <thead>
                            <tr>
                              <th>Order</th>
                              <th>Customer</th>
                              <th>Order status</th>
                              <th>Order total</th>
                              <th>Allocated ad cost</th>
                              <th>Notes</th>
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {allocations.map((allocation) => {
                              const order = data.orders.find((row) => row.id === allocation.order_id);
                              return (
                                <tr key={allocation.id}>
                                  <td>{order?.order_no ?? 'Order delete ho gaya'}</td>
                                  <td>{order?.customer_name ?? '—'}</td>
                                  <td>{order ? ORDER_STATUS_LABELS[order.status] : '—'}</td>
                                  <td>{order ? formatRs(order.total) : '—'}</td>
                                  <td><strong>{formatRs(allocation.amount)}</strong></td>
                                  <td>{allocation.notes || '—'}</td>
                                  <td>
                                    <DeleteButton
                                      title="Ad allocation delete karein?"
                                      message="Is order se ad cost allocation hata jayegi; profit dobara calculate hoga."
                                      onConfirm={() => runAction('delete_allocation', { id: allocation.id }, 'Ad allocation delete ho gayi.')}
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      )}

      {campaignModal !== undefined ? (
        <CampaignFormModal campaign={campaignModal} onClose={() => setCampaignModal(undefined)} />
      ) : null}
      {allocationCampaign ? (
        <AllocationFormModal campaign={allocationCampaign} onClose={() => setAllocationCampaign(null)} />
      ) : null}
    </div>
  );
}

function CampaignFormModal({ campaign, onClose }: { campaign: Campaign | null; onClose: () => void }) {
  const { data, runAction, busyAction } = useRavaluxe();
  const [form, setForm] = useState({
    name: campaign?.name ?? '',
    platform: campaign?.platform ?? ('meta' as CampaignPlatform),
    product_id: campaign?.product_id ?? '',
    start_date: campaign?.start_date ?? '',
    end_date: campaign?.end_date ?? '',
    budget: String(campaign?.budget ?? 0),
    actual_spend: String(campaign?.actual_spend ?? 0),
    inquiries: String(campaign?.inquiries ?? 0),
    creative_notes: campaign?.creative_notes ?? '',
    notes: campaign?.notes ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'save_campaign';

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    setError(null);
    if (!form.name.trim()) {
      setError('Campaign ka naam likhein.');
      return;
    }
    if (form.start_date && form.end_date && form.end_date < form.start_date) {
      setError('End date start date se pehle nahi ho sakti.');
      return;
    }
    const result = await runAction(
      'save_campaign',
      {
        ...(campaign ? { id: campaign.id } : {}),
        product_id: form.product_id,
        name: form.name.trim(),
        platform: form.platform,
        start_date: form.start_date || '',
        end_date: form.end_date || '',
        budget: form.budget,
        actual_spend: form.actual_spend,
        inquiries: form.inquiries,
        creative_notes: form.creative_notes.trim(),
        notes: form.notes.trim(),
      },
      campaign ? 'Campaign update ho gayi.' : 'Campaign save ho gayi.',
    );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title={campaign ? 'Campaign edit karein' : 'Nayi campaign'}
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
        <Field label="Campaign ka naam" required className="rl-span-2">
          <RlInput value={form.name} onChange={(event) => update('name', event.target.value)} maxLength={160} placeholder="Misal: Eid watches sale — Meta" />
        </Field>
        <Field label="Platform" required>
          <RlSelect value={form.platform} onChange={(event) => update('platform', event.target.value as CampaignPlatform)}>
            {CAMPAIGN_PLATFORMS.map((platform) => (
              <option key={platform} value={platform}>
                {CAMPAIGN_PLATFORM_LABELS[platform]}
              </option>
            ))}
          </RlSelect>
        </Field>
        <Field label="Product (optional)">
          <RlSelect value={form.product_id} onChange={(event) => update('product_id', event.target.value)}>
            <option value="">Koi product link nahi</option>
            {data.products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.sku} — {product.title}
              </option>
            ))}
          </RlSelect>
        </Field>
        <Field label="Start date">
          <RlInput type="date" value={form.start_date} onChange={(event) => update('start_date', event.target.value)} />
        </Field>
        <Field label="End date">
          <RlInput type="date" value={form.end_date} onChange={(event) => update('end_date', event.target.value)} />
        </Field>
        <Field label="Budget (Rs)">
          <RlInput type="number" min={0} step="0.01" value={form.budget} onChange={(event) => update('budget', event.target.value)} />
        </Field>
        <Field label="Actual spend (Rs)" hint="Platform se jo actually kharch hua.">
          <RlInput type="number" min={0} step="0.01" value={form.actual_spend} onChange={(event) => update('actual_spend', event.target.value)} />
        </Field>
        <Field label="Inquiries / messages">
          <RlInput type="number" min={0} step={1} value={form.inquiries} onChange={(event) => update('inquiries', event.target.value)} />
        </Field>
        <Field label="Creative notes" className="rl-span-2">
          <RlTextarea rows={2} value={form.creative_notes} onChange={(event) => update('creative_notes', event.target.value)} placeholder="Kaunsi image/video, kya offer, audience..." maxLength={3000} />
        </Field>
        <Field label="Notes" className="rl-span-2">
          <RlTextarea rows={2} value={form.notes} onChange={(event) => update('notes', event.target.value)} maxLength={4000} />
        </Field>
      </div>
    </Modal>
  );
}

function AllocationFormModal({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const { data, runAction, busyAction } = useRavaluxe();
  const existingPairs = new Set(data.allocations.filter((allocation) => allocation.campaign_id === campaign.id).map((allocation) => allocation.order_id));
  const [orderId, setOrderId] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'save_allocation';

  const orderOptions = useMemo(() => {
    return [...data.orders].sort((a, b) => (a.order_date < b.order_date ? 1 : -1));
  }, [data.orders]);

  function selectOrder(nextId: string) {
    setOrderId(nextId);
    const existing: AdAllocation | undefined = data.allocations.find(
      (allocation) => allocation.campaign_id === campaign.id && allocation.order_id === nextId,
    );
    if (existing) {
      setAmount(String(existing.amount));
      setNotes(existing.notes ?? '');
    } else {
      setAmount('');
      setNotes('');
    }
  }

  async function handleSave() {
    setError(null);
    if (!orderId) {
      setError('Order select karein.');
      return;
    }
    if (amount.trim() === '' || Number(amount) <= 0) {
      setError('Ad cost amount 0 se zyada likhein.');
      return;
    }
    const result = await runAction(
      'save_allocation',
      { campaign_id: campaign.id, order_id: orderId, amount, notes: notes.trim() },
      'Ad cost order par allocate ho gayi.',
    );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title="Ad cost order par allocate karein"
      subtitle={`${campaign.name} · ${CAMPAIGN_PLATFORM_LABELS[campaign.platform]} — is order ke profit mein se ad cost minus hoga.`}
      onClose={onClose}
      size="md"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <span className="spinner" /> : null}
            Allocate karein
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
        <Field label="Order" required className="rl-span-2" hint="Agar is order par pehle se allocation hai to amount update ho jayega.">
          <RlSelect value={orderId} onChange={(event) => selectOrder(event.target.value)}>
            <option value="">Order select karein</option>
            {orderOptions.map((order) => (
              <option key={order.id} value={order.id}>
                {order.order_no} — {order.customer_name} · {formatRs(order.total)} · {ORDER_STATUS_LABELS[order.status]}
                {existingPairs.has(order.id) ? ' · already allocated' : ''}
              </option>
            ))}
          </RlSelect>
        </Field>
        <Field label="Allocated ad cost (Rs)" required>
          <RlInput type="number" min={0} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Rs" />
        </Field>
        <Field label="Notes (optional)">
          <RlInput value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} placeholder="Misal: campaign se 1 order, 60% budget..." />
        </Field>
      </div>
      {campaign.actual_spend > 0 ? (
        <p className="rl-muted rl-small">Campaign actual spend {formatRs(campaign.actual_spend)} hai. Saara spend orders par allocate karna zaroori nahi; jo orders is campaign se aaye unhi par lagayein.</p>
      ) : null}
    </Modal>
  );
}
