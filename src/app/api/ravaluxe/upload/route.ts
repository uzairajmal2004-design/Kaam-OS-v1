import { randomUUID } from 'node:crypto';
import { isRequestAuthorized } from '@/lib/auth';
import { getSupabaseAdmin } from '@/lib/supabase';
import { MEDIA_USAGES, MEDIA_VARIANTS } from '@/lib/ravaluxe/constants';
import {
  RAVALUXE_BUCKET,
  RAVALUXE_MEDIA_ERROR,
  logActivity,
  ravaluxeFriendlyError,
} from '@/lib/ravaluxe/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 100 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/quicktime',
  'video/webm',
]);
const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function cleanUuid(value: FormDataEntryValue | null): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed) ? trimmed : null;
}

export async function POST(request: Request): Promise<Response> {
  if (!isRequestAuthorized(request)) return json({ ok: false, error: 'Session khatam ho gaya. Dobara login karein.' }, 401);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ ok: false, error: 'Upload request sahi nahi hai.' }, 400);
  }

  const file = form.get('file');
  if (!(file instanceof File) || file.size <= 0) {
    return json({ ok: false, error: 'Photo ya video file chunein.' }, 400);
  }
  if (file.size > MAX_BYTES) {
    return json({ ok: false, error: 'File 100 MB se bari nahi ho sakti.' }, 400);
  }
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_TYPES.has(mime)) {
    return json({ ok: false, error: 'Sirf JPG, PNG, WEBP, GIF, MP4, MOV ya WEBM file upload karein.' }, 400);
  }

  const productId = cleanUuid(form.get('product_id'));
  const sourcingId = cleanUuid(form.get('sourcing_id'));
  const orderId = cleanUuid(form.get('order_id'));
  if (!productId && !sourcingId && !orderId) {
    return json({ ok: false, error: 'Media kisi product, sourcing entry ya order se attach karein.' }, 400);
  }

  const rawUsage = typeof form.get('usage') === 'string' ? String(form.get('usage')) : '';
  const usage = (MEDIA_USAGES as readonly string[]).includes(rawUsage)
    ? rawUsage
    : productId
      ? 'website_main'
      : sourcingId
        ? 'supplier_original'
        : 'order_screenshot';
  const rawVariant = typeof form.get('variant') === 'string' ? String(form.get('variant')) : 'original';
  const variant = (MEDIA_VARIANTS as readonly string[]).includes(rawVariant) ? rawVariant : 'original';
  const isApproved = form.get('is_approved') === 'true';
  const notes = typeof form.get('notes') === 'string' ? String(form.get('notes')).trim().slice(0, 1000) : null;

  const admin = getSupabaseAdmin();
  try {
    if (productId) {
      const { data, error } = await admin.from('ravaluxe_products').select('id').eq('id', productId).maybeSingle();
      if (error) throw error;
      if (!data) return json({ ok: false, error: 'Product nahi mila.' }, 404);
    }
    if (sourcingId) {
      const { data, error } = await admin.from('ravaluxe_sourcing_entries').select('id').eq('id', sourcingId).maybeSingle();
      if (error) throw error;
      if (!data) return json({ ok: false, error: 'Sourcing entry nahi mili.' }, 404);
    }
    if (orderId) {
      const { data, error } = await admin.from('ravaluxe_orders').select('id').eq('id', orderId).maybeSingle();
      if (error) throw error;
      if (!data) return json({ ok: false, error: 'Order nahi mila.' }, 404);
    }

    const ext = EXT_BY_TYPE[mime] ?? 'bin';
    const ownerType = productId ? 'products' : sourcingId ? 'sourcing' : 'orders';
    const ownerId = (productId ?? sourcingId ?? orderId) as string;
    const storagePath = `${ownerType}/${ownerId}/${randomUUID()}.${ext}`;
    const bytes = await file.arrayBuffer();
    const { error: uploadError } = await admin.storage.from(RAVALUXE_BUCKET).upload(storagePath, bytes, {
      contentType: mime,
      upsert: false,
      cacheControl: '3600',
    });
    if (uploadError) {
      console.error('Ravaluxe media upload failed:', uploadError.message);
      return json({ ok: false, error: RAVALUXE_MEDIA_ERROR, needsSetup: true }, 503);
    }

    const { data: created, error: insertError } = await admin
      .from('ravaluxe_media')
      .insert({
        product_id: productId,
        sourcing_id: sourcingId,
        order_id: orderId,
        usage,
        variant: isApproved ? 'approved' : variant,
        is_approved: isApproved,
        storage_path: storagePath,
        external_url: null,
        file_name: file.name.slice(0, 200),
        mime_type: mime,
        size_bytes: file.size,
        notes: notes || null,
      })
      .select('id')
      .single();
    if (insertError) {
      await admin.storage.from(RAVALUXE_BUCKET).remove([storagePath]).catch(() => undefined);
      console.error('Ravaluxe media record failed:', insertError.message);
      return json({ ok: false, error: ravaluxeFriendlyError(insertError), needsSetup: insertError.code === '42P01' || insertError.code === 'PGRST205' }, 500);
    }

    const mediaId = (created as { id: string }).id;
    await logActivity('media_upload', 'media', mediaId, `File upload hui: ${file.name.slice(0, 100)} (${usage}).`);
    return json({ ok: true, message: 'File upload ho gayi.', data: { id: mediaId } });
  } catch (error) {
    console.error('Ravaluxe upload failed:', error instanceof Error ? error.message : 'unknown error');
    const friendly = ravaluxeFriendlyError(error);
    const setup = friendly.includes('Supabase tables abhi nahi bani');
    return json({ ok: false, error: friendly, ...(setup ? { needsSetup: true } : {}) }, setup ? 503 : 400);
  }
}
