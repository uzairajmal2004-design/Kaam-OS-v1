'use client';

import { useMemo, useState } from 'react';
import {
  IconAlert,
  IconCalendar,
  IconPencil,
  IconPlus,
  IconStorefront,
  IconTag,
} from '@/components/Icons';
import { formatPktDate, formatRs, summarizeTrip, todayPkt } from '@/lib/ravaluxe/calculations';
import type { Product, PurchaseItem, PurchaseTrip } from '@/lib/ravaluxe/types';
import {
  Badge,
  CheckLine,
  DeleteButton,
  EmptyState,
  Field,
  InfoNote,
  Modal,
  RlInput,
  RlSelect,
  RlTextarea,
  StatCard,
  useRavaluxe,
} from './shared';

type TripModalState = PurchaseTrip | null | undefined;

export default function PurchasesTab() {
  const { data } = useRavaluxe();
  const [tripModal, setTripModal] = useState<TripModalState>(undefined);
  const [itemTrip, setItemTrip] = useState<PurchaseTrip | null>(null);

  const trips = useMemo(
    () =>
      [...data.trips].sort((a, b) => {
        if (a.trip_date !== b.trip_date) return a.trip_date < b.trip_date ? 1 : -1;
        return a.created_at < b.created_at ? 1 : -1;
      }),
    [data.trips],
  );
  const summaries = useMemo(
    () => trips.map((trip) => ({ trip, summary: summarizeTrip(trip, data.purchaseItems) })),
    [trips, data.purchaseItems],
  );

  const totalPetrol = data.trips.reduce((sum, trip) => sum + Number(trip.total_petrol || 0), 0);
  const totalExtra = data.trips.reduce((sum, trip) => sum + Number(trip.extra_cost || 0), 0);
  const totalWatches = data.purchaseItems.reduce((sum, item) => sum + Number(item.qty || 0), 0);
  const totalLanded = summaries.reduce((sum, row) => sum + row.summary.landed_total, 0);

  return (
    <div className="rl-tab-stack">
      <div className="rl-section-head">
        <div>
          <h2>Purchases aur trips</h2>
          <p className="rl-muted">
            Har trip ka petrol aur extra kharcha total watches par barabar allocate hota hai: <strong>petrol ÷ total watches</strong>.
          </p>
        </div>
        <div className="rl-head-actions">
          <a className="btn btn-ghost btn-sm" href="/api/ravaluxe/export?format=csv&type=purchases">
            Purchases CSV
          </a>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setTripModal(null)}>
            <IconPlus />
            Nayi purchase trip
          </button>
        </div>
      </div>

      <InfoNote tone="slate">
        Quoted price aur actual purchase price alag record hote hain. Trip ke baad <strong>per watch landed cost</strong> = actual price + petrol share + extra share. Sirf stock-first products ka stock trip se add hota hai; order-first products ka stock order/purchase flow se manage hota hai.
      </InfoNote>

      <div className="rl-stat-grid">
        <StatCard label="Purchase trips" value={data.trips.length} sub={`${totalWatches} watches purchased`} tone="sky" />
        <StatCard label="Total petrol" value={formatRs(totalPetrol)} tone="amber" />
        <StatCard label="Extra trip costs" value={formatRs(totalExtra)} tone="amber" />
        <StatCard label="Total landed cost" value={formatRs(totalLanded)} sub="Goods + petrol + extra" tone="emerald" />
      </div>

      {trips.length === 0 ? (
        <EmptyState
          icon={<IconCalendar />}
          title="Abhi koi purchase trip nahi"
          text="Jab bhi market se watches khareedein, ek trip banayein: petrol, extra cost aur har watch ka actual price add karein."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setTripModal(null)}>
              <IconPlus />
              Nayi purchase trip
            </button>
          }
        />
      ) : (
        <div className="rl-stack">
          {summaries.map(({ trip, summary }) => {
            const supplier = trip.supplier_id ? data.suppliers.find((row) => row.id === trip.supplier_id) : undefined;
            return (
              <article key={trip.id} className="rl-trip-card">
                <div className="rl-order-head">
                  <div className="rl-order-title">
                    <div className="rl-chips">
                      <strong>{trip.title || `Purchase trip · ${formatPktDate(trip.trip_date)}`}</strong>
                      <Badge tone="sky">{formatPktDate(trip.trip_date)}</Badge>
                      {trip.supplier_name || supplier?.name ? (
                        <Badge tone="violet">{trip.supplier_name ?? supplier?.name}</Badge>
                      ) : null}
                      <Badge tone="emerald">{summary.total_watches} watches</Badge>
                    </div>
                    <p className="rl-muted rl-small">
                      Landed total {formatRs(summary.landed_total, true)} · goods {formatRs(summary.goods_total, true)}
                    </p>
                  </div>
                  <div className="rl-order-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setItemTrip(trip)}>
                      <IconPlus />
                      Watch add karein
                    </button>
                    <button type="button" className="rl-icon-btn" onClick={() => setTripModal(trip)} aria-label="Trip edit karein" title="Edit">
                      <IconPencil />
                    </button>
                    <TripDeleteButton trip={trip} />
                  </div>
                </div>

                <div className="rl-cost-strip">
                  <div>
                    <span>Total petrol</span>
                    <strong>{formatRs(trip.total_petrol, true)}</strong>
                  </div>
                  <div>
                    <span>Petrol per watch</span>
                    <strong>{summary.total_watches > 0 ? formatRs(summary.petrol_per_watch, true) : '—'}</strong>
                  </div>
                  <div>
                    <span>Extra cost</span>
                    <strong>{formatRs(trip.extra_cost, true)}</strong>
                  </div>
                  <div>
                    <span>Extra per watch</span>
                    <strong>{summary.total_watches > 0 ? formatRs(summary.extra_per_watch, true) : '—'}</strong>
                  </div>
                  <div>
                    <span>Watches purchased</span>
                    <strong>{summary.total_watches}</strong>
                  </div>
                </div>
                {trip.extra_cost_note ? <p className="rl-small"><strong>Extra cost note:</strong> {trip.extra_cost_note}</p> : null}
                {trip.notes ? <p className="rl-muted rl-small">{trip.notes}</p> : null}

                {summary.items.length === 0 ? (
                  <p className="rl-muted rl-small">Is trip mein abhi koi watch add nahi hui.</p>
                ) : (
                  <div className="rl-table-wrap">
                    <table className="rl-table">
                      <thead>
                        <tr>
                          <th>Watch</th>
                          <th>Qty</th>
                          <th>Actual price</th>
                          <th>Quoted</th>
                          <th>Petrol share</th>
                          <th>Extra share</th>
                          <th>Landed / watch</th>
                          <th>Line landed total</th>
                          <th>Stock</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {summary.items.map(({ item, petrol_share, extra_share, landed_unit_cost, line_landed_total }) => (
                          <tr key={item.id}>
                            <td>
                              <strong>{item.product_name}</strong>
                              {item.sku ? <span className="rl-muted"> · {item.sku}</span> : null}
                              {item.notes ? <div className="rl-muted rl-small">{item.notes}</div> : null}
                            </td>
                            <td>{item.qty}</td>
                            <td>{formatRs(item.actual_unit_price, true)}</td>
                            <td>{item.quoted_unit_price !== null ? formatRs(item.quoted_unit_price, true) : '—'}</td>
                            <td>{formatRs(petrol_share, true)}</td>
                            <td>{formatRs(extra_share, true)}</td>
                            <td><strong>{formatRs(landed_unit_cost, true)}</strong></td>
                            <td>{formatRs(line_landed_total, true)}</td>
                            <td>
                              <Badge tone={item.stock_added ? 'emerald' : 'slate'}>
                                {item.stock_added ? 'Stock added' : 'No stock add'}
                              </Badge>
                            </td>
                            <td>
                              <PurchaseItemDeleteButton item={item} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {tripModal !== undefined ? (
        <TripFormModal trip={tripModal} onClose={() => setTripModal(undefined)} />
      ) : null}
      {itemTrip ? (
        <PurchaseItemFormModal trip={itemTrip} onClose={() => setItemTrip(null)} />
      ) : null}
    </div>
  );
}

function TripDeleteButton({ trip }: { trip: PurchaseTrip }) {
  const { runAction } = useRavaluxe();
  return (
    <DeleteButton
      title="Purchase trip delete karein?"
      message="Trip ke tamam purchase items bhi delete ho jayenge. Agar kisi stock-first product ka stock add hua tha aur use use ho chuka hai to delete block ho sakta hai."
      onConfirm={() => runAction('delete_trip', { id: trip.id }, 'Purchase trip delete ho gayi.')}
    />
  );
}

function PurchaseItemDeleteButton({ item }: { item: PurchaseItem }) {
  const { runAction } = useRavaluxe();
  return (
    <DeleteButton
      title="Purchase item delete karein?"
      message={`${item.product_name} × ${item.qty} purchase record delete hoga.${item.stock_added ? ' Is se stock bhi reverse hoga (agar use nahi hua).' : ''}`}
      onConfirm={() => runAction('delete_purchase_item', { id: item.id }, 'Purchase item delete ho gaya.')}
    />
  );
}

function TripFormModal({ trip, onClose }: { trip: PurchaseTrip | null; onClose: () => void }) {
  const { data, runAction, busyAction } = useRavaluxe();
  const [form, setForm] = useState({
    title: trip?.title ?? '',
    trip_date: trip?.trip_date ?? todayPkt(),
    supplier_id: trip?.supplier_id ?? '',
    supplier_name: trip?.supplier_name ?? '',
    total_petrol: String(trip?.total_petrol ?? 0),
    extra_cost: String(trip?.extra_cost ?? 0),
    extra_cost_note: trip?.extra_cost_note ?? '',
    notes: trip?.notes ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'save_trip';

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
    if (!form.trip_date) {
      setError('Trip ki date select karein.');
      return;
    }
    if (Number(form.total_petrol || 0) < 0 || Number(form.extra_cost || 0) < 0) {
      setError('Petrol aur extra cost negative nahi ho sakte.');
      return;
    }
    const result = await runAction(
      'save_trip',
      {
        ...(trip ? { id: trip.id } : {}),
        title: form.title.trim(),
        trip_date: form.trip_date,
        supplier_id: form.supplier_id,
        supplier_name: form.supplier_name.trim(),
        total_petrol: form.total_petrol,
        extra_cost: form.extra_cost,
        extra_cost_note: form.extra_cost_note.trim(),
        notes: form.notes.trim(),
      },
      trip ? 'Purchase trip update ho gayi.' : 'Purchase trip save ho gayi.',
    );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title={trip ? 'Purchase trip edit karein' : 'Nayi purchase trip'}
      subtitle="Trip ka total petrol aur extra cost likhein. Watch add karne ke baad per-watch allocation automatically banega."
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
        <Field label="Trip ka naam / title">
          <RlInput value={form.title} onChange={(event) => update('title', event.target.value)} placeholder="Misal: Karachi market trip" maxLength={160} />
        </Field>
        <Field label="Trip date" required>
          <RlInput type="date" value={form.trip_date} onChange={(event) => update('trip_date', event.target.value)} />
        </Field>
        <Field label="Supplier (optional)">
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
        <Field label="Total petrol (Rs)">
          <RlInput type="number" min={0} step="0.01" value={form.total_petrol} onChange={(event) => update('total_petrol', event.target.value)} />
        </Field>
        <Field label="Extra cost (Rs)" hint="Misal: rickshaw, parking, loading, chai...">
          <RlInput type="number" min={0} step="0.01" value={form.extra_cost} onChange={(event) => update('extra_cost', event.target.value)} />
        </Field>
        <Field label="Extra cost note" className="rl-span-2">
          <RlInput value={form.extra_cost_note} onChange={(event) => update('extra_cost_note', event.target.value)} maxLength={500} />
        </Field>
        <Field label="Trip notes" className="rl-span-2">
          <RlTextarea rows={2} value={form.notes} onChange={(event) => update('notes', event.target.value)} maxLength={3000} />
        </Field>
      </div>
    </Modal>
  );
}

function PurchaseItemFormModal({ trip, onClose }: { trip: PurchaseTrip; onClose: () => void }) {
  const { data, runAction, busyAction } = useRavaluxe();
  const [productId, setProductId] = useState('');
  const [productName, setProductName] = useState('');
  const [sku, setSku] = useState('');
  const [qty, setQty] = useState('1');
  const [actualUnitPrice, setActualUnitPrice] = useState('');
  const [quotedUnitPrice, setQuotedUnitPrice] = useState('');
  const [receiveStock, setReceiveStock] = useState(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'add_purchase_item';
  const selectedProduct: Product | undefined = data.products.find((product) => product.id === productId);
  const canReceiveStock = Boolean(selectedProduct && selectedProduct.source_method === 'stock_first');

  function selectProduct(nextId: string) {
    setProductId(nextId);
    const product = data.products.find((row) => row.id === nextId);
    if (!product) {
      setReceiveStock(false);
      return;
    }
    setProductName(product.title);
    setSku(product.sku);
    if (product.supplier_quoted_price !== null && product.supplier_quoted_price !== undefined) {
      setQuotedUnitPrice(String(product.supplier_quoted_price));
    }
    if (product.source_method !== 'stock_first') setReceiveStock(false);
  }

  async function handleSave() {
    setError(null);
    if (!productName.trim()) {
      setError('Watch ka naam likhein ya product select karein.');
      return;
    }
    if (!Number.isInteger(Number(qty)) || Number(qty) < 1) {
      setError('Quantity 1 ya zyada poori number likhein.');
      return;
    }
    if (actualUnitPrice.trim() === '' || Number(actualUnitPrice) < 0) {
      setError('Actual purchase price likhein (0 ya zyada).');
      return;
    }
    if (receiveStock && !canReceiveStock) {
      setError('Stock sirf stock-first product mein add ho sakta hai.');
      return;
    }
    const result = await runAction(
      'add_purchase_item',
      {
        trip_id: trip.id,
        product_id: productId,
        product_name: productName.trim(),
        sku: sku.trim(),
        qty,
        actual_unit_price: actualUnitPrice,
        quoted_unit_price: quotedUnitPrice.trim(),
        receive_stock: receiveStock,
        notes: notes.trim(),
      },
      'Purchase item add ho gaya.',
    );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title="Purchase item add karein"
      subtitle={`${trip.title || 'Purchase trip'} · ${formatPktDate(trip.trip_date)} — petrol aur extra cost is watch par allocate ho jayega.`}
      onClose={onClose}
      size="md"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <span className="spinner" /> : null}
            Add karein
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
        <Field label="Product select karein (optional)" hint="Product select karne se cost aur SKU link ho jayega.">
          <RlSelect value={productId} onChange={(event) => selectProduct(event.target.value)}>
            <option value="">Custom / product select nahi</option>
            {data.products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.sku} — {product.title} · {product.source_method === 'stock_first' ? 'Stock-first' : 'Order-first'}
              </option>
            ))}
          </RlSelect>
        </Field>
        <Field label="Watch ka naam" required>
          <RlInput value={productName} onChange={(event) => setProductName(event.target.value)} maxLength={240} />
        </Field>
        <Field label="SKU">
          <RlInput value={sku} onChange={(event) => setSku(event.target.value)} maxLength={80} />
        </Field>
        <Field label="Quantity" required>
          <RlInput type="number" min={1} step={1} value={qty} onChange={(event) => setQty(event.target.value)} />
        </Field>
        <Field label="Actual unit price (Rs)" required hint="Jo aapne per watch actually diya.">
          <RlInput type="number" min={0} step="0.01" value={actualUnitPrice} onChange={(event) => setActualUnitPrice(event.target.value)} />
        </Field>
        <Field label="Quoted unit price (Rs)" hint="Jo pehle quote hua tha (optional).">
          <RlInput type="number" min={0} step="0.01" value={quotedUnitPrice} onChange={(event) => setQuotedUnitPrice(event.target.value)} />
        </Field>
        <div className="rl-span-2">
          <CheckLine
            checked={receiveStock}
            onChange={(checked) => {
              if (!canReceiveStock && checked) return;
              setReceiveStock(checked);
            }}
            label="Stock mein add karein (sirf stock-first product)"
            hint={
              !productId
                ? 'Pehle product select karein; custom watch ka stock add nahi ho sakta.'
                : canReceiveStock
                  ? `Available stock mein +${qty || 0} aur purchased mein +${qty || 0} add hoga.`
                  : 'Ye order-first product hai — stock add nahi hoga, sirf purchase cost record hogi.'
            }
          />
        </div>
        <Field label="Notes" className="rl-span-2">
          <RlInput value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} placeholder="Misal: box ke sath, slight scratch..." />
        </Field>
      </div>
      <InfoNote tone="slate">
        Product select karne par us product ka purchase price bhi latest actual unit price se update hoga. Order-first products ka stock trip se add nahi hota.
      </InfoNote>
    </Modal>
  );
}
