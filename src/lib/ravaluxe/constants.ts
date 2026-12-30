export const CHANNELS = [
  'woocommerce',
  'instagram',
  'facebook',
  'tiktok',
  'daraz',
  'olx',
  'whatsapp',
  'direct',
  'other',
] as const;
export type Channel = (typeof CHANNELS)[number];

export const LISTING_CHANNELS = [
  'woocommerce',
  'instagram',
  'facebook',
  'tiktok',
  'daraz',
  'olx',
  'publer',
] as const;
export type ListingChannel = (typeof LISTING_CHANNELS)[number];

export const CHANNEL_LABELS: Record<Channel, string> = {
  woocommerce: 'WooCommerce',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  daraz: 'Daraz',
  olx: 'OLX',
  whatsapp: 'WhatsApp',
  direct: 'Direct customer',
  other: 'Other',
};

export const PRODUCT_STATUSES = [
  'draft',
  'needs_review',
  'ready_to_list',
  'listed',
  'out_of_stock',
  'archived',
] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  draft: 'Draft',
  needs_review: 'Review chahiye',
  ready_to_list: 'List karne ke liye tayyar',
  listed: 'List ho gaya',
  out_of_stock: 'Stock khatam',
  archived: 'Archive',
};

export const SOURCE_METHODS = ['order_first', 'stock_first'] as const;
export type SourceMethod = (typeof SOURCE_METHODS)[number];
export const SOURCE_METHOD_LABELS: Record<SourceMethod, string> = {
  order_first: 'Order ke baad khareedna',
  stock_first: 'Pehle se stock khareedna',
};

export const AVAILABILITY_STATUSES = [
  'not_checked',
  'waiting_supplier',
  'available',
  'unavailable',
  'price_changed',
] as const;
export type AvailabilityStatus = (typeof AVAILABILITY_STATUSES)[number];
export const AVAILABILITY_LABELS: Record<AvailabilityStatus, string> = {
  not_checked: 'Check nahi kiya',
  waiting_supplier: 'Supplier ka jawab pending',
  available: 'Available hai',
  unavailable: 'Available nahi',
  price_changed: 'Price change ho gayi',
};

export const ORDER_STATUSES = [
  'new_inquiry',
  'waiting_customer_reply',
  'advance_requested',
  'advance_paid',
  'advance_declined',
  'no_reply_after_advance_request',
  'order_confirmed',
  'supplier_availability_to_confirm',
  'supplier_confirmed',
  'purchase_needed',
  'purchased',
  'preparing_parcel',
  'ready_for_courier',
  'postex_booking_pending',
  'booked',
  'awaiting_pickup',
  'picked_up',
  'in_transit',
  'delivered',
  'delivery_failed',
  'return_initiated',
  'returned',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new_inquiry: 'New inquiry',
  waiting_customer_reply: 'Customer reply ka intezar',
  advance_requested: 'Advance manga hai',
  advance_paid: 'Advance mil gaya',
  advance_declined: 'Advance nahi dena',
  no_reply_after_advance_request: 'Advance ke baad reply nahi',
  order_confirmed: 'Order confirm',
  supplier_availability_to_confirm: 'Supplier availability confirm karni hai',
  supplier_confirmed: 'Supplier ne confirm kiya',
  purchase_needed: 'Purchase karna hai',
  purchased: 'Khareed liya',
  preparing_parcel: 'Parcel tayyar ho raha hai',
  ready_for_courier: 'Courier ke liye tayyar',
  postex_booking_pending: 'PostEx booking pending',
  booked: 'Book ho gaya',
  awaiting_pickup: 'Pickup ka intezar',
  picked_up: 'Picked up',
  in_transit: 'Raste mein',
  delivered: 'Deliver ho gaya',
  delivery_failed: 'Delivery fail',
  return_initiated: 'Return shuru',
  returned: 'Return ho gaya',
  cancelled: 'Cancel',
};

export const SUPPLIER_STATUSES = ['not_needed', 'to_confirm', 'confirmed', 'unavailable'] as const;
export type SupplierStatus = (typeof SUPPLIER_STATUSES)[number];
export const SUPPLIER_STATUS_LABELS: Record<SupplierStatus, string> = {
  not_needed: 'Zaroorat nahi',
  to_confirm: 'Confirm karna hai',
  confirmed: 'Confirm hai',
  unavailable: 'Available nahi',
};

export const PURCHASE_STATUSES = ['not_needed', 'needed', 'purchased'] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];
export const PURCHASE_STATUS_LABELS: Record<PurchaseStatus, string> = {
  not_needed: 'Zaroorat nahi',
  needed: 'Khareedna hai',
  purchased: 'Khareed liya',
};

export const ADVANCE_STATUSES = [
  'not_requested',
  'requested',
  'paid',
  'declined',
  'no_reply',
  'not_required',
] as const;
export type AdvanceStatus = (typeof ADVANCE_STATUSES)[number];
export const ADVANCE_STATUS_LABELS: Record<AdvanceStatus, string> = {
  not_requested: 'Abhi nahi manga',
  requested: 'Manga hai',
  paid: 'Mil gaya',
  declined: 'Customer ne mana kiya',
  no_reply: 'Reply nahi aaya',
  not_required: 'Zaroorat nahi',
};

export const PICKUP_STATUSES = [
  'not_booked',
  'booking_pending',
  'booked',
  'awaiting_pickup',
  'picked_up',
  'in_transit',
  'delivered',
  'failed',
  'return_initiated',
  'returned',
] as const;
export type PickupStatus = (typeof PICKUP_STATUSES)[number];
export const PICKUP_STATUS_LABELS: Record<PickupStatus, string> = {
  not_booked: 'Book nahi hua',
  booking_pending: 'Booking pending',
  booked: 'Booked',
  awaiting_pickup: 'Pickup ka intezar',
  picked_up: 'Picked up',
  in_transit: 'Transit mein',
  delivered: 'Delivered',
  failed: 'Delivery fail',
  return_initiated: 'Return shuru',
  returned: 'Return ho gaya',
};

export const ITEM_PURCHASE_STATUSES = [
  'pending',
  'supplier_to_confirm',
  'supplier_confirmed',
  'purchase_needed',
  'purchased',
  'cancelled',
] as const;
export type ItemPurchaseStatus = (typeof ITEM_PURCHASE_STATUSES)[number];
export const ITEM_PURCHASE_STATUS_LABELS: Record<ItemPurchaseStatus, string> = {
  pending: 'Pending',
  supplier_to_confirm: 'Supplier confirm karna hai',
  supplier_confirmed: 'Supplier confirmed',
  purchase_needed: 'Purchase needed',
  purchased: 'Purchased',
  cancelled: 'Cancelled',
};

export const LISTING_STATUSES = [
  'content_ready',
  'needs_review',
  'approved',
  'published',
  'update_required',
  'out_of_stock',
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];
export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  content_ready: 'Content tayyar',
  needs_review: 'Review chahiye',
  approved: 'Approve',
  published: 'Publish ho gaya',
  update_required: 'Update chahiye',
  out_of_stock: 'Stock nahi',
};

export const DRAFT_CHANNELS = [
  'woocommerce',
  'instagram',
  'facebook',
  'tiktok',
  'daraz',
  'olx',
  'ads',
] as const;
export type DraftChannel = (typeof DRAFT_CHANNELS)[number];
export const DRAFT_CHANNEL_LABELS: Record<DraftChannel, string> = {
  woocommerce: 'WooCommerce',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  daraz: 'Daraz',
  olx: 'OLX',
  ads: 'Ad copy',
};

export const MEDIA_USAGES = [
  'supplier_original',
  'website_main',
  'social_square',
  'social_portrait',
  'social_reel',
  'marketplace',
  'order_screenshot',
  'other',
] as const;
export type MediaUsage = (typeof MEDIA_USAGES)[number];
export const MEDIA_USAGE_LABELS: Record<MediaUsage, string> = {
  supplier_original: 'Supplier original',
  website_main: 'Website main photo',
  social_square: 'Social / square',
  social_portrait: 'Story / portrait',
  social_reel: 'Reel / video',
  marketplace: 'Marketplace',
  order_screenshot: 'Order screenshot',
  other: 'Other',
};

export const MEDIA_VARIANTS = ['original', 'edited', 'approved'] as const;
export type MediaVariant = (typeof MEDIA_VARIANTS)[number];
export const MEDIA_VARIANT_LABELS: Record<MediaVariant, string> = {
  original: 'Original',
  edited: 'Edited',
  approved: 'Approved',
};

export const REMINDER_CATEGORIES = [
  'customer_reply',
  'supplier_check',
  'purchase',
  'packing',
  'postex_booking',
  'postex_pickup',
  'delivery_failed',
  'return',
  'listing',
  'other',
] as const;
export type ReminderCategory = (typeof REMINDER_CATEGORIES)[number];
export const REMINDER_CATEGORY_LABELS: Record<ReminderCategory, string> = {
  customer_reply: 'Customer ko reply',
  supplier_check: 'Supplier check',
  purchase: 'Purchase',
  packing: 'Packing',
  postex_booking: 'PostEx booking',
  postex_pickup: 'PostEx pickup',
  delivery_failed: 'Failed delivery',
  return: 'Return',
  listing: 'Listing publish / update',
  other: 'Other kaam',
};

export const CAMPAIGN_PLATFORMS = [
  'meta',
  'instagram',
  'facebook',
  'tiktok',
  'google',
  'other',
] as const;
export type CampaignPlatform = (typeof CAMPAIGN_PLATFORMS)[number];
export const CAMPAIGN_PLATFORM_LABELS: Record<CampaignPlatform, string> = {
  meta: 'Meta Ads',
  instagram: 'Instagram Ads',
  facebook: 'Facebook Ads',
  tiktok: 'TikTok Ads',
  google: 'Google Ads',
  other: 'Other',
};

export const OPEN_ORDER_STATUSES: OrderStatus[] = ORDER_STATUSES.filter(
  (status) => !['delivered', 'cancelled', 'returned'].includes(status),
);

export const RESERVED_ORDER_STATUSES: OrderStatus[] = [
  'order_confirmed',
  'supplier_availability_to_confirm',
  'supplier_confirmed',
  'purchase_needed',
  'purchased',
  'preparing_parcel',
  'ready_for_courier',
  'postex_booking_pending',
  'booked',
  'awaiting_pickup',
  'picked_up',
  'in_transit',
  'delivery_failed',
  'return_initiated',
];

export const DELIVERED_STATUS: OrderStatus = 'delivered';

export const INCOMPLETE_LISTING_STATUSES: ListingStatus[] = [
  'content_ready',
  'needs_review',
  'update_required',
];

export const ORDER_STATUS_TONES: Record<OrderStatus, string> = {
  new_inquiry: 'sky',
  waiting_customer_reply: 'amber',
  advance_requested: 'amber',
  advance_paid: 'emerald',
  advance_declined: 'slate',
  no_reply_after_advance_request: 'slate',
  order_confirmed: 'emerald',
  supplier_availability_to_confirm: 'amber',
  supplier_confirmed: 'emerald',
  purchase_needed: 'amber',
  purchased: 'emerald',
  preparing_parcel: 'violet',
  ready_for_courier: 'violet',
  postex_booking_pending: 'amber',
  booked: 'sky',
  awaiting_pickup: 'sky',
  picked_up: 'sky',
  in_transit: 'sky',
  delivered: 'emerald',
  delivery_failed: 'rose',
  return_initiated: 'rose',
  returned: 'rose',
  cancelled: 'slate',
};

export const AI_DRAFT_KEYS = [
  'title',
  'description',
  'seo_title',
  'meta_description',
  'slug',
  'keywords',
  'alt_text',
  'caption',
  'video_script',
  'ad_copy',
  'hashtags',
] as const;
