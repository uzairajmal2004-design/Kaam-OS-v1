import {
  ADVANCE_STATUSES,
  CHANNEL_LABELS,
  ORDER_STATUSES,
  RESERVED_ORDER_STATUSES,
  type AdvanceStatus,
  type Channel,
  type OrderStatus,
} from './constants';
import type {
  AdAllocation,
  Campaign,
  ContentDraft,
  Order,
  OrderItem,
  Product,
  PurchaseItem,
  PurchaseTrip,
  RavaluxeReminder,
  RavaluxeSettings,
  RavaluxeBootstrap,
} from './types';

export const PKT_TIME_ZONE = 'Asia/Karachi';
export const PKT_OFFSET = '+05:00';

export function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function todayPkt(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: PKT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function monthStartPkt(date = new Date()): string {
  return `${todayPkt(date).slice(0, 8)}01`;
}

export function formatPktDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value.length <= 10 ? `${value}T00:00:00+05:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: PKT_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatPktDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: PKT_TIME_ZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function pktDateTimeInputToIso(value: string): string {
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00+05:00`;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}+05:00`;
  return trimmed;
}

export function isoToPktDateTimeInput(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PKT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) map[part.type] = part.value;
  return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
}

export function formatRs(value: number | null | undefined, showDecimals = false): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const rounded = showDecimals ? roundMoney(value) : Math.round(value);
  const abs = Math.abs(rounded);
  const formatted = new Intl.NumberFormat('en-PK', {
    maximumFractionDigits: showDecimals ? 2 : 0,
    minimumFractionDigits: 0,
  }).format(abs);
  return `${rounded < 0 ? '-' : ''}Rs ${formatted}`;
}

export function normalizePhone(value: string): string {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(4);
  if (digits.startsWith('92') && digits.length === 12) digits = `0${digits.slice(2)}`;
  if (digits.startsWith('3') && digits.length === 10) digits = `0${digits}`;
  return digits.slice(0, 30);
}

export function dateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : trimmed.slice(0, 10) || null;
}

export function isDateInRange(value: string | null | undefined, from: string, to: string): boolean {
  const date = dateOnly(value);
  if (!date) return false;
  return date >= from && date <= to;
}

export function suggestedPrice(wholesale: number, markupPercent: number): number {
  const safeWholesale = Math.max(0, toNumber(wholesale));
  const safeMarkup = Math.max(0, toNumber(markupPercent));
  return roundMoney(safeWholesale * (1 + safeMarkup / 100));
}

export type PackingSnapshot = {
  box: number;
  sticker: number;
  bag: number;
  bubble: number;
  flyer: number;
  print: number;
  tape: number;
  total: number;
};

export function packingSnapshot(settings: Pick<
  RavaluxeSettings,
  'packing_box' | 'packing_sticker' | 'packing_bag' | 'packing_bubble' | 'packing_flyer' | 'packing_print' | 'packing_tape'
>): PackingSnapshot {
  const box = roundMoney(toNumber(settings.packing_box));
  const sticker = roundMoney(toNumber(settings.packing_sticker));
  const bag = roundMoney(toNumber(settings.packing_bag));
  const bubble = roundMoney(toNumber(settings.packing_bubble));
  const flyer = roundMoney(toNumber(settings.packing_flyer));
  const print = roundMoney(toNumber(settings.packing_print));
  const tape = roundMoney(toNumber(settings.packing_tape));
  return {
    box,
    sticker,
    bag,
    bubble,
    flyer,
    print,
    tape,
    total: roundMoney(box + sticker + bag + bubble + flyer + print + tape),
  };
}

export type TripItemAllocation = {
  item: PurchaseItem;
  petrol_share: number;
  extra_share: number;
  landed_unit_cost: number;
  line_landed_total: number;
};

export type TripSummary = {
  total_watches: number;
  petrol_per_watch: number;
  extra_per_watch: number;
  goods_total: number;
  landed_total: number;
  items: TripItemAllocation[];
};

export function summarizeTrip(trip: PurchaseTrip, items: PurchaseItem[]): TripSummary {
  const tripItems = items.filter((item) => item.trip_id === trip.id);
  const totalWatches = tripItems.reduce((sum, item) => sum + Math.max(0, toNumber(item.qty)), 0);
  const petrolPerWatch = totalWatches > 0 ? toNumber(trip.total_petrol) / totalWatches : 0;
  const extraPerWatch = totalWatches > 0 ? toNumber(trip.extra_cost) / totalWatches : 0;
  let goodsTotal = 0;
  let landedTotal = 0;

  const allocations = tripItems.map((item) => {
    const qty = Math.max(0, toNumber(item.qty));
    const petrolShare = roundMoney(petrolPerWatch * qty);
    const extraShare = roundMoney(extraPerWatch * qty);
    const landedUnit = roundMoney(toNumber(item.actual_unit_price) + petrolPerWatch + extraPerWatch);
    const lineLanded = roundMoney(landedUnit * qty);
    goodsTotal += toNumber(item.actual_unit_price) * qty;
    landedTotal += lineLanded;
    return {
      item,
      petrol_share: petrolShare,
      extra_share: extraShare,
      landed_unit_cost: landedUnit,
      line_landed_total: lineLanded,
    };
  });

  return {
    total_watches: totalWatches,
    petrol_per_watch: roundMoney(petrolPerWatch),
    extra_per_watch: roundMoney(extraPerWatch),
    goods_total: roundMoney(goodsTotal),
    landed_total: roundMoney(landedTotal),
    items: allocations,
  };
}

export type ProductCostInfo = {
  purchase_price: number;
  petrol_share: number;
  extra_share: number;
  landed_cost: number;
  trip_id: string | null;
  trip_date: string | null;
  supplier_quoted_price: number | null;
  from_purchase_record: boolean;
};

export function getProductCostInfo(
  product: Product,
  trips: PurchaseTrip[],
  purchaseItems: PurchaseItem[],
): ProductCostInfo {
  const tripMap = new Map(trips.map((trip) => [trip.id, trip]));
  const linked = purchaseItems
    .filter((item) => item.product_id === product.id)
    .map((item) => ({ item, trip: tripMap.get(item.trip_id) }))
    .filter((entry): entry is { item: PurchaseItem; trip: PurchaseTrip } => Boolean(entry.trip))
    .sort((a, b) => {
      const dateCompare = (b.trip.trip_date ?? '').localeCompare(a.trip.trip_date ?? '');
      if (dateCompare !== 0) return dateCompare;
      return (b.trip.created_at ?? '').localeCompare(a.trip.created_at ?? '');
    });

  if (linked.length > 0) {
    const latest = linked[0];
    const summary = summarizeTrip(latest.trip, purchaseItems);
    const allocation = summary.items.find((row) => row.item.id === latest.item.id);
    const purchasePrice = toNumber(latest.item.actual_unit_price);
    return {
      purchase_price: roundMoney(purchasePrice),
      petrol_share: roundMoney(summary.petrol_per_watch),
      extra_share: roundMoney(summary.extra_per_watch),
      landed_cost: allocation
        ? allocation.landed_unit_cost
        : roundMoney(purchasePrice + summary.petrol_per_watch + summary.extra_per_watch),
      trip_id: latest.trip.id,
      trip_date: latest.trip.trip_date,
      supplier_quoted_price: product.supplier_quoted_price,
      from_purchase_record: true,
    };
  }

  const purchasePrice = roundMoney(toNumber(product.purchase_price));
  return {
    purchase_price: purchasePrice,
    petrol_share: 0,
    extra_share: 0,
    landed_cost: purchasePrice,
    trip_id: null,
    trip_date: null,
    supplier_quoted_price: product.supplier_quoted_price,
    from_purchase_record: false,
  };
}

export function calculateOrderTotals(
  items: Array<{ qty: number; unit_price: number }>,
  discount: number,
  deliveryCharged: number,
  advanceAmount: number,
): { itemsSubtotal: number; total: number; codAmount: number } {
  const itemsSubtotal = roundMoney(
    items.reduce((sum, item) => sum + Math.max(0, toNumber(item.qty)) * Math.max(0, toNumber(item.unit_price)), 0),
  );
  const safeDiscount = Math.max(0, toNumber(discount));
  const safeDelivery = Math.max(0, toNumber(deliveryCharged));
  const total = roundMoney(Math.max(0, itemsSubtotal - safeDiscount + safeDelivery));
  const safeAdvance = Math.min(total, Math.max(0, toNumber(advanceAmount)));
  return { itemsSubtotal, total, codAmount: roundMoney(Math.max(0, total - safeAdvance)) };
}

export type OrderProfitBreakdown = {
  revenue: number;
  itemsSubtotal: number;
  discount: number;
  deliveryCharged: number;
  itemCost: number;
  packagingCost: number;
  adCost: number;
  courierCost: number;
  courierMissing: boolean;
  platformFee: number;
  paymentFee: number;
  returnReattemptCost: number;
  otherCost: number;
  totalCost: number;
  profit: number;
  marginPercent: number;
  missing: string[];
  status: 'estimated' | 'final' | 'incomplete';
  isComplete: boolean;
  ads: number;
  advanceReceived: number;
  cod: number;
};

export function getOrderProfit(
  order: Order,
  items: OrderItem[],
  allocations: AdAllocation[],
): OrderProfitBreakdown {
  const orderItems = items.filter((item) => item.order_id === order.id);
  const itemCost = roundMoney(
    orderItems.reduce((sum, item) => sum + toNumber(item.qty) * toNumber(item.unit_cost), 0),
  );
  const missing: string[] = [];
  if (orderItems.length === 0) missing.push('Order mein koi watch item nahi hai.');
  if (orderItems.some((item) => toNumber(item.unit_cost) <= 0)) {
    missing.push('Watch ki actual purchase cost missing hai.');
  }
  const courierMissing = order.actual_courier_cost === null || order.actual_courier_cost === undefined;
  if (order.status === 'delivered' && courierMissing) {
    missing.push('Actual courier cost missing hai.');
  }

  const adCost = roundMoney(
    allocations
      .filter((allocation) => allocation.order_id === order.id)
      .reduce((sum, allocation) => sum + toNumber(allocation.amount), 0),
  );
  const packagingCost = roundMoney(toNumber(order.packaging_total));
  const courierCost = courierMissing ? 0 : roundMoney(toNumber(order.actual_courier_cost));
  const platformFee = roundMoney(toNumber(order.platform_fee));
  const paymentFee = roundMoney(toNumber(order.payment_fee));
  const returnReattemptCost = roundMoney(toNumber(order.return_reattempt_cost));
  const otherCost = roundMoney(toNumber(order.other_cost));
  const revenue = roundMoney(toNumber(order.total));
  const totalCost = roundMoney(
    itemCost + packagingCost + adCost + courierCost + platformFee + paymentFee + returnReattemptCost + otherCost,
  );
  const profit = roundMoney(revenue - totalCost);
  const status: OrderProfitBreakdown['status'] =
    order.status === 'delivered' ? (missing.length > 0 ? 'incomplete' : 'final') : 'estimated';

  return {
    revenue,
    itemsSubtotal: roundMoney(toNumber(order.items_subtotal)),
    discount: roundMoney(toNumber(order.discount)),
    deliveryCharged: roundMoney(toNumber(order.delivery_charged)),
    itemCost,
    packagingCost,
    adCost,
    courierCost,
    courierMissing,
    platformFee,
    paymentFee,
    returnReattemptCost,
    otherCost,
    totalCost,
    profit,
    marginPercent: revenue > 0 ? roundMoney((profit / revenue) * 100) : 0,
    missing,
    status,
    isComplete: missing.length === 0,
    ads: adCost,
    advanceReceived: roundMoney(toNumber(order.advance_amount)),
    cod: roundMoney(toNumber(order.cod_amount)),
  };
}

export type ChannelReportRow = {
  channel: Channel;
  label: string;
  orders: number;
  revenue: number;
  profit: number;
  incomplete: number;
};

export type ProductReportRow = {
  key: string;
  product_id: string | null;
  sku: string;
  title: string;
  qty: number;
  revenue: number;
  item_cost: number;
  gross_profit: number;
  incomplete: boolean;
};

export type CampaignReportRow = {
  campaign: Campaign;
  linked_orders: number;
  linked_revenue: number;
  gross_profit_before_ads: number;
  profit_after_spend: number;
  allocated_spend: number;
  roas: number | null;
  incomplete: boolean;
};

export type SalesReport = {
  from: string;
  to: string;
  rangeOrders: Order[];
  deliveredOrders: Order[];
  pipelineOrders: Order[];
  deliveredCount: number;
  pipelineCount: number;
  cancelledCount: number;
  returnedCount: number;
  failedCount: number;
  totalSales: number;
  finalProfit: number;
  completeDeliveredCount: number;
  incompleteDeliveredCount: number;
  incompleteDeliveredValue: number;
  pipelineRevenue: number;
  estimatedPipelineProfit: number;
  pipelineIncompleteCount: number;
  totalAdvance: number;
  totalCod: number;
  totalDiscount: number;
  totalDeliveryCharged: number;
  totalItemCost: number;
  totalPackagingCost: number;
  totalCourierCost: number;
  totalAdCost: number;
  totalPlatformFee: number;
  totalPaymentFee: number;
  totalReturnReattemptCost: number;
  totalOtherCost: number;
  statusCounts: Record<OrderStatus, number>;
  channelRows: ChannelReportRow[];
  productRows: ProductReportRow[];
  advanceSummary: Array<{ status: AdvanceStatus; count: number; amount: number }>;
  deliveryAttempts: number;
  returnCount: number;
  returnCosts: number;
  campaigns: CampaignReportRow[];
  adSpend: number;
  stock: {
    purchased: number;
    available: number;
    reserved: number;
    sold: number;
    returned: number;
    damaged: number;
    unavailable: number;
    lowStock: number;
    outOfStock: number;
  };
  purchases: {
    trips: number;
    petrol: number;
    extra: number;
    watches: number;
    goods: number;
    landed: number;
  };
};

function emptyStatusCounts(): Record<OrderStatus, number> {
  const counts = {} as Record<OrderStatus, number>;
  for (const status of ORDER_STATUSES) counts[status] = 0;
  return counts;
}

export function buildSalesReport(
  data: Pick<
    RavaluxeBootstrap,
    'orders' | 'orderItems' | 'allocations' | 'products' | 'trips' | 'purchaseItems' | 'campaigns'
  >,
  from: string,
  to: string,
): SalesReport {
  const rangeOrders = data.orders.filter((order) => isDateInRange(order.order_date, from, to));
  const deliveredOrders = rangeOrders.filter((order) => order.status === 'delivered');
  const pipelineStatusSet = new Set<OrderStatus>(RESERVED_ORDER_STATUSES);
  const pipelineOrders = rangeOrders.filter((order) => pipelineStatusSet.has(order.status));
  const statusCounts = emptyStatusCounts();
  for (const order of rangeOrders) statusCounts[order.status] += 1;

  const channelMap = new Map<Channel, ChannelReportRow>();
  const productMap = new Map<string, ProductReportRow>();
  let totalSales = 0;
  let finalProfit = 0;
  let completeDeliveredCount = 0;
  let incompleteDeliveredCount = 0;
  let incompleteDeliveredValue = 0;
  let totalAdvance = 0;
  let totalCod = 0;
  let totalDiscount = 0;
  let totalDeliveryCharged = 0;
  let totalItemCost = 0;
  let totalPackagingCost = 0;
  let totalCourierCost = 0;
  let totalAdCost = 0;
  let totalPlatformFee = 0;
  let totalPaymentFee = 0;
  let totalReturnReattemptCost = 0;
  let totalOtherCost = 0;
  let deliveryAttempts = 0;
  let returnCosts = 0;

  for (const order of rangeOrders) {
    totalAdvance += toNumber(order.advance_amount);
    if (order.status !== 'cancelled') totalCod += toNumber(order.cod_amount);
    deliveryAttempts += Math.max(0, toNumber(order.delivery_attempts));
    if (order.status === 'returned' || order.status === 'return_initiated' || toNumber(order.return_reattempt_cost) > 0) {
      returnCosts += toNumber(order.return_reattempt_cost);
    }
  }

  for (const order of deliveredOrders) {
    const profit = getOrderProfit(order, data.orderItems, data.allocations);
    totalSales += profit.revenue;
    totalAdvance += 0;
    totalDiscount += profit.discount;
    totalDeliveryCharged += profit.deliveryCharged;
    totalItemCost += profit.itemCost;
    totalPackagingCost += profit.packagingCost;
    totalCourierCost += profit.courierCost;
    totalAdCost += profit.adCost;
    totalPlatformFee += profit.platformFee;
    totalPaymentFee += profit.paymentFee;
    totalReturnReattemptCost += profit.returnReattemptCost;
    totalOtherCost += profit.otherCost;

    if (profit.status === 'final') {
      finalProfit += profit.profit;
      completeDeliveredCount += 1;
    } else {
      incompleteDeliveredCount += 1;
      incompleteDeliveredValue += profit.revenue;
    }

    const channelRow = channelMap.get(order.source_channel) ?? {
      channel: order.source_channel,
      label: CHANNEL_LABELS[order.source_channel] ?? order.source_channel,
      orders: 0,
      revenue: 0,
      profit: 0,
      incomplete: 0,
    };
    channelRow.orders += 1;
    channelRow.revenue += profit.revenue;
    if (profit.status === 'final') channelRow.profit += profit.profit;
    if (profit.status === 'incomplete') channelRow.incomplete += 1;
    channelMap.set(order.source_channel, channelRow);

    for (const item of data.orderItems.filter((row) => row.order_id === order.id)) {
      const key = item.product_id ?? `snapshot:${item.sku ?? item.title}`;
      const row = productMap.get(key) ?? {
        key,
        product_id: item.product_id,
        sku: item.sku ?? '—',
        title: item.title,
        qty: 0,
        revenue: 0,
        item_cost: 0,
        gross_profit: 0,
        incomplete: false,
      };
      const lineRevenue = toNumber(item.unit_price) * toNumber(item.qty);
      const lineCost = toNumber(item.unit_cost) * toNumber(item.qty);
      row.qty += toNumber(item.qty);
      row.revenue += lineRevenue;
      row.item_cost += lineCost;
      row.gross_profit += lineRevenue - lineCost;
      if (toNumber(item.unit_cost) <= 0) row.incomplete = true;
      productMap.set(key, row);
    }
  }

  let pipelineRevenue = 0;
  let estimatedPipelineProfit = 0;
  let pipelineIncompleteCount = 0;
  for (const order of pipelineOrders) {
    const profit = getOrderProfit(order, data.orderItems, data.allocations);
    pipelineRevenue += profit.revenue;
    estimatedPipelineProfit += profit.profit;
    if (!profit.isComplete) pipelineIncompleteCount += 1;
  }

  const advanceSummary = ADVANCE_STATUSES.map((status) => {
    const matching = rangeOrders.filter((order) => order.advance_status === status);
    return {
      status,
      count: matching.length,
      amount: roundMoney(matching.reduce((sum, order) => sum + toNumber(order.advance_amount), 0)),
    };
  });

  const campaignInRange = data.campaigns.filter((campaign) => {
    const start = dateOnly(campaign.start_date) ?? dateOnly(campaign.created_at) ?? from;
    const end = dateOnly(campaign.end_date) ?? dateOnly(campaign.created_at) ?? to;
    return start <= to && end >= from;
  });

  const campaignRows: CampaignReportRow[] = campaignInRange.map((campaign) => {
    const allocations = data.allocations.filter((row) => row.campaign_id === campaign.id);
    const linkedOrderIds = Array.from(new Set(allocations.map((row) => row.order_id)));
    const linkedDelivered = deliveredOrders.filter((order) => linkedOrderIds.includes(order.id));
    let linkedRevenue = 0;
    let grossProfitBeforeAds = 0;
    let incomplete = false;

    for (const order of linkedDelivered) {
      const profit = getOrderProfit(order, data.orderItems, data.allocations);
      linkedRevenue += profit.revenue;
      grossProfitBeforeAds += roundMoney(profit.profit + profit.adCost);
      if (!profit.isComplete) incomplete = true;
    }

    const allocatedSpend = roundMoney(
      allocations.filter((row) => linkedDelivered.some((order) => order.id === row.order_id)).reduce((sum, row) => sum + toNumber(row.amount), 0),
    );
    const actualSpend = roundMoney(toNumber(campaign.actual_spend));

    return {
      campaign,
      linked_orders: linkedDelivered.length,
      linked_revenue: roundMoney(linkedRevenue),
      gross_profit_before_ads: roundMoney(grossProfitBeforeAds),
      profit_after_spend: roundMoney(grossProfitBeforeAds - actualSpend),
      allocated_spend: allocatedSpend,
      roas: actualSpend > 0 ? roundMoney(linkedRevenue / actualSpend) : null,
      incomplete: incomplete || (linkedOrderIds.length > 0 && completeDeliveredCount === 0 && linkedDelivered.length > 0),
    };
  });

  const stock = data.products.reduce(
    (acc, product) => {
      acc.purchased += toNumber(product.qty_purchased);
      acc.available += toNumber(product.qty_available);
      acc.reserved += toNumber(product.qty_reserved);
      acc.sold += toNumber(product.qty_sold);
      acc.returned += toNumber(product.qty_returned);
      acc.damaged += toNumber(product.qty_damaged);
      acc.unavailable += toNumber(product.qty_unavailable);
      if (product.status !== 'archived' && product.source_method === 'stock_first') {
        if (toNumber(product.qty_available) <= toNumber(product.low_stock_threshold)) acc.lowStock += 1;
        if (toNumber(product.qty_available) === 0) acc.outOfStock += 1;
      }
      return acc;
    },
    { purchased: 0, available: 0, reserved: 0, sold: 0, returned: 0, damaged: 0, unavailable: 0, lowStock: 0, outOfStock: 0 },
  );

  const rangeTrips = data.trips.filter((trip) => isDateInRange(trip.trip_date, from, to));
  const purchases = rangeTrips.reduce(
    (acc, trip) => {
      acc.trips += 1;
      acc.petrol += toNumber(trip.total_petrol);
      acc.extra += toNumber(trip.extra_cost);
      const summary = summarizeTrip(trip, data.purchaseItems);
      acc.watches += summary.total_watches;
      acc.goods += summary.goods_total;
      acc.landed += summary.landed_total;
      return acc;
    },
    { trips: 0, petrol: 0, extra: 0, watches: 0, goods: 0, landed: 0 },
  );

  return {
    from,
    to,
    rangeOrders,
    deliveredOrders,
    pipelineOrders,
    deliveredCount: deliveredOrders.length,
    pipelineCount: pipelineOrders.length,
    cancelledCount: statusCounts.cancelled,
    returnedCount: statusCounts.returned,
    failedCount: statusCounts.delivery_failed,
    totalSales: roundMoney(totalSales),
    finalProfit: roundMoney(finalProfit),
    completeDeliveredCount,
    incompleteDeliveredCount,
    incompleteDeliveredValue: roundMoney(incompleteDeliveredValue),
    pipelineRevenue: roundMoney(pipelineRevenue),
    estimatedPipelineProfit: roundMoney(estimatedPipelineProfit),
    pipelineIncompleteCount,
    totalAdvance: roundMoney(totalAdvance),
    totalCod: roundMoney(totalCod),
    totalDiscount: roundMoney(totalDiscount),
    totalDeliveryCharged: roundMoney(totalDeliveryCharged),
    totalItemCost: roundMoney(totalItemCost),
    totalPackagingCost: roundMoney(totalPackagingCost),
    totalCourierCost: roundMoney(totalCourierCost),
    totalAdCost: roundMoney(totalAdCost),
    totalPlatformFee: roundMoney(totalPlatformFee),
    totalPaymentFee: roundMoney(totalPaymentFee),
    totalReturnReattemptCost: roundMoney(totalReturnReattemptCost),
    totalOtherCost: roundMoney(totalOtherCost),
    statusCounts,
    channelRows: Array.from(channelMap.values()).map((row) => ({
      ...row,
      revenue: roundMoney(row.revenue),
      profit: roundMoney(row.profit),
    })),
    productRows: Array.from(productMap.values())
      .map((row) => ({
        ...row,
        revenue: roundMoney(row.revenue),
        item_cost: roundMoney(row.item_cost),
        gross_profit: roundMoney(row.gross_profit),
      }))
      .sort((a, b) => b.gross_profit - a.gross_profit),
    advanceSummary,
    deliveryAttempts,
    returnCount: statusCounts.returned,
    returnCosts: roundMoney(returnCosts),
    campaigns: campaignRows,
    adSpend: roundMoney(campaignInRange.reduce((sum, campaign) => sum + toNumber(campaign.actual_spend), 0)),
    stock,
    purchases: {
      trips: purchases.trips,
      petrol: roundMoney(purchases.petrol),
      extra: roundMoney(purchases.extra),
      watches: purchases.watches,
      goods: roundMoney(purchases.goods),
      landed: roundMoney(purchases.landed),
    },
  };
}

export function latestDraftsByChannel(drafts: ContentDraft[], productId: string) {
  const map = new Map<string, ContentDraft>();
  for (const draft of drafts.filter((row) => row.product_id === productId)) {
    const existing = map.get(draft.channel);
    if (!existing || draft.version > existing.version || (draft.version === existing.version && draft.created_at > existing.created_at)) {
      map.set(draft.channel, draft);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.channel.localeCompare(b.channel));
}

export function reminderIsOverdue(reminder: RavaluxeReminder, now = new Date()): boolean {
  return reminder.status === 'pending' && new Date(reminder.due_at).getTime() < now.getTime();
}

export function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function rowsToCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) lines.push(row.map(csvEscape).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
