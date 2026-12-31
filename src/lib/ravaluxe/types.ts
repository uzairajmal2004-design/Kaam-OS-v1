import type {
  AdvanceStatus,
  AvailabilityStatus,
  CampaignPlatform,
  Channel,
  DraftChannel,
  ItemPurchaseStatus,
  ListingChannel,
  ListingStatus,
  MediaUsage,
  MediaVariant,
  OrderStatus,
  PickupStatus,
  ProductStatus,
  PurchaseStatus,
  ReminderCategory,
  SourceMethod,
  SupplierStatus,
} from './constants';

export type RavaluxeSettings = {
  id: number;
  markup_percent: number;
  default_courier: string | null;
  packing_box: number;
  packing_sticker: number;
  packing_bag: number;
  packing_bubble: number;
  packing_flyer: number;
  packing_print: number;
  packing_tape: number;
  updated_at: string;
};

export type Supplier = {
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  whatsapp_group: string | null;
  source: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type SourcingEntry = {
  id: string;
  supplier_id: string | null;
  supplier_name: string | null;
  raw_text: string | null;
  source_date: string | null;
  quoted_price: number | null;
  availability_status: AvailabilityStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Product = {
  id: string;
  sku: string;
  brand: string | null;
  model: string | null;
  title: string;
  supplier_id: string | null;
  supplier_name: string | null;
  sourcing_id: string | null;
  source_method: SourceMethod;
  status: ProductStatus;
  description: string | null;
  confirmed_details: string | null;
  unconfirmed_details: string | null;
  supplier_quoted_price: number | null;
  purchase_price: number | null;
  qty_purchased: number;
  qty_available: number;
  qty_reserved: number;
  qty_sold: number;
  qty_returned: number;
  qty_damaged: number;
  qty_unavailable: number;
  low_stock_threshold: number;
  public_notes: string | null;
  internal_notes: string | null;
  created_at: string;
  updated_at: string;
};

export type PurchaseTrip = {
  id: string;
  title: string | null;
  trip_date: string;
  supplier_id: string | null;
  supplier_name: string | null;
  total_petrol: number;
  extra_cost: number;
  extra_cost_note: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type PurchaseItem = {
  id: string;
  trip_id: string;
  product_id: string | null;
  product_name: string;
  sku: string | null;
  qty: number;
  actual_unit_price: number;
  quoted_unit_price: number | null;
  stock_added: boolean;
  notes: string | null;
  created_at: string;
};

export type Customer = {
  id: string;
  name: string;
  phone: string;
  phone_display: string | null;
  city: string | null;
  address: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Order = {
  id: string;
  order_no: string;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  customer_phone_display: string | null;
  customer_city: string | null;
  customer_address: string | null;
  source_channel: Channel;
  status: OrderStatus;
  supplier_status: SupplierStatus;
  purchase_status: PurchaseStatus;
  order_date: string;
  expected_delivery_date: string | null;
  notes: string | null;
  customer_notes: string | null;
  items_subtotal: number;
  discount: number;
  delivery_charged: number;
  total: number;
  advance_status: AdvanceStatus;
  advance_requested_amount: number;
  advance_amount: number;
  advance_requested_at: string | null;
  advance_received_at: string | null;
  cod_amount: number;
  courier_name: string | null;
  tracking_number: string | null;
  booking_date: string | null;
  pickup_status: PickupStatus;
  pickup_date: string | null;
  delivery_attempts: number;
  delivered_at: string | null;
  actual_courier_cost: number | null;
  platform_fee: number;
  payment_fee: number;
  return_reattempt_cost: number;
  other_cost: number;
  other_cost_note: string | null;
  packaging_snapshot: Record<string, number>;
  packaging_total: number;
  created_at: string;
  updated_at: string;
};

export type OrderItem = {
  id: string;
  order_id: string;
  product_id: string | null;
  sku: string | null;
  title: string;
  qty: number;
  unit_price: number;
  unit_cost: number;
  purchase_status: ItemPurchaseStatus;
  stock_state: 'none' | 'reserved' | 'sold' | 'returned';
  created_at: string;
};

export type OrderStatusHistory = {
  id: string;
  order_id: string;
  status: string;
  note: string | null;
  created_at: string;
};

export type ChannelListing = {
  id: string;
  product_id: string;
  channel: ListingChannel;
  status: ListingStatus;
  title: string | null;
  description: string | null;
  caption: string | null;
  price: number | null;
  media_notes: string | null;
  listing_url: string | null;
  notes: string | null;
  woo_product_id: number | null;
  woo_status: string | null;
  last_synced_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ContentDraft = {
  id: string;
  product_id: string;
  channel: DraftChannel;
  title: string | null;
  description: string | null;
  seo_title: string | null;
  meta_description: string | null;
  slug: string | null;
  keywords: string | null;
  alt_text: string | null;
  caption: string | null;
  video_script: string | null;
  ad_copy: string | null;
  hashtags: string | null;
  missing_info: string | null;
  source: 'ai' | 'manual';
  approved: boolean;
  version: number;
  created_at: string;
  updated_at: string;
};

export type MediaItem = {
  id: string;
  product_id: string | null;
  sourcing_id: string | null;
  order_id: string | null;
  usage: MediaUsage;
  variant: MediaVariant;
  is_approved: boolean;
  storage_path: string | null;
  external_url: string | null;
  file_name: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  notes: string | null;
  created_at: string;
  signed_url?: string | null;
};

export type Campaign = {
  id: string;
  name: string;
  platform: CampaignPlatform;
  product_id: string | null;
  creative_notes: string | null;
  start_date: string | null;
  end_date: string | null;
  budget: number;
  actual_spend: number;
  inquiries: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type AdAllocation = {
  id: string;
  campaign_id: string;
  order_id: string;
  amount: number;
  notes: string | null;
  created_at: string;
};

export type RavaluxeReminder = {
  id: string;
  title: string;
  category: ReminderCategory;
  due_at: string;
  notes: string | null;
  status: 'pending' | 'done' | 'cancelled';
  related_order_id: string | null;
  related_product_id: string | null;
  completed_at: string | null;
  created_at: string;
};

export type ActivityEntry = {
  id: string;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  summary: string;
  created_at: string;
};

export type RavaluxeBootstrap = {
  settings: RavaluxeSettings;
  suppliers: Supplier[];
  sourcing: SourcingEntry[];
  products: Product[];
  trips: PurchaseTrip[];
  purchaseItems: PurchaseItem[];
  customers: Customer[];
  orders: Order[];
  orderItems: OrderItem[];
  orderHistory: OrderStatusHistory[];
  listings: ChannelListing[];
  drafts: ContentDraft[];
  media: MediaItem[];
  campaigns: Campaign[];
  allocations: AdAllocation[];
  reminders: RavaluxeReminder[];
  activity: ActivityEntry[];
  integrations: {
    aiConfigured: boolean;
    woocommerceConfigured: boolean;
    imageAiConfigured: boolean;
    postexConfigured: boolean;
  };
  generatedAt: string;
};

export type ApiFailure = {
  ok: false;
  error: string;
  needsSetup?: boolean;
  data?: Record<string, unknown>;
};

export type ApiSuccess<T = Record<string, unknown>> = {
  ok: true;
  message: string;
  data?: T;
};

export type ApiResult<T = Record<string, unknown>> = ApiSuccess<T> | ApiFailure;
