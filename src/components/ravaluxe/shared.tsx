'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import {
  IconAlert,
  IconCheck,
  IconClipboard,
  IconPlus,
  IconSparkles,
  IconTrash,
  IconX,
} from '@/components/Icons';
import {
  MEDIA_USAGE_LABELS,
  MEDIA_USAGES,
  type MediaUsage,
} from '@/lib/ravaluxe/constants';
import type { ApiResult, MediaItem, Order, Product, RavaluxeBootstrap } from '@/lib/ravaluxe/types';

export type TabKey =
  | 'dashboard'
  | 'orders'
  | 'products'
  | 'sourcing'
  | 'purchases'
  | 'content'
  | 'ads'
  | 'reports'
  | 'settings';

export type NotifyKind = 'success' | 'error' | 'info';

export type OrderFormOptions = {
  order?: Order | null;
  presetStatus?: Order['status'];
  presetCustomerId?: string;
  presetCustomerName?: string;
  presetCustomerPhone?: string;
  presetCustomerCity?: string;
  presetCustomerAddress?: string;
  presetSourceChannel?: Order['source_channel'];
};

export type ProductFormOptions = {
  product?: Product | null;
  preset?: Partial<Product>;
  presetRawText?: string;
};

export type RavaluxeContextValue = {
  data: RavaluxeBootstrap;
  tab: TabKey;
  setTab: (tab: TabKey) => void;
  busyAction: string | null;
  runAction: (
    action: string,
    payload?: Record<string, unknown>,
    successText?: string,
  ) => Promise<ApiResult>;
  runUpload: (form: FormData, successText?: string) => Promise<ApiResult>;
  refresh: (silent?: boolean) => Promise<void>;
  notify: (kind: NotifyKind, text: string) => void;
  openOrderForm: (options?: OrderFormOptions) => void;
  openProductForm: (options?: ProductFormOptions) => void;
};

export const RavaluxeContext = createContext<RavaluxeContextValue | null>(null);

export function useRavaluxe(): RavaluxeContextValue {
  const value = useContext(RavaluxeContext);
  if (!value) throw new Error('Ravaluxe context missing');
  return value;
}

export type Tone = 'emerald' | 'amber' | 'rose' | 'violet' | 'sky' | 'slate' | 'neutral';

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`rl-badge rl-badge-${tone}`}>{children}</span>;
}

export function Field({
  label,
  hint,
  required,
  children,
  className = '',
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`rl-field ${className}`.trim()}>
      <span className="rl-label">
        {label}
        {required ? <span className="rl-req"> *</span> : null}
      </span>
      {children}
      {hint ? <span className="rl-hint">{hint}</span> : null}
    </label>
  );
}

export function RlInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`rl-input ${className}`.trim()} />;
}

export function RlSelect({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={`rl-input rl-select ${className}`.trim()}>
      {children}
    </select>
  );
}

export function RlTextarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`rl-input rl-textarea ${className}`.trim()} />;
}

export function CheckLine({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="rl-check">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <strong>{label}</strong>
        {hint ? <small>{hint}</small> : null}
      </span>
    </label>
  );
}

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = 'md',
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="rl-modal-layer">
      <div className="rl-modal-backdrop" onClick={onClose} aria-hidden="true" />
      <section className={`rl-modal rl-modal-${size}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="rl-modal-head">
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button type="button" className="rl-icon-btn" onClick={onClose} aria-label="Band karein">
            <IconX />
          </button>
        </header>
        <div className="rl-modal-body">{children}</div>
        {footer ? <footer className="rl-modal-foot">{footer}</footer> : null}
      </section>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm karein',
  onClose,
  onConfirm,
  danger = false,
  busy = false,
  children,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  danger?: boolean;
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <Modal title={title} onClose={onClose} size="sm">
      <p className="rl-confirm-text">{message}</p>
      {children}
      <div className="rl-confirm-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={busy}>
          Nahi, wapas
        </button>
        <button
          type="button"
          className={`btn ${danger ? 'btn-danger' : 'btn-primary'} btn-sm`}
          disabled={busy}
          onClick={() => void onConfirm()}
        >
          {busy ? <span className="spinner" aria-hidden="true" /> : null}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function DeleteButton({
  onConfirm,
  title,
  message,
  compact = true,
  label = 'Delete',
  disabled = false,
}: {
  onConfirm: () => Promise<unknown> | unknown;
  title: string;
  message: string;
  compact?: boolean;
  label?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState(false);

  async function handleConfirm() {
    setWorking(true);
    try {
      await onConfirm();
      setOpen(false);
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      {compact ? (
        <button
          type="button"
          className="rl-icon-btn rl-icon-danger"
          onClick={() => setOpen(true)}
          aria-label={label}
          title={label}
          disabled={disabled}
        >
          <IconTrash />
        </button>
      ) : (
        <button type="button" className="btn btn-ghost btn-sm rl-danger-text" onClick={() => setOpen(true)} disabled={disabled}>
          <IconTrash />
          {label}
        </button>
      )}
      {open ? (
        <ConfirmDialog
          title={title}
          message={message}
          confirmLabel="Haan, delete karein"
          danger
          busy={working}
          onClose={() => setOpen(false)}
          onConfirm={handleConfirm}
        />
      ) : null}
    </>
  );
}

export function CopyButton({ text, label = 'Copy', className = '' }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const value = text || '';
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(area);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <button type="button" className={`btn btn-ghost btn-sm ${className}`.trim()} onClick={() => void handleCopy()} disabled={!text}>
      {copied ? <IconCheck /> : <IconClipboard />}
      <span>{copied ? 'Copy ho gaya' : label}</span>
    </button>
  );
}

export function EmptyState({
  title,
  text,
  icon,
  action,
}: {
  title: string;
  text: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rl-empty">
      <div className="rl-empty-icon" aria-hidden="true">
        {icon ?? <IconClipboard />}
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {action ? <div className="rl-empty-action">{action}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
}) {
  return (
    <div className={`rl-stat rl-stat-${tone}`}>
      <span className="rl-stat-label">{label}</span>
      <strong className="rl-stat-value">{value}</strong>
      {sub ? <span className="rl-stat-sub">{sub}</span> : null}
    </div>
  );
}

export function InfoNote({ children, tone = 'amber' }: { children: ReactNode; tone?: 'amber' | 'emerald' | 'rose' | 'slate' }) {
  return (
    <div className={`rl-note rl-note-${tone}`}>
      <IconAlert />
      <div>{children}</div>
    </div>
  );
}

export function MediaThumb({ item }: { item: MediaItem }) {
  const url = item.signed_url || item.external_url || '';
  const isVideo = (item.mime_type ?? '').startsWith('video/') || /\.(mp4|mov|webm)(\?|$)/i.test(url);
  if (!url) {
    return (
      <div className="rl-media-thumb rl-media-missing">
        <IconAlert />
        <span>File preview nahi</span>
      </div>
    );
  }
  if (isVideo) {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="rl-media-thumb rl-media-video">
        <span>Video dekhein</span>
      </a>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="rl-media-thumb" src={url} alt={item.file_name ?? 'Ravaluxe media'} loading="lazy" />;
}

export function MediaManager({
  productId,
  sourcingId,
  orderId,
  defaultUsage,
  title = 'Photos / videos',
}: {
  productId?: string;
  sourcingId?: string;
  orderId?: string;
  defaultUsage?: MediaUsage;
  title?: string;
}) {
  const { data, runAction, runUpload, busyAction } = useRavaluxe();
  const [uploadUsage, setUploadUsage] = useState<MediaUsage>(
    defaultUsage ?? (productId ? 'website_main' : sourcingId ? 'supplier_original' : 'order_screenshot'),
  );
  const [uploadVariant, setUploadVariant] = useState<'original' | 'edited'>('original');
  const [uploadApproved, setUploadApproved] = useState(false);
  const [uploadNotes, setUploadNotes] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkUsage, setLinkUsage] = useState<MediaUsage>(
    defaultUsage ?? (productId ? 'website_main' : sourcingId ? 'supplier_original' : 'order_screenshot'),
  );
  const [linkVariant, setLinkVariant] = useState<'original' | 'edited'>('original');
  const [linkApproved, setLinkApproved] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [aiMode, setAiMode] = useState<'generate' | 'edit'>('generate');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiUsage, setAiUsage] = useState<MediaUsage>(defaultUsage ?? 'website_main');
  const [aiSize, setAiSize] = useState('1024x1024');
  const [aiQuality, setAiQuality] = useState('auto');
  const [aiSourceId, setAiSourceId] = useState('');
  const [aiError, setAiError] = useState<string | null>(null);

  const items = data.media.filter((item) => {
    if (productId) return item.product_id === productId;
    if (sourcingId) return item.sourcing_id === sourcingId;
    if (orderId) return item.order_id === orderId;
    return false;
  });
  const uploadingNow = uploading || busyAction === 'upload_media';
  const aiBusy = busyAction === 'generate_image';
  const aiConfigured = data.integrations.imageAiConfigured;
  const aiSourceOptions = items.filter(
    (item) =>
      Boolean(item.storage_path) &&
      ['image/jpeg', 'image/png', 'image/webp'].includes((item.mime_type ?? '').toLowerCase()),
  );
  const selectedAiSourceValid = aiSourceOptions.some((item) => item.id === aiSourceId);

  async function handleGenerateImage() {
    if (!productId) return;
    setAiError(null);
    if (!aiConfigured) {
      setAiError('AI image generation connected nahi hai. Server par FAL_KEY (ya OPENAI_API_KEY) add karein ya photo manually upload karein.');
      return;
    }
    const prompt = aiPrompt.trim();
    if (!prompt) {
      setAiError('AI image ke liye prompt likhein.');
      return;
    }
    if (aiMode === 'edit' && !selectedAiSourceValid) {
      setAiError('Edit ke liye uploaded JPG, PNG ya WEBP photo chunein.');
      return;
    }
    const result = await runAction('generate_image', {
      product_id: productId,
      mode: aiMode,
      prompt,
      usage: aiUsage,
      size: aiSize,
      quality: aiQuality,
      ...(aiMode === 'edit' ? { source_media_id: aiSourceId } : {}),
    });
    if (result.ok) {
      setAiPrompt('');
    } else {
      setAiError(result.error);
    }
  }

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    if (productId) form.append('product_id', productId);
    if (sourcingId) form.append('sourcing_id', sourcingId);
    if (orderId) form.append('order_id', orderId);
    form.append('usage', uploadUsage);
    form.append('variant', uploadApproved ? 'approved' : uploadVariant);
    form.append('is_approved', uploadApproved ? 'true' : 'false');
    form.append('notes', uploadNotes.trim());
    setUploading(true);
    const result = await runUpload(form, 'File upload ho gayi.');
    setUploading(false);
    if (result.ok) {
      setUploadNotes('');
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function handleAddLink() {
    if (!linkUrl.trim()) return;
    const result = await runAction(
      'save_media_link',
      {
        product_id: productId ?? '',
        sourcing_id: sourcingId ?? '',
        order_id: orderId ?? '',
        usage: linkUsage,
        variant: linkApproved ? 'approved' : linkVariant,
        is_approved: linkApproved,
        external_url: linkUrl.trim(),
      },
      'Media link add ho gaya.',
    );
    if (result.ok) setLinkUrl('');
  }

  async function updateMedia(item: MediaItem, overrides: Partial<{ usage: MediaUsage; variant: string; is_approved: boolean }>) {
    const approved = overrides.is_approved ?? item.is_approved;
    const variant = overrides.variant ?? (item.variant === 'approved' ? 'edited' : item.variant);
    await runAction(
      'update_media',
      {
        id: item.id,
        usage: overrides.usage ?? item.usage,
        variant,
        is_approved: approved,
        notes: item.notes ?? '',
        external_url: item.external_url ?? '',
      },
      approved ? 'Media approve ho gayi.' : 'Media update ho gayi.',
    );
  }

  return (
    <div className="rl-media-manager">
      <div className="rl-subhead-row">
        <h4>{title}</h4>
        <span className="rl-muted">{items.length} files</span>
      </div>
      <InfoNote tone="slate">
        Supplier ki original photo alag rakhein. Public listing / WooCommerce mein sirf <strong>approved</strong> photo use hoti hai. Original aur edited dono upload kar sakte hain.{' '}
        {aiConfigured
          ? 'AI image generation configured hai; AI photo pehle Not approved mein save hogi.'
          : 'AI image generation connected nahi hai — edited photo khud upload karein.'}
      </InfoNote>

      {productId ? (
        <details className="rl-details rl-ai-image-box">
          <summary>AI image generation / edit (Fal.ai / OpenAI)</summary>
          <div className="rl-ai-image-body">
            {!aiConfigured ? (
              <InfoNote tone="slate">
                AI image generation connected nahi hai. Server par <code>FAL_KEY</code> (ya <code>OPENAI_API_KEY</code>) set karne ke baad ye tools active honge; tab tak original/edited photo manually upload karein.
              </InfoNote>
            ) : null}
            {aiError ? (
              <div className="rl-form-error">
                <IconAlert />
                <span>{aiError}</span>
              </div>
            ) : null}
            <div className="rl-grid rl-grid-3">
              <Field label="Mode">
                <RlSelect value={aiMode} onChange={(event) => setAiMode(event.target.value as 'generate' | 'edit')} disabled={aiBusy}>
                  <option value="generate">Nayi image generate karein</option>
                  <option value="edit">Uploaded photo edit karein</option>
                </RlSelect>
              </Field>
              <Field label="Size">
                <RlSelect value={aiSize} onChange={(event) => setAiSize(event.target.value)} disabled={aiBusy}>
                  <option value="1024x1024">1024 × 1024 (square)</option>
                  <option value="1024x1536">1024 × 1536 (portrait)</option>
                  <option value="1536x1024">1536 × 1024 (landscape)</option>
                  <option value="auto">Auto</option>
                </RlSelect>
              </Field>
              <Field label="Quality">
                <RlSelect value={aiQuality} onChange={(event) => setAiQuality(event.target.value)} disabled={aiBusy}>
                  <option value="auto">Auto</option>
                  <option value="low">Low (tez / sasta)</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </RlSelect>
              </Field>
              <Field label="Usage / jagah">
                <RlSelect value={aiUsage} onChange={(event) => setAiUsage(event.target.value as MediaUsage)} disabled={aiBusy}>
                  {MEDIA_USAGES.map((usage) => (
                    <option key={usage} value={usage}>
                      {MEDIA_USAGE_LABELS[usage]}
                    </option>
                  ))}
                </RlSelect>
              </Field>
              {aiMode === 'edit' ? (
                <Field
                  label="Source photo (uploaded)"
                  required
                  className="rl-span-2"
                  hint="Sirf is product ki uploaded JPG/PNG/WEBP photo (10 MB tak). External link photo pehle download karke upload karein."
                >
                  <RlSelect value={aiSourceId} onChange={(event) => setAiSourceId(event.target.value)} disabled={aiBusy}>
                    <option value="">{aiSourceOptions.length === 0 ? 'Koi uploaded eligible photo nahi' : 'Source photo chunein'}</option>
                    {aiSourceOptions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.file_name ?? item.storage_path} ({item.variant})
                      </option>
                    ))}
                  </RlSelect>
                </Field>
              ) : null}
              <Field
                label="Prompt"
                required
                className="rl-span-2"
                hint={`${aiPrompt.length}/4000 — sirf product ki confirmed details likhein; AI ko exact original dikhane ka dawa na karein.`}
              >
                <RlTextarea
                  rows={3}
                  value={aiPrompt}
                  onChange={(event) => setAiPrompt(event.target.value)}
                  maxLength={4000}
                  disabled={aiBusy}
                  placeholder="Misal: Luxury watch ko white background par studio lighting mein dikhayein, brand text aur dial details original rakhein..."
                />
              </Field>
            </div>
            <div className="rl-form-actions">
              <span className="rl-muted rl-small">
                AI image Not approved media mein save hogi. Public listing mein tab hi jayegi jab aap approve karenge. Fal.ai par High quality behtar model use karti hai aur har request credits consume karti hai. Image banane mein 10–30 seconds lag sakte hain.
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleGenerateImage()}
                disabled={
                  aiBusy ||
                  busyAction !== null ||
                  !aiConfigured ||
                  !aiPrompt.trim() ||
                  (aiMode === 'edit' && !selectedAiSourceValid)
                }
              >
                {aiBusy ? <span className="spinner" /> : <IconSparkles />}
                {aiBusy ? 'Image ban rahi hai...' : aiMode === 'edit' ? 'AI se edit karein' : 'AI image generate karein'}
              </button>
            </div>
          </div>
        </details>
      ) : null}

      <div className="rl-upload-box">
        <div className="rl-grid rl-grid-3">
          <Field label="File chunein (photo/video)">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
              className="rl-file"
              onChange={(event) => void handleUpload(event)}
              disabled={uploadingNow}
            />
          </Field>
          <Field label="Usage / jagah">
            <RlSelect value={uploadUsage} onChange={(event) => setUploadUsage(event.target.value as MediaUsage)} disabled={uploadingNow}>
              {MEDIA_USAGES.map((usage) => (
                <option key={usage} value={usage}>
                  {MEDIA_USAGE_LABELS[usage]}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Type + approve">
            <div className="rl-inline-controls">
              <RlSelect value={uploadVariant} onChange={(event) => setUploadVariant(event.target.value as 'original' | 'edited')} disabled={uploadingNow}>
                <option value="original">Original</option>
                <option value="edited">Edited</option>
              </RlSelect>
              <CheckLine checked={uploadApproved} onChange={setUploadApproved} label="Approved" />
            </div>
          </Field>
        </div>
        <div className="rl-inline-form">
          <RlInput
            placeholder="Notes (optional): misal edited photo, white background..."
            value={uploadNotes}
            onChange={(event) => setUploadNotes(event.target.value)}
            disabled={uploadingNow}
          />
          <span className="rl-upload-status">{uploadingNow ? 'Upload ho raha hai...' : 'JPG/PNG/WEBP ya MP4/MOV/WEBM, max 100 MB'}</span>
        </div>
      </div>

      <details className="rl-details">
        <summary>Photo/video ka link add karein (upload ke baghair)</summary>
        <div className="rl-grid rl-grid-3">
          <Field label="Media URL" className="rl-span-2">
            <RlInput
              placeholder="https://..."
              value={linkUrl}
              onChange={(event) => setLinkUrl(event.target.value)}
            />
          </Field>
          <Field label="Usage">
            <RlSelect value={linkUsage} onChange={(event) => setLinkUsage(event.target.value as MediaUsage)}>
              {MEDIA_USAGES.map((usage) => (
                <option key={usage} value={usage}>
                  {MEDIA_USAGE_LABELS[usage]}
                </option>
              ))}
            </RlSelect>
          </Field>
          <Field label="Type">
            <RlSelect value={linkVariant} onChange={(event) => setLinkVariant(event.target.value as 'original' | 'edited')}>
              <option value="original">Original</option>
              <option value="edited">Edited</option>
            </RlSelect>
          </Field>
          <div className="rl-field">
            <span className="rl-label">Approve?</span>
            <CheckLine checked={linkApproved} onChange={setLinkApproved} label="Haan, approved media" />
          </div>
          <div className="rl-field rl-field-end">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleAddLink()} disabled={!linkUrl.trim() || busyAction !== null}>
              <IconPlus />
              Link add karein
            </button>
          </div>
        </div>
      </details>

      {items.length === 0 ? (
        <p className="rl-muted rl-small">Abhi koi media attach nahi hai.</p>
      ) : (
        <div className="rl-media-grid">
          {items.map((item) => {
            const variantValue = item.variant === 'approved' ? 'edited' : item.variant;
            return (
              <div key={item.id} className="rl-media-card">
                <MediaThumb item={item} />
                <div className="rl-media-info">
                  <div className="rl-media-name">{item.file_name ?? item.external_url ?? 'Media link'}</div>
                  <div className="rl-chips">
                    <Badge tone={item.is_approved ? 'emerald' : 'slate'}>{item.is_approved ? 'Approved' : 'Not approved'}</Badge>
                    <Badge tone={item.variant === 'original' ? 'slate' : 'violet'}>{item.variant}</Badge>
                  </div>
                  <div className="rl-grid rl-grid-2 rl-gap-sm">
                    <RlSelect
                      value={item.usage}
                      aria-label="Media usage"
                      onChange={(event) => void updateMedia(item, { usage: event.target.value as MediaUsage })}
                      disabled={busyAction !== null}
                    >
                      {MEDIA_USAGES.map((usage) => (
                        <option key={usage} value={usage}>
                          {MEDIA_USAGE_LABELS[usage]}
                        </option>
                      ))}
                    </RlSelect>
                    <RlSelect
                      value={variantValue}
                      aria-label="Media variant"
                      onChange={(event) => void updateMedia(item, { variant: event.target.value })}
                      disabled={busyAction !== null || item.is_approved}
                    >
                      <option value="original">Original</option>
                      <option value="edited">Edited</option>
                    </RlSelect>
                  </div>
                  <div className="rl-media-actions">
                    <CheckLine
                      checked={item.is_approved}
                      onChange={(checked) => void updateMedia(item, { is_approved: checked })}
                      label="Approve"
                    />
                    <DeleteButton
                      title="Media delete karein?"
                      message="Ye photo/video permanently delete ho jayegi."
                      onConfirm={() => runAction('delete_media', { id: item.id }, 'Media delete ho gayi.')}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
