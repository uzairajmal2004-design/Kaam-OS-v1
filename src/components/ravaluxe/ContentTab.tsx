'use client';

import { useMemo, useState } from 'react';
import {
  IconAlert,
  IconCheck,
  IconCheckCircle,
  IconClipboard,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconSparkles,
  IconStorefront,
  IconTag,
} from '@/components/Icons';
import {
  DRAFT_CHANNELS,
  DRAFT_CHANNEL_LABELS,
  INCOMPLETE_LISTING_STATUSES,
  LISTING_CHANNELS,
  LISTING_STATUSES,
  LISTING_STATUS_LABELS,
  type DraftChannel,
  type ListingChannel,
  type ListingStatus,
} from '@/lib/ravaluxe/constants';
import { formatPktDateTime, formatRs, suggestedPrice } from '@/lib/ravaluxe/calculations';
import type { ChannelListing, ContentDraft, Product } from '@/lib/ravaluxe/types';
import {
  Badge,
  CheckLine,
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

const CHANNEL_LABELS_LOCAL: Record<ListingChannel, string> = {
  woocommerce: 'WooCommerce',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  daraz: 'Daraz',
  olx: 'OLX',
  publer: 'Publer',
};

const LISTING_TONES: Record<ListingStatus, Tone> = {
  content_ready: 'sky',
  needs_review: 'amber',
  approved: 'emerald',
  published: 'emerald',
  update_required: 'violet',
  out_of_stock: 'rose',
};

const DRAFT_FIELD_LABELS: Array<{ key: keyof ContentDraft; label: string }> = [
  { key: 'title', label: 'Title' },
  { key: 'description', label: 'Description' },
  { key: 'seo_title', label: 'SEO title' },
  { key: 'meta_description', label: 'Meta description' },
  { key: 'slug', label: 'Slug' },
  { key: 'keywords', label: 'Keywords' },
  { key: 'alt_text', label: 'Image alt text' },
  { key: 'caption', label: 'Social caption' },
  { key: 'video_script', label: 'Video script' },
  { key: 'ad_copy', label: 'Ad copy' },
  { key: 'hashtags', label: 'Hashtags' },
  { key: 'missing_info', label: 'Missing info / confirm karna hai' },
];

function draftDisplayValue(draft: ContentDraft, key: keyof ContentDraft): string {
  const value = draft[key];
  return typeof value === 'string' ? value : '';
}

function draftToText(draft: ContentDraft): string {
  return DRAFT_FIELD_LABELS.map(({ key, label }) => {
    const value = draftDisplayValue(draft, key);
    return value ? `${label}:\n${value}` : '';
  })
    .filter(Boolean)
    .join('\n\n');
}

function listingToText(listing: ChannelListing): string {
  return [
    listing.title ? `Title:\n${listing.title}` : '',
    listing.caption ? `Caption:\n${listing.caption}` : '',
    listing.description ? `Description:\n${listing.description}` : '',
    listing.price !== null ? `Price: ${formatRs(listing.price)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export default function ContentTab() {
  const [view, setView] = useState<'content' | 'listings'>('content');
  return (
    <div className="rl-tab-stack">
      <div className="rl-section-head">
        <div>
          <h2>Content aur listings</h2>
          <p className="rl-muted">
            AI se channel-specific draft banayein, review karke approve karein, phir manual ya WooCommerce official API se list karein.
          </p>
        </div>
        <div className="rl-subtabs" role="tablist" aria-label="Content views">
          <button type="button" className={view === 'content' ? 'is-active' : ''} onClick={() => setView('content')}>
            <IconSparkles />
            AI content
          </button>
          <button type="button" className={view === 'listings' ? 'is-active' : ''} onClick={() => setView('listings')}>
            <IconStorefront />
            Listings
          </button>
        </div>
      </div>
      {view === 'content' ? <ContentWorkspace /> : <ListingsView />}
    </div>
  );
}

function ContentWorkspace() {
  const { data, runAction, busyAction, setTab } = useRavaluxe();
  const [requestedProductId, setRequestedProductId] = useState('');
  const [selectedChannels, setSelectedChannels] = useState<DraftChannel[]>([...DRAFT_CHANNELS]);
  const [instructions, setInstructions] = useState('');
  const [draftModal, setDraftModal] = useState<ContentDraft | null | undefined>(undefined);
  const [channelFilter, setChannelFilter] = useState<'all' | DraftChannel>('all');
  const [error, setError] = useState<string | null>(null);

  const activeProductId = data.products.some((product) => product.id === requestedProductId)
    ? requestedProductId
    : data.products[0]?.id ?? '';
  const product = data.products.find((row) => row.id === activeProductId);
  const drafts = useMemo(
    () =>
      data.drafts
        .filter((draft) => draft.product_id === activeProductId)
        .filter((draft) => channelFilter === 'all' || draft.channel === channelFilter)
        .sort((a, b) => {
          if (a.channel !== b.channel) return DRAFT_CHANNELS.indexOf(a.channel) - DRAFT_CHANNELS.indexOf(b.channel);
          return b.version - a.version;
        }),
    [data.drafts, activeProductId, channelFilter],
  );
  const approvedMedia = product ? data.media.filter((item) => item.product_id === product.id && item.is_approved) : [];
  const generating = busyAction === 'generate_content';

  function toggleChannel(channel: DraftChannel) {
    setSelectedChannels((prev) => (prev.includes(channel) ? prev.filter((value) => value !== channel) : [...prev, channel]));
  }

  async function handleGenerate() {
    setError(null);
    if (!product) {
      setError('Pehle product chunein.');
      return;
    }
    if (selectedChannels.length === 0) {
      setError('Kam az kam ek channel select karein.');
      return;
    }
    if (!data.integrations.aiConfigured) {
      setError('AI configured nahi hai. Manual draft editor use karein.');
      return;
    }
    const result = await runAction('generate_content', {
      product_id: product.id,
      channels: selectedChannels,
      instructions: instructions.trim(),
    });
    if (result.ok) setInstructions('');
  }

  return (
    <>
      {!data.integrations.aiConfigured ? (
        <InfoNote tone="amber">
          AI key server par set nahi hai. Aap <strong>manual draft</strong> likh sakte hain aur listings manage kar sakte hain; AI generate button tab tak kaam nahi karega jab tak <code>AI_API_KEY</code> (ya Gemini/Groq key) configure na ho.
        </InfoNote>
      ) : null}
      <InfoNote tone="slate">
        AI sirf product ki <strong>confirmed details</strong> use karta hai. Jo confirm nahi (warranty, water resistance, originality, box waghera) woh “Confirm karna hai” mein aata hai. Kuch bhi public publish apne approve ke baghair nahi hota.
      </InfoNote>

      <div className="rl-two-col rl-content-layout">
        <section className="rl-panel">
          <div className="rl-panel-head">
            <div>
              <h3>Product aur generation</h3>
              <p className="rl-muted">Pehle product chunein, channel select karein, phir AI draft banayein.</p>
            </div>
          </div>
          {data.products.length === 0 ? (
            <EmptyState
              icon={<IconTag />}
              title="Pehle product add karein"
              text="Content generate karne ke liye product ka SKU, confirmed details aur cost hona chahiye."
              action={
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('products')}>
                  <IconPlus />
                  Products tab
                </button>
              }
            />
          ) : (
            <>
              <Field label="Product" required>
                <RlSelect value={activeProductId} onChange={(event) => setRequestedProductId(event.target.value)}>
                  {data.products.map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.sku} — {row.title}
                    </option>
                  ))}
                </RlSelect>
              </Field>
              <div className="rl-form-section">
                <div className="rl-subhead-row">
                  <span className="rl-label">Channels</span>
                  <button
                    type="button"
                    className="rl-link-btn"
                    onClick={() =>
                      setSelectedChannels(selectedChannels.length === DRAFT_CHANNELS.length ? [] : [...DRAFT_CHANNELS])
                    }
                  >
                    {selectedChannels.length === DRAFT_CHANNELS.length ? 'Sab hatayein' : 'Sab select karein'}
                  </button>
                </div>
                <div className="rl-check-grid">
                  {DRAFT_CHANNELS.map((channel) => (
                    <CheckLine
                      key={channel}
                      checked={selectedChannels.includes(channel)}
                      onChange={() => toggleChannel(channel)}
                      label={DRAFT_CHANNEL_LABELS[channel]}
                    />
                  ))}
                </div>
              </div>
              <Field label="Extra instructions (optional)" hint="Misal: Eid sale ke liye, ya simple Urdu caption.">
                <RlTextarea
                  rows={2}
                  value={instructions}
                  onChange={(event) => setInstructions(event.target.value)}
                  maxLength={1500}
                  placeholder="Tone, offer, audience..."
                />
              </Field>
              {error ? (
                <div className="rl-form-error">
                  <IconAlert />
                  <span>{error}</span>
                </div>
              ) : null}
              <div className="rl-inline-actions rl-gap-top">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleGenerate()}
                  disabled={generating || !data.integrations.aiConfigured}
                >
                  {generating ? <span className="spinner" /> : <IconSparkles />}
                  {generating ? 'Draft ban rahe hain...' : 'AI draft generate karein'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setDraftModal(null)}
                  disabled={!product}
                >
                  <IconPlus />
                  Manual draft
                </button>
              </div>

              {product ? (
                <div className="rl-product-truth">
                  <div className="rl-subhead-row">
                    <h4>Product ki sachai</h4>
                    <Badge tone={approvedMedia.length > 0 ? 'emerald' : 'amber'}>
                      {approvedMedia.length} approved media
                    </Badge>
                  </div>
                  {approvedMedia.length === 0 ? (
                    <p className="rl-inline-warning">
                      <IconAlert /> Koi approved photo/video nahi hai. Listing publish karne se pehle Products tab mein media upload/approve karein.
                    </p>
                  ) : null}
                  <div className="rl-note-grid">
                    <div className="rl-note-card rl-note-emerald">
                      <h4>Confirmed</h4>
                      <p>{product.confirmed_details || '—'}</p>
                    </div>
                    <div className="rl-note-card rl-note-amber">
                      <h4>Unconfirmed / missing</h4>
                      <p>{product.unconfirmed_details || '—'}</p>
                    </div>
                  </div>
                  <button type="button" className="rl-link-btn" onClick={() => setTab('products')}>
                    Products tab mein details / media edit karein
                  </button>
                </div>
              ) : null}
            </>
          )}
        </section>

        <section className="rl-panel">
          <div className="rl-panel-head">
            <div>
              <h3>Drafts {product ? <span className="rl-muted">· {product.sku}</span> : null}</h3>
              <p className="rl-muted">Review karein, approve karein, phir listing mein bhejein. Purane versions bhi rehte hain.</p>
            </div>
            {product ? (
              <RlSelect value={channelFilter} onChange={(event) => setChannelFilter(event.target.value as 'all' | DraftChannel)} aria-label="Draft channel filter">
                <option value="all">Sab channels</option>
                {DRAFT_CHANNELS.map((channel) => (
                  <option key={channel} value={channel}>
                    {DRAFT_CHANNEL_LABELS[channel]}
                  </option>
                ))}
              </RlSelect>
            ) : null}
          </div>
          {!product ? null : drafts.length === 0 ? (
            <EmptyState
              icon={<IconSparkles />}
              title="Is product ke liye koi draft nahi"
              text="AI draft generate karein ya manual draft likhein. Har channel ke liye alag content banega."
              action={
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDraftModal(null)}>
                  <IconPlus />
                  Manual draft
                </button>
              }
            />
          ) : (
            <div className="rl-stack">
              {drafts.map((draft) => {
                const isAds = draft.channel === 'ads';
                return (
                  <article key={draft.id} className={`rl-draft-card${draft.approved ? ' rl-draft-approved' : ''}`}>
                    <div className="rl-order-head">
                      <div className="rl-order-title">
                        <div className="rl-chips">
                          <Badge tone="violet">{DRAFT_CHANNEL_LABELS[draft.channel]}</Badge>
                          <Badge tone="slate">v{draft.version}</Badge>
                          <Badge tone={draft.source === 'ai' ? 'sky' : 'neutral'}>{draft.source === 'ai' ? 'AI' : 'Manual'}</Badge>
                          {draft.approved ? <Badge tone="emerald">Approved</Badge> : <Badge tone="amber">Review pending</Badge>}
                        </div>
                        <p className="rl-muted rl-small">{formatPktDateTime(draft.created_at)}</p>
                      </div>
                      <div className="rl-inline-actions">
                        {!draft.approved ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => void runAction('approve_draft', { id: draft.id }, `v${draft.version} approve ho gaya.`)}
                            disabled={busyAction !== null}
                          >
                            <IconCheck />
                            Approve
                          </button>
                        ) : null}
                        <button type="button" className="rl-icon-btn" onClick={() => setDraftModal(draft)} aria-label="Draft edit karein" title="Naya version edit karein">
                          <IconPencil />
                        </button>
                        <DeleteButton
                          title="Draft delete karein?"
                          message={`${DRAFT_CHANNEL_LABELS[draft.channel]} v${draft.version} delete ho jayega.`}
                          onConfirm={() => runAction('delete_draft', { id: draft.id }, 'Draft delete ho gaya.')}
                        />
                      </div>
                    </div>

                    {draft.missing_info ? (
                      <p className="rl-inline-warning">
                        <IconAlert /> <strong>Confirm karna hai:</strong> {draft.missing_info}
                      </p>
                    ) : null}

                    <div className="rl-draft-fields">
                      {DRAFT_FIELD_LABELS.filter(({ key }) => key !== 'missing_info').map(({ key, label }) => {
                        const value = draftDisplayValue(draft, key);
                        if (!value) return null;
                        return (
                          <div key={key} className="rl-draft-field">
                            <div className="rl-subhead-row">
                              <span className="rl-label">{label}</span>
                              <CopyButton text={value} label="Copy" />
                            </div>
                            <p className="rl-pre-line">{value}</p>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rl-inline-actions rl-draft-actions">
                      <CopyButton text={draftToText(draft)} label="Poora draft copy" />
                      {!isAds ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            void runAction(
                              'draft_to_listing',
                              { id: draft.id },
                              `${draft.channel} listing mein content copy ho gaya. Listings tab mein review karein.`,
                            )
                          }
                          disabled={busyAction !== null}
                        >
                          <IconStorefront />
                          Listing mein bhejein
                        </button>
                      ) : (
                        <span className="rl-muted rl-small">Ads draft Ads tab mein use karein.</span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {draftModal !== undefined && product ? (
        <DraftFormModal
          productId={product.id}
          productTitle={product.title}
          draft={draftModal}
          initialChannel={channelFilter === 'all' ? 'woocommerce' : channelFilter}
          onClose={() => setDraftModal(undefined)}
        />
      ) : null}
    </>
  );
}

function DraftFormModal({
  productId,
  productTitle,
  draft,
  initialChannel,
  onClose,
}: {
  productId: string;
  productTitle: string;
  draft: ContentDraft | null;
  initialChannel: DraftChannel;
  onClose: () => void;
}) {
  const { runAction, busyAction } = useRavaluxe();
  const [channel, setChannel] = useState<DraftChannel>(draft?.channel ?? initialChannel);
  const [fields, setFields] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const { key } of DRAFT_FIELD_LABELS) {
      initial[key] = draft ? draftDisplayValue(draft, key) : '';
    }
    return initial;
  });
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'save_draft';

  function setField(key: string, value: string) {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    setError(null);
    if (!DRAFT_FIELD_LABELS.some(({ key }) => (fields[key] ?? '').trim())) {
      setError('Kam az kam ek field likhein.');
      return;
    }
    const result = await runAction(
      'save_draft',
      {
        product_id: productId,
        channel,
        source: draft?.source ?? 'manual',
        ...Object.fromEntries(DRAFT_FIELD_LABELS.map(({ key }) => [key, (fields[key] ?? '').trim()])),
      },
      draft ? 'Naya draft version save ho gaya.' : 'Manual draft save ho gaya.',
    );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title={draft ? `${DRAFT_CHANNEL_LABELS[draft.channel]} draft ka naya version` : 'Manual draft'}
      subtitle={`${productTitle} — save karne par naya version banega; approval phir se chahiye hogi.`}
      onClose={onClose}
      size="lg"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <span className="spinner" /> : null}
            {draft ? 'Naya version save karein' : 'Draft save karein'}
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
        <Field label="Channel" required>
          <RlSelect value={channel} onChange={(event) => setChannel(event.target.value as DraftChannel)} disabled={Boolean(draft)}>
            {DRAFT_CHANNELS.map((row) => (
              <option key={row} value={row}>
                {DRAFT_CHANNEL_LABELS[row]}
              </option>
            ))}
          </RlSelect>
        </Field>
        <div className="rl-field rl-field-end">
          <span className="rl-label">Factual reminder</span>
          <p className="rl-hint">Unconfirmed cheezein claim na karein; missing info alag likhein.</p>
        </div>
        <Field label="Title" className="rl-span-2">
          <RlInput value={fields.title ?? ''} onChange={(event) => setField('title', event.target.value)} maxLength={500} />
        </Field>
        <Field label="Description" className="rl-span-2">
          <RlTextarea rows={4} value={fields.description ?? ''} onChange={(event) => setField('description', event.target.value)} maxLength={20000} />
        </Field>
        <Field label="Social caption">
          <RlTextarea rows={3} value={fields.caption ?? ''} onChange={(event) => setField('caption', event.target.value)} maxLength={8000} />
        </Field>
        <Field label="Ad copy">
          <RlTextarea rows={3} value={fields.ad_copy ?? ''} onChange={(event) => setField('ad_copy', event.target.value)} maxLength={6000} />
        </Field>
        <Field label="SEO title">
          <RlInput value={fields.seo_title ?? ''} onChange={(event) => setField('seo_title', event.target.value)} maxLength={500} />
        </Field>
        <Field label="Meta description">
          <RlTextarea rows={2} value={fields.meta_description ?? ''} onChange={(event) => setField('meta_description', event.target.value)} maxLength={1000} />
        </Field>
        <Field label="Slug">
          <RlInput value={fields.slug ?? ''} onChange={(event) => setField('slug', event.target.value)} maxLength={300} />
        </Field>
        <Field label="Keywords">
          <RlInput value={fields.keywords ?? ''} onChange={(event) => setField('keywords', event.target.value)} maxLength={2000} />
        </Field>
        <Field label="Image alt text">
          <RlInput value={fields.alt_text ?? ''} onChange={(event) => setField('alt_text', event.target.value)} maxLength={1000} />
        </Field>
        <Field label="Hashtags">
          <RlInput value={fields.hashtags ?? ''} onChange={(event) => setField('hashtags', event.target.value)} maxLength={2000} />
        </Field>
        <Field label="Video script" className="rl-span-2">
          <RlTextarea rows={3} value={fields.video_script ?? ''} onChange={(event) => setField('video_script', event.target.value)} maxLength={12000} />
        </Field>
        <Field label="Missing info / confirm karna hai" className="rl-span-2">
          <RlTextarea rows={2} value={fields.missing_info ?? ''} onChange={(event) => setField('missing_info', event.target.value)} maxLength={4000} />
        </Field>
      </div>
    </Modal>
  );
}

function ListingsView() {
  const { data, runAction, busyAction } = useRavaluxe();
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'all' | ListingChannel>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ListingStatus>('all');
  const [listingModal, setListingModal] = useState<ChannelListing | null | undefined>(undefined);
  const [wooSync, setWooSync] = useState<ChannelListing | null>(null);
  const [wooPublish, setWooPublish] = useState<ChannelListing | null>(null);

  const listings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.listings]
      .filter((listing) => {
        if (channelFilter !== 'all' && listing.channel !== channelFilter) return false;
        if (statusFilter !== 'all' && listing.status !== statusFilter) return false;
        if (!q) return true;
        const product = data.products.find((row) => row.id === listing.product_id);
        return [product?.title ?? '', product?.sku ?? '', listing.title ?? '', listing.caption ?? '', listing.description ?? '']
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  }, [data.listings, data.products, search, channelFilter, statusFilter]);

  const publishedCount = data.listings.filter((listing) => listing.status === 'published').length;
  const approvedCount = data.listings.filter((listing) => listing.status === 'approved').length;
  const incompleteCount = data.listings.filter((listing) => INCOMPLETE_LISTING_STATUSES.includes(listing.status)).length;

  return (
    <>
      <InfoNote tone="slate">
        Social, Daraz, OLX aur Publer posting <strong>manual</strong> hai — content copy karein aur khud post karein. Sirf WooCommerce official API connected hone par “Woo draft sync” aur “Live publish” kaam karte hain; har live action confirmation maangta hai.
      </InfoNote>
      <div className="rl-stat-grid">
        <StatCard label="Total listings" value={data.listings.length} tone="violet" />
        <StatCard label="Published" value={publishedCount} tone="emerald" />
        <StatCard label="Approved — publish pending" value={approvedCount} tone="sky" />
        <StatCard label="Incomplete / review pending" value={incompleteCount} tone={incompleteCount > 0 ? 'amber' : 'neutral'} />
      </div>
      <div className="rl-section-head">
        <div>
          <h3 className="rl-h3">Channel listings</h3>
          <p className="rl-muted">Har product + channel ki ek listing hoti hai. Approved draft se content bhar sakte hain.</p>
        </div>
        <div className="rl-head-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setListingModal(null)} disabled={data.products.length === 0}>
            <IconPlus />
            Nayi listing
          </button>
        </div>
      </div>
      <div className="rl-toolbar rl-toolbar-wrap">
        <RlInput placeholder="Search product, SKU, listing title..." value={search} onChange={(event) => setSearch(event.target.value)} />
        <RlSelect value={channelFilter} onChange={(event) => setChannelFilter(event.target.value as 'all' | ListingChannel)}>
          <option value="all">Sab channels</option>
          {LISTING_CHANNELS.map((channel) => (
            <option key={channel} value={channel}>
              {CHANNEL_LABELS_LOCAL[channel]}
            </option>
          ))}
        </RlSelect>
        <RlSelect value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | ListingStatus)}>
          <option value="all">Sab statuses</option>
          {LISTING_STATUSES.map((status) => (
            <option key={status} value={status}>
              {LISTING_STATUS_LABELS[status]}
            </option>
          ))}
        </RlSelect>
      </div>

      {data.listings.length === 0 ? (
        <EmptyState
          icon={<IconStorefront />}
          title="Abhi koi listing nahi"
          text="Draft approve kar ke “Listing mein bhejein” dabayein, ya yahan se nayi listing banayein. Kuch bhi automatically publish nahi hota."
          action={
            data.products.length > 0 ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setListingModal(null)}>
                <IconPlus />
                Nayi listing
              </button>
            ) : undefined
          }
        />
      ) : listings.length === 0 ? (
        <EmptyState icon={<IconClipboard />} title="Koi listing match nahi hui" text="Filter ya search badlein." />
      ) : (
        <div className="rl-stack">
          {listings.map((listing) => {
            const product = data.products.find((row) => row.id === listing.product_id);
            const approvedMediaCount = data.media.filter((item) => item.product_id === listing.product_id && item.is_approved).length;
            const canWooSync =
              listing.channel === 'woocommerce' &&
              data.integrations.woocommerceConfigured &&
              (listing.status === 'approved' || listing.status === 'published');
            const canWooPublish =
              listing.channel === 'woocommerce' &&
              data.integrations.woocommerceConfigured &&
              Boolean(listing.woo_product_id) &&
              listing.woo_status !== 'publish' &&
              listing.status === 'approved';
            return (
              <article key={listing.id} className="rl-listing-card">
                <div className="rl-order-head">
                  <div className="rl-order-title">
                    <div className="rl-chips">
                      <Badge tone="violet">{CHANNEL_LABELS_LOCAL[listing.channel]}</Badge>
                      <Badge tone={LISTING_TONES[listing.status]}>{LISTING_STATUS_LABELS[listing.status]}</Badge>
                      {listing.price !== null ? <Badge tone="emerald">{formatRs(listing.price)}</Badge> : null}
                      {listing.channel === 'woocommerce' && listing.woo_product_id ? (
                        <Badge tone={listing.woo_status === 'publish' ? 'emerald' : 'sky'}>
                          Woo #{listing.woo_product_id} · {listing.woo_status ?? 'draft'}
                        </Badge>
                      ) : null}
                      <Badge tone={approvedMediaCount > 0 ? 'emerald' : 'amber'}>{approvedMediaCount} approved media</Badge>
                    </div>
                    <p className="rl-order-customer">{listing.title || product?.title || 'Title nahi'}</p>
                    <p className="rl-muted rl-small">
                      {product ? `${product.sku} · ${product.title}` : 'Product delete ho gaya'}
                      {listing.published_at ? ` · Published ${formatPktDateTime(listing.published_at)}` : ''}
                      {listing.last_synced_at ? ` · Synced ${formatPktDateTime(listing.last_synced_at)}` : ''}
                    </p>
                  </div>
                  <div className="rl-inline-actions">
                    <CopyButton text={listingToText(listing)} label="Content copy" />
                    <button type="button" className="rl-icon-btn" onClick={() => setListingModal(listing)} aria-label="Listing edit karein" title="Edit">
                      <IconPencil />
                    </button>
                    <DeleteButton
                      title="Listing delete karein?"
                      message={`${CHANNEL_LABELS_LOCAL[listing.channel]} listing delete ho jayegi. WooCommerce par live product delete nahi hota.`}
                      onConfirm={() => runAction('delete_listing', { id: listing.id }, 'Listing delete ho gayi.')}
                    />
                  </div>
                </div>

                {listing.listing_url ? (
                  <p className="rl-small">
                    <a href={listing.listing_url} target="_blank" rel="noreferrer" className="rl-inline-link">
                      Listing URL kholein
                    </a>
                  </p>
                ) : null}
                {approvedMediaCount === 0 ? (
                  <p className="rl-inline-warning">
                    <IconAlert /> Approved media nahi hai — listing publish / sync se pehle Products tab mein original/edited photo upload kar ke approve karein.
                  </p>
                ) : null}

                {listing.channel === 'woocommerce' ? (
                  <div className="rl-inline-actions rl-woo-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setWooSync(listing)}
                      disabled={!canWooSync || busyAction !== null}
                      title={
                        !data.integrations.woocommerceConfigured
                          ? 'WooCommerce API keys configured nahi'
                          : listing.status !== 'approved' && listing.status !== 'published'
                            ? 'Pehle listing ko Approved mark karein'
                            : 'WooCommerce draft create/update karein'
                      }
                    >
                      <IconRefresh />
                      {listing.woo_product_id ? 'Woo draft update' : 'Woo draft sync'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setWooPublish(listing)}
                      disabled={!canWooPublish || busyAction !== null}
                      title={
                        !data.integrations.woocommerceConfigured
                          ? 'WooCommerce API keys configured nahi'
                          : !listing.woo_product_id
                            ? 'Pehle Woo draft sync karein'
                            : listing.woo_status === 'publish'
                              ? 'Ye pehle se live publish hai'
                              : 'Listing ko Approved mark karein'
                      }
                    >
                      <IconCheckCircle />
                      Live publish
                    </button>
                    {!data.integrations.woocommerceConfigured ? (
                      <span className="rl-muted rl-small">WooCommerce API configured nahi — manual workflow use karein.</span>
                    ) : null}
                  </div>
                ) : (
                  <p className="rl-muted rl-small">
                    Manual channel: content copy kar ke {CHANNEL_LABELS_LOCAL[listing.channel]} par khud post karein. Koi auto-post nahi hota.
                  </p>
                )}

                <details className="rl-order-details">
                  <summary>Listing content, media notes aur details</summary>
                  <div className="rl-detail-body">
                    {listing.caption ? (
                      <div className="rl-draft-field">
                        <div className="rl-subhead-row">
                          <span className="rl-label">Caption</span>
                          <CopyButton text={listing.caption} label="Copy" />
                        </div>
                        <p className="rl-pre-line">{listing.caption}</p>
                      </div>
                    ) : null}
                    {listing.description ? (
                      <div className="rl-draft-field">
                        <div className="rl-subhead-row">
                          <span className="rl-label">Description</span>
                          <CopyButton text={listing.description} label="Copy" />
                        </div>
                        <p className="rl-pre-line">{listing.description}</p>
                      </div>
                    ) : null}
                    <div className="rl-detail-grid">
                      <div><span>Listing price</span><strong>{listing.price !== null ? formatRs(listing.price) : '—'}</strong></div>
                      <div><span>Media notes</span><strong>{listing.media_notes || '—'}</strong></div>
                      <div><span>Notes</span><strong>{listing.notes || '—'}</strong></div>
                      <div><span>Last updated</span><strong>{formatPktDateTime(listing.updated_at)}</strong></div>
                    </div>
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      )}

      {listingModal !== undefined ? (
        <ListingFormModal listing={listingModal} onClose={() => setListingModal(undefined)} />
      ) : null}
      {wooSync ? <WooSyncDialog listing={wooSync} onClose={() => setWooSync(null)} /> : null}
      {wooPublish ? <WooPublishDialog listing={wooPublish} onClose={() => setWooPublish(null)} /> : null}
    </>
  );
}

function defaultPriceForProduct(product: Product | undefined, markup: number): string {
  if (!product) return '';
  const cost = Number(product.purchase_price ?? product.supplier_quoted_price ?? 0);
  return cost > 0 ? String(Math.round(suggestedPrice(cost, markup))) : '';
}

function ListingFormModal({
  listing,
  onClose,
}: {
  listing: ChannelListing | null;
  onClose: () => void;
}) {
  const { data, runAction, busyAction } = useRavaluxe();
  const initialProduct = listing
    ? data.products.find((product) => product.id === listing.product_id)
    : data.products[0];
  const [form, setForm] = useState(() => ({
    product_id: listing?.product_id ?? initialProduct?.id ?? '',
    channel: listing?.channel ?? ('woocommerce' as ListingChannel),
    status: listing?.status ?? ('needs_review' as ListingStatus),
    title: listing?.title ?? initialProduct?.title ?? '',
    caption: listing?.caption ?? '',
    description: listing?.description ?? initialProduct?.description ?? '',
    price: listing?.price !== null && listing?.price !== undefined ? String(listing.price) : defaultPriceForProduct(initialProduct, Number(data.settings.markup_percent || 0)),
    listing_url: listing?.listing_url ?? '',
    media_notes: listing?.media_notes ?? '',
    notes: listing?.notes ?? '',
  }));
  const [error, setError] = useState<string | null>(null);
  const saving = busyAction === 'save_listing';
  const selectedProduct = data.products.find((product) => product.id === form.product_id);

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function selectProduct(productId: string) {
    const product = data.products.find((row) => row.id === productId);
    setForm((prev) => ({
      ...prev,
      product_id: productId,
      title: listing ? prev.title : product?.title ?? prev.title,
      description: listing ? prev.description : product?.description ?? prev.description,
      price: listing ? prev.price : defaultPriceForProduct(product, Number(data.settings.markup_percent || 0)) || prev.price,
    }));
  }

  function fillFromApprovedDraft() {
    if (!form.product_id) return;
    const draft = data.drafts
      .filter((row) => row.product_id === form.product_id && row.channel === form.channel && row.approved)
      .sort((a, b) => b.version - a.version)[0];
    if (!draft) {
      setError(`${CHANNEL_LABELS_LOCAL[form.channel]} ka koi approved draft nahi mila.`);
      return;
    }
    setError(null);
    setForm((prev) => ({
      ...prev,
      title: draft.title ?? prev.title,
      description:
        form.channel === 'tiktok'
          ? draft.video_script ?? draft.description ?? prev.description
          : draft.description ?? prev.description,
      caption:
        form.channel === 'woocommerce'
          ? draft.caption ?? draft.ad_copy ?? prev.caption
          : [draft.caption ?? draft.ad_copy ?? '', draft.hashtags ?? ''].filter(Boolean).join('\n\n') || prev.caption,
    }));
  }

  async function handleSave() {
    setError(null);
    if (!form.product_id) {
      setError('Product select karein.');
      return;
    }
    if (!form.title.trim() && !form.description.trim() && !form.caption.trim()) {
      setError('Title, description ya caption mein se kuch to likhein.');
      return;
    }
    const result = await runAction(
      'save_listing',
      {
        product_id: form.product_id,
        channel: form.channel,
        status: form.status,
        title: form.title.trim(),
        description: form.description.trim(),
        caption: form.caption.trim(),
        price: form.price.trim(),
        listing_url: form.listing_url.trim(),
        media_notes: form.media_notes.trim(),
        notes: form.notes.trim(),
      },
      listing ? 'Listing update ho gayi.' : 'Listing save ho gayi.',
    );
    if (result.ok) onClose();
  }

  return (
    <Modal
      title={listing ? 'Listing edit karein' : 'Nayi listing'}
      subtitle="Listing save karne se public publish nahi hota. Approved draft se content bhi bhar sakte hain."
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
        <Field label="Product" required>
          <RlSelect value={form.product_id} onChange={(event) => selectProduct(event.target.value)} disabled={Boolean(listing)}>
            {data.products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.sku} — {product.title}
              </option>
            ))}
          </RlSelect>
        </Field>
        <Field label="Channel" required>
          <RlSelect value={form.channel} onChange={(event) => update('channel', event.target.value as ListingChannel)} disabled={Boolean(listing)}>
            {LISTING_CHANNELS.map((channel) => (
              <option key={channel} value={channel}>
                {CHANNEL_LABELS_LOCAL[channel]}
              </option>
            ))}
          </RlSelect>
        </Field>
        <Field label="Listing status">
          <RlSelect value={form.status} onChange={(event) => update('status', event.target.value as ListingStatus)}>
            {LISTING_STATUSES.map((status) => (
              <option key={status} value={status}>
                {LISTING_STATUS_LABELS[status]}
              </option>
            ))}
          </RlSelect>
        </Field>
      </div>
      <div className="rl-inline-actions rl-gap-top">
        <button type="button" className="btn btn-secondary btn-sm" onClick={fillFromApprovedDraft}>
          <IconSparkles />
          Approved draft se content bharein
        </button>
        <span className="rl-muted rl-small">Draft ka channel listing channel se match karna chahiye.</span>
      </div>
      <div className="rl-grid rl-grid-3 rl-gap-top">
        <Field label="Price (Rs)" hint="Suggested price 40% markup; final price aap set karein.">
          <RlInput type="number" min={0} step="0.01" value={form.price} onChange={(event) => update('price', event.target.value)} />
        </Field>
        <Field label="Listing URL" className="rl-span-2" hint="Publish hone ke baad live link paste karein.">
          <RlInput value={form.listing_url} onChange={(event) => update('listing_url', event.target.value)} placeholder="https://..." />
        </Field>
        <Field label="Listing title" className="rl-span-3">
          <RlInput value={form.title} onChange={(event) => update('title', event.target.value)} maxLength={500} />
        </Field>
        <Field label="Caption / social copy" className="rl-span-3">
          <RlTextarea rows={3} value={form.caption} onChange={(event) => update('caption', event.target.value)} maxLength={8000} />
        </Field>
        <Field label="Description" className="rl-span-3">
          <RlTextarea rows={4} value={form.description} onChange={(event) => update('description', event.target.value)} maxLength={20000} />
        </Field>
        <Field label="Media notes">
          <RlInput value={form.media_notes} onChange={(event) => update('media_notes', event.target.value)} maxLength={4000} placeholder="Kaunsi photos use hui..." />
        </Field>
        <Field label="Internal notes" className="rl-span-2">
          <RlInput value={form.notes} onChange={(event) => update('notes', event.target.value)} maxLength={3000} />
        </Field>
      </div>
      {selectedProduct ? (
        <details className="rl-details" open={false}>
          <summary>Is product ke media (upload / approve) — {selectedProduct.sku}</summary>
          <MediaManager productId={selectedProduct.id} defaultUsage={form.channel === 'woocommerce' ? 'website_main' : 'social_square'} title="Listing media" />
        </details>
      ) : null}
    </Modal>
  );
}

function WooSyncDialog({ listing, onClose }: { listing: ChannelListing; onClose: () => void }) {
  const { runAction, busyAction } = useRavaluxe();
  const [confirmExisting, setConfirmExisting] = useState(false);
  const [confirmLive, setConfirmLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const working = busyAction === 'woo_sync';

  async function handleSync() {
    setError(null);
    const result = await runAction('woo_sync', {
      listing_id: listing.id,
      confirm: true,
      confirm_existing_match: confirmExisting,
      confirm_live_update: confirmLive,
    });
    if (result.ok) onClose();
    else setError(result.error);
  }

  return (
    <Modal
      title="WooCommerce draft sync"
      subtitle="Product WooCommerce par draft ke tor par create/update hoga. Live publish alag button se hota hai."
      onClose={onClose}
      size="md"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={working}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSync()} disabled={working}>
            {working ? <span className="spinner" /> : <IconRefresh />}
            {working ? 'Sync ho raha hai...' : 'Woo draft sync karein'}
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
      <InfoNote tone="amber">
        Ye action official WooCommerce REST API use karta hai. Product ka naam, SKU, price, description aur <strong>sirf approved photos</strong> bheji jati hain. Live product publish nahi hoga.
      </InfoNote>
      <div className="rl-stack">
        <CheckLine
          checked={confirmExisting}
          onChange={setConfirmExisting}
          label="Agar SKU WooCommerce mein pehle se hai to usi product ko update karein"
          hint="Duplicate product banane se bachne ke liye. Server bina is confirmation ke ruk jayega."
        />
        <CheckLine
          checked={confirmLive}
          onChange={setConfirmLive}
          label="Agar product WooCommerce par live publish hai to usi live product ko update karein"
          hint="Live listing ki price / content change hogi. Bina tick ke server update reject karega."
        />
      </div>
    </Modal>
  );
}

function WooPublishDialog({ listing, onClose }: { listing: ChannelListing; onClose: () => void }) {
  const { runAction, busyAction } = useRavaluxe();
  const [error, setError] = useState<string | null>(null);
  const working = busyAction === 'woo_publish';

  async function handlePublish() {
    setError(null);
    const result = await runAction('woo_publish', { listing_id: listing.id, confirm: true });
    if (result.ok) onClose();
    else setError(result.error);
  }

  return (
    <Modal
      title="WooCommerce par LIVE publish karein?"
      subtitle="Ye action public duniya ke liye product live kar dega. Confirm karne ke baad hi chalega."
      onClose={onClose}
      size="sm"
      footer={
        <div className="rl-modal-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={working}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void handlePublish()} disabled={working}>
            {working ? <span className="spinner" /> : <IconCheckCircle />}
            Haan, live publish karein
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
      <InfoNote tone="rose">
        WooCommerce product ID <strong>#{listing.woo_product_id}</strong> ({listing.title || 'listing'}) abhi <strong>{listing.woo_status ?? 'draft'}</strong> hai. Live publish ke baad ye customer ko nazar aayega. Price, stock aur content final check kar lein.
      </InfoNote>
      <p className="rl-muted rl-small">Live publish ke baad bhi stock / orders Ravaluxe mein alag se manage honge; WooCommerce stock automatic sync nahi hota.</p>
    </Modal>
  );
}
