'use client';

import { useMemo, useState } from 'react';
import {
  IconAlert,
  IconGrid,
  IconPencil,
  IconPlus,
  IconTag,
} from '@/components/Icons';
import {
  PRODUCT_STATUSES,
  PRODUCT_STATUS_LABELS,
  SOURCE_METHODS,
  SOURCE_METHOD_LABELS,
  type ProductStatus,
  type SourceMethod,
} from '@/lib/ravaluxe/constants';
import {
  formatPktDateTime,
  formatRs,
  getProductCostInfo,
  suggestedPrice,
} from '@/lib/ravaluxe/calculations';
import type { Product } from '@/lib/ravaluxe/types';
import {
  Badge,
  CheckLine,
  DeleteButton,
  EmptyState,
  Field,
  MediaManager,
  Modal,
  RlInput,
  RlSelect,
  StatCard,
  useRavaluxe,
  type Tone,
} from './shared';

const PRODUCT_TONES: Record<ProductStatus, Tone> = {
  draft: 'slate',
  needs_review: 'amber',
  ready_to_list: 'sky',
  listed: 'emerald',
  out_of_stock: 'rose',
  archived: 'neutral',
};

type StockMode = 'add' | 'adjust';

function isLowStock(product: Product): boolean {
  if (product.status === 'archived') return false;
  if (!(product.source_method === 'stock_first' || Number(product.qty_purchased) > 0)) return false;
  return Number(product.qty_available) <= Math.max(0, Number(product.low_stock_threshold));
}

export default function ProductsTab() {
  const { data, runAction, openProductForm } = useRavaluxe();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductStatus>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | SourceMethod>('all');
  const [lowOnly, setLowOnly] = useState(false);
  const [stockModal, setStockModal] = useState<{ product: Product; mode: StockMode } | null>(null);
  const markup = Number(data.settings.markup_percent || 0);

  const products = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.products]
      .filter((product) => {
        if (statusFilter !== 'all' && product.status !== statusFilter) return false;
        if (sourceFilter !== 'all' && product.source_method !== sourceFilter) return false;
        if (lowOnly && !isLowStock(product)) return false;
        if (!q) return true;
        return [
          product.sku,
          product.title,
          product.brand ?? '',
          product.model ?? '',
          product.supplier_name ?? '',
          product.description ?? '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const aLow = isLowStock(a) ? 0 : 1;
        const bLow = isLowStock(b) ? 0 : 1;
        if (aLow !== bLow) return aLow - bLow;
        return a.title.localeCompare(b.title);
      });
  }, [data.products, search, statusFilter, sourceFilter, lowOnly]);

  const lowCount = data.products.filter(isLowStock).length;
  const totalAvailable = data.products.reduce((sum, product) => sum + Number(product.qty_available || 0), 0);
  const totalReserved = data.products.reduce((sum, product) => sum + Number(product.qty_reserved || 0), 0);
  const totalSold = data.products.reduce((sum, product) => sum + Number(product.qty_sold || 0), 0);

  return (
    <div className="rl-tab-stack">
      <div className="rl-section-head">
        <div>
          <h2>Products, stock aur media</h2>
          <p className="rl-muted">SKU-wise watch details, landed cost, suggested price, stock counts aur photos.</p>
        </div>
        <div className="rl-head-actions">
          <a className="btn btn-ghost btn-sm" href="/api/ravaluxe/export?format=csv&type=products">
            Products CSV
          </a>
          <a className="btn btn-ghost btn-sm" href="/api/ravaluxe/export?format=csv&type=stock">
            Stock CSV
          </a>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openProductForm()}>
            <IconPlus />
            Naya product
          </button>
        </div>
      </div>

      <div className="rl-stat-grid">
        <StatCard label="Products" value={data.products.length} sub={`${filteredCount(products, data.products.length)} dikh rahe hain`} tone="sky" />
        <StatCard label="Available stock" value={totalAvailable} sub="Bikne ke liye tayyar" tone="emerald" />
        <StatCard label="Reserved stock" value={totalReserved} sub="Open orders mein reserved" tone="amber" />
        <StatCard label="Sold watches" value={totalSold} sub="Delivered orders se" tone="violet" />
        <StatCard label="Low stock" value={lowCount} sub="Threshold se neeche / khatam" tone={lowCount > 0 ? 'rose' : 'neutral'} />
      </div>

      <div className="rl-toolbar rl-toolbar-wrap">
        <RlInput
          placeholder="Search: title, SKU, brand, model, supplier..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <RlSelect value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | ProductStatus)}>
          <option value="all">Sab statuses</option>
          {PRODUCT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {PRODUCT_STATUS_LABELS[status]}
            </option>
          ))}
        </RlSelect>
        <RlSelect value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as 'all' | SourceMethod)}>
          <option value="all">Dono sourcing methods</option>
          {SOURCE_METHODS.map((method) => (
            <option key={method} value={method}>
              {SOURCE_METHOD_LABELS[method]}
            </option>
          ))}
        </RlSelect>
        <CheckLine checked={lowOnly} onChange={setLowOnly} label="Sirf low stock" />
      </div>

      {data.products.length === 0 ? (
        <EmptyState
          icon={<IconTag />}
          title="Abhi koi product nahi"
          text="Pehla watch product add karein. SKU, cost, confirmed details aur photos ke baad AI content aur listings tayyar ho saken gi."
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={() => openProductForm()}>
              <IconPlus />
              Naya product
            </button>
          }
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon={<IconGrid />}
          title="Koi product match nahi hua"
          text="Search ya filter badal kar dobara dekhein."
        />
      ) : (
        <div className="rl-stack">
          {products.map((product) => {
            const costInfo = getProductCostInfo(product, data.trips, data.purchaseItems);
            const baseCost =
              costInfo.landed_cost > 0
                ? costInfo.landed_cost
                : Number(product.purchase_price ?? product.supplier_quoted_price ?? 0);
            const suggested = baseCost > 0 ? suggestedPrice(baseCost, markup) : 0;
            const low = isLowStock(product);
            const linkedSourcing = product.sourcing_id
              ? data.sourcing.find((entry) => entry.id === product.sourcing_id)
              : undefined;
            const productOrders = data.orderItems.filter((item) => item.product_id === product.id).length;
            const productMediaCount = data.media.filter((item) => item.product_id === product.id).length;
            return (
              <article key={product.id} className={`rl-product-card${low ? ' rl-product-low' : ''}`}>
                <div className="rl-order-head">
                  <div className="rl-order-title">
                    <div className="rl-chips">
                      <strong>{product.title}</strong>
                      <Badge tone={PRODUCT_TONES[product.status]}>{PRODUCT_STATUS_LABELS[product.status]}</Badge>
                      <Badge tone={product.source_method === 'stock_first' ? 'violet' : 'sky'}>
                        {SOURCE_METHOD_LABELS[product.source_method]}
                      </Badge>
                      {low ? <Badge tone="rose">Low stock</Badge> : null}
                    </div>
                    <p className="rl-muted rl-small">
                      {product.sku}
                      {product.brand ? ` · ${product.brand}` : ''}
                      {product.model ? ` · ${product.model}` : ''}
                      {product.supplier_name ? ` · ${product.supplier_name}` : ''}
                    </p>
                  </div>
                  <div className="rl-order-actions">
                    {product.source_method === 'stock_first' ? (
                      <>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStockModal({ product, mode: 'add' })}>
                          <IconPlus />
                          Stock add
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStockModal({ product, mode: 'adjust' })}>
                          Adjust
                        </button>
                      </>
                    ) : null}
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openProductForm({ product })}>
                      <IconPencil />
                      Edit
                    </button>
                    <DeleteButton
                      title="Product delete karein?"
                      message={`${product.sku} — ${product.title}. Agar is par orders ya purchase records hain to delete block ho sakta hai.`}
                      onConfirm={() => runAction('delete_product', { id: product.id }, 'Product delete ho gaya.')}
                    />
                  </div>
                </div>

                <div className="rl-product-chips">
                  <span className="rl-stock-chip rl-stock-available"><strong>{product.qty_available}</strong> available</span>
                  <span className="rl-stock-chip"><strong>{product.qty_reserved}</strong> reserved</span>
                  <span className="rl-stock-chip"><strong>{product.qty_sold}</strong> sold</span>
                  <span className="rl-stock-chip"><strong>{product.qty_returned}</strong> returned</span>
                  <span className="rl-stock-chip"><strong>{product.qty_damaged}</strong> damaged</span>
                  <span className="rl-stock-chip"><strong>{product.qty_unavailable}</strong> unavailable</span>
                  <span className="rl-stock-chip"><strong>{product.qty_purchased}</strong> purchased</span>
                </div>

                <div className="rl-cost-strip">
                  <div>
                    <span>Supplier quote</span>
                    <strong>{product.supplier_quoted_price !== null ? formatRs(product.supplier_quoted_price) : '—'}</strong>
                  </div>
                  <div>
                    <span>Purchase price</span>
                    <strong>{product.purchase_price !== null ? formatRs(product.purchase_price) : '—'}</strong>
                  </div>
                  <div>
                    <span>Landed cost (trip allocation)</span>
                    <strong>{costInfo.landed_cost > 0 ? formatRs(costInfo.landed_cost, true) : '—'}</strong>
                  </div>
                  <div>
                    <span>Suggested price ({markup}% markup)</span>
                    <strong>{suggested > 0 ? formatRs(suggested) : '—'}</strong>
                  </div>
                  <div>
                    <span>Linked orders / media</span>
                    <strong>{productOrders} / {productMediaCount}</strong>
                  </div>
                </div>
                <p className="rl-muted rl-small rl-cost-note">
                  Suggested price sirf guideline hai ({markup}% markup). Asli profit item cost, packing, courier, ads, fees aur return cost ke baad nikalta hai.
                </p>

                <details className="rl-order-details">
                  <summary>Details, sourcing, notes aur photos/videos</summary>
                  <div className="rl-detail-body">
                    <div className="rl-detail-grid">
                      <div><span>Source method</span><strong>{SOURCE_METHOD_LABELS[product.source_method]}</strong></div>
                      <div><span>Product status</span><strong>{PRODUCT_STATUS_LABELS[product.status]}</strong></div>
                      <div><span>Low stock threshold</span><strong>{product.low_stock_threshold}</strong></div>
                      <div><span>Supplier</span><strong>{product.supplier_name || '—'}</strong></div>
                      <div><span>Sourcing entry</span><strong>{linkedSourcing ? `${linkedSourcing.source_date ?? 'Date nahi'} · ${linkedSourcing.supplier_name ?? 'Supplier'}` : '—'}</strong></div>
                      <div><span>Last updated</span><strong>{formatPktDateTime(product.updated_at)}</strong></div>
                    </div>
                    <div className="rl-note-grid">
                      <div className="rl-note-card rl-note-emerald">
                        <h4>Confirmed details</h4>
                        <p>{product.confirmed_details || 'Koi confirmed detail likhi nahi.'}</p>
                      </div>
                      <div className="rl-note-card rl-note-amber">
                        <h4>Unconfirmed / missing details</h4>
                        <p>{product.unconfirmed_details || 'Kuch unconfirmed nahi.'}</p>
                      </div>
                      <div className="rl-note-card">
                        <h4>Description</h4>
                        <p className="rl-pre-line">{product.description || '—'}</p>
                      </div>
                      <div className="rl-note-card">
                        <h4>Public notes</h4>
                        <p>{product.public_notes || '—'}</p>
                      </div>
                      <div className="rl-note-card">
                        <h4>Internal notes</h4>
                        <p>{product.internal_notes || '—'}</p>
                      </div>
                      {linkedSourcing?.raw_text ? (
                        <div className="rl-note-card">
                          <h4>Supplier original message</h4>
                          <p className="rl-pre-line">{linkedSourcing.raw_text}</p>
                        </div>
                      ) : null}
                    </div>
                    <MediaManager productId={product.id} defaultUsage="website_main" title="Product photos aur videos" />
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      )}

      {stockModal ? (
        <StockModal
          product={stockModal.product}
          mode={stockModal.mode}
          onClose={() => setStockModal(null)}
        />
      ) : null}
    </div>
  );
}

function filteredCount(products: Product[], total: number): string {
  return products.length === total ? 'Sab' : `${products.length}`;
}

function StockModal({
  product,
  mode,
  onClose,
}: {
  product: Product;
  mode: StockMode;
  onClose: () => void;
}) {
  const { runAction, busyAction } = useRavaluxe();
  const [qty, setQty] = useState('1');
  const [adjustment, setAdjustment] = useState('mark_damaged');
  const [error, setError] = useState<string | null>(null);
  const working = busyAction === 'add_stock' || busyAction === 'adjust_stock';

  async function handleSubmit() {
    setError(null);
    const quantity = Number(qty || 0);
    if (!Number.isInteger(quantity) || quantity < 1) {
      setError('Quantity 1 ya zyada poori number likhein.');
      return;
    }
    const result =
      mode === 'add'
        ? await runAction('add_stock', { product_id: product.id, qty: quantity }, 'Stock add ho gaya.')
        : await runAction(
            'adjust_stock',
            { product_id: product.id, qty: quantity, adjustment },
            'Stock adjust ho gaya.',
          );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title={mode === 'add' ? `Stock add: ${product.sku}` : `Stock adjust: ${product.sku}`}
      subtitle={`${product.title} · Available ${product.qty_available} · Reserved ${product.qty_reserved} · Returned ${product.qty_returned}`}
      onClose={onClose}
      size="sm"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={working}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSubmit()} disabled={working}>
            {working ? <span className="spinner" /> : null}
            {mode === 'add' ? 'Stock add karein' : 'Adjust karein'}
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
      {mode === 'add' ? (
        <div className="rl-form-section">
          <Field label="Kitni watches add karni hain?" required>
            <RlInput type="number" min={1} step={1} value={qty} onChange={(event) => setQty(event.target.value)} />
          </Field>
          <p className="rl-muted rl-small">Ye quantity purchased aur available dono mein add hogi. Purani stock badalti nahi.</p>
        </div>
      ) : (
        <div className="rl-form-section">
          <Field label="Adjustment type" required>
            <RlSelect value={adjustment} onChange={(event) => setAdjustment(event.target.value)}>
              <option value="mark_damaged">Available se damaged mark karein</option>
              <option value="mark_unavailable">Available se unavailable mark karein</option>
              <option value="returned_to_available">Returned se wapas available karein</option>
              <option value="returned_to_damaged">Returned se damaged mark karein</option>
            </RlSelect>
          </Field>
          <Field label="Quantity" required>
            <RlInput type="number" min={1} step={1} value={qty} onChange={(event) => setQty(event.target.value)} />
          </Field>
          <p className="rl-muted rl-small">Returned ya available se zyada quantity adjust nahi ho sakti; system check karega.</p>
        </div>
      )}
    </Modal>
  );
}
