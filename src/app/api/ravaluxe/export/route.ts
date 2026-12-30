import { isRequestAuthorized } from '@/lib/auth';
import { buildRavaluxeBackup } from '@/lib/ravaluxe/backup';
import {
  buildSalesReport,
  formatRs,
  getOrderProfit,
  getProductCostInfo,
  isDateInRange,
  monthStartPkt,
  rowsToCsv,
  summarizeTrip,
  suggestedPrice,
  todayPkt,
  toNumber,
} from '@/lib/ravaluxe/calculations';
import {
  ADVANCE_STATUS_LABELS,
  CAMPAIGN_PLATFORM_LABELS,
  CHANNEL_LABELS,
  ITEM_PURCHASE_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  PICKUP_STATUS_LABELS,
  PRODUCT_STATUS_LABELS,
  PURCHASE_STATUS_LABELS,
  SOURCE_METHOD_LABELS,
  SUPPLIER_STATUS_LABELS,
  type OrderStatus,
  type PickupStatus,
  type ProductStatus,
  type PurchaseStatus,
  type SourceMethod,
  type SupplierStatus,
} from '@/lib/ravaluxe/constants';
import {
  RAVALUXE_SETUP_ERROR,
  getRavaluxeBootstrap,
  isRavaluxeSetupError,
  ravaluxeFriendlyError,
} from '@/lib/ravaluxe/db';
import type { RavaluxeBootstrap } from '@/lib/ravaluxe/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorJson(message: string, status: number): Response {
  return Response.json({ ok: false, error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function fileResponse(body: string, filename: string, contentType: string): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}

function csvResponse(csv: string, type: string): Response {
  const filename = `ravaluxe-${type}-${todayPkt()}.csv`;
  return fileResponse(csv, filename, 'text/csv; charset=utf-8');
}

function orderFilter(data: RavaluxeBootstrap, from: string | null, to: string | null) {
  if (from && to) return data.orders.filter((order) => isDateInRange(order.order_date, from, to));
  return data.orders;
}

function buildOrdersCsv(data: RavaluxeBootstrap, from: string | null, to: string | null): string {
  const headers = [
    'Order No', 'Order Date', 'Customer', 'Phone', 'City', 'Channel', 'Order Status', 'Items', 'Total Qty',
    'Items Subtotal', 'Discount', 'Delivery Charged', 'Total', 'Advance Status', 'Advance Requested',
    'Advance Received', 'COD', 'Supplier Status', 'Purchase Status', 'Pickup Status', 'Courier', 'Tracking',
    'Booking Date', 'Delivery Attempts', 'Actual Courier Cost', 'Item Cost', 'Packaging Cost', 'Ad Cost',
    'Platform Fee', 'Payment Fee', 'Return Reattempt Cost', 'Other Cost', 'Profit', 'Profit Label',
    'Missing Info', 'Notes', 'Customer Notes',
  ];
  const rows = orderFilter(data, from, to).map((order) => {
    const items = data.orderItems.filter((item) => item.order_id === order.id);
    const profit = getOrderProfit(order, data.orderItems, data.allocations);
    const label = profit.status === 'final' ? 'Final' : profit.status === 'incomplete' ? 'Incomplete' : 'Estimated';
    return [
      order.order_no,
      order.order_date,
      order.customer_name,
      order.customer_phone_display ?? order.customer_phone,
      order.customer_city ?? '',
      CHANNEL_LABELS[order.source_channel] ?? order.source_channel,
      ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status,
      items.map((item) => `${item.title} (${item.sku ?? 'no-sku'}) x${item.qty}`).join(' | '),
      items.reduce((sum, item) => sum + item.qty, 0),
      order.items_subtotal,
      order.discount,
      order.delivery_charged,
      order.total,
      ADVANCE_STATUS_LABELS[order.advance_status] ?? order.advance_status,
      order.advance_requested_amount,
      order.advance_amount,
      order.cod_amount,
      SUPPLIER_STATUS_LABELS[order.supplier_status as SupplierStatus] ?? order.supplier_status,
      PURCHASE_STATUS_LABELS[order.purchase_status as PurchaseStatus] ?? order.purchase_status,
      PICKUP_STATUS_LABELS[order.pickup_status as PickupStatus] ?? order.pickup_status,
      order.courier_name ?? '',
      order.tracking_number ?? '',
      order.booking_date ?? '',
      order.delivery_attempts,
      order.actual_courier_cost ?? '',
      profit.itemCost,
      profit.packagingCost,
      profit.adCost,
      profit.platformFee,
      profit.paymentFee,
      profit.returnReattemptCost,
      profit.otherCost,
      profit.profit,
      label,
      profit.missing.join(' '),
      order.notes ?? '',
      order.customer_notes ?? '',
    ];
  });
  return rowsToCsv(headers, rows);
}

function buildProductsCsv(data: RavaluxeBootstrap): string {
  const headers = [
    'SKU', 'Title', 'Brand', 'Model', 'Source Method', 'Status', 'Supplier', 'Supplier Quoted Price',
    'Purchase Price', 'Landed Cost', 'Suggested Selling Price', 'Qty Purchased', 'Qty Available',
    'Qty Reserved', 'Qty Sold', 'Qty Returned', 'Qty Damaged', 'Qty Unavailable', 'Low Stock Threshold',
    'Confirmed Details', 'Unconfirmed Details', 'Internal Notes', 'Updated At',
  ];
  const rows = data.products.map((product) => {
    const cost = getProductCostInfo(product, data.trips, data.purchaseItems);
    const suggested = cost.landed_cost > 0 ? suggestedPrice(cost.landed_cost, data.settings.markup_percent) : '';
    return [
      product.sku,
      product.title,
      product.brand ?? '',
      product.model ?? '',
      SOURCE_METHOD_LABELS[product.source_method as SourceMethod] ?? product.source_method,
      PRODUCT_STATUS_LABELS[product.status as ProductStatus] ?? product.status,
      product.supplier_name ?? '',
      product.supplier_quoted_price ?? '',
      cost.purchase_price,
      cost.landed_cost,
      suggested,
      product.qty_purchased,
      product.qty_available,
      product.qty_reserved,
      product.qty_sold,
      product.qty_returned,
      product.qty_damaged,
      product.qty_unavailable,
      product.low_stock_threshold,
      product.confirmed_details ?? '',
      product.unconfirmed_details ?? '',
      product.internal_notes ?? '',
      product.updated_at,
    ];
  });
  return rowsToCsv(headers, rows);
}

function buildStockCsv(data: RavaluxeBootstrap): string {
  const headers = [
    'SKU', 'Title', 'Source Method', 'Status', 'Purchase Price', 'Landed Cost', 'Qty Purchased',
    'Qty Available', 'Qty Reserved', 'Qty Sold', 'Qty Returned', 'Qty Damaged', 'Qty Unavailable',
    'Low Stock Threshold', 'Low Stock', 'Stock Value At Landed Cost', 'Updated At',
  ];
  const rows = data.products.map((product) => {
    const cost = getProductCostInfo(product, data.trips, data.purchaseItems);
    const low = product.source_method === 'stock_first' && product.status !== 'archived' && product.qty_available <= product.low_stock_threshold;
    return [
      product.sku,
      product.title,
      SOURCE_METHOD_LABELS[product.source_method as SourceMethod] ?? product.source_method,
      PRODUCT_STATUS_LABELS[product.status as ProductStatus] ?? product.status,
      cost.purchase_price,
      cost.landed_cost,
      product.qty_purchased,
      product.qty_available,
      product.qty_reserved,
      product.qty_sold,
      product.qty_returned,
      product.qty_damaged,
      product.qty_unavailable,
      product.low_stock_threshold,
      low ? 'YES' : 'NO',
      product.qty_available * cost.landed_cost,
      product.updated_at,
    ];
  });
  return rowsToCsv(headers, rows);
}

function buildCustomersCsv(data: RavaluxeBootstrap): string {
  const headers = ['Name', 'Phone', 'City', 'Address', 'Total Orders', 'Delivered Orders', 'Last Order Date', 'Notes', 'Updated At'];
  const rows = data.customers.map((customer) => {
    const orders = data.orders.filter((order) => order.customer_id === customer.id || order.customer_phone === customer.phone);
    const delivered = orders.filter((order) => order.status === 'delivered');
    const lastOrder = [...orders].sort((a, b) => (b.order_date ?? '').localeCompare(a.order_date ?? ''))[0];
    return [
      customer.name,
      customer.phone_display ?? customer.phone,
      customer.city ?? '',
      customer.address ?? '',
      orders.length,
      delivered.length,
      lastOrder?.order_date ?? '',
      customer.notes ?? '',
      customer.updated_at,
    ];
  });
  return rowsToCsv(headers, rows);
}

function buildSalesCsv(data: RavaluxeBootstrap, from: string, to: string): string {
  const report = buildSalesReport(data, from, to);
  const headers = [
    'Order No', 'Order Date', 'Customer', 'Phone', 'Channel', 'Status', 'Items', 'Revenue', 'Item Cost',
    'Packaging', 'Ads Allocated', 'Courier Cost', 'Platform Fee', 'Payment Fee', 'Return Reattempt',
    'Other Cost', 'Profit', 'Profit Label', 'Missing Info', 'Advance Status', 'Advance Requested',
    'Advance Received', 'COD',
  ];
  const rows = report.rangeOrders.map((order) => {
    const items = data.orderItems.filter((item) => item.order_id === order.id);
    const profit = getOrderProfit(order, data.orderItems, data.allocations);
    const label = profit.status === 'final' ? 'Final' : profit.status === 'incomplete' ? 'Incomplete' : 'Estimated';
    return [
      order.order_no,
      order.order_date,
      order.customer_name,
      order.customer_phone_display ?? order.customer_phone,
      CHANNEL_LABELS[order.source_channel] ?? order.source_channel,
      ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status,
      items.map((item) => `${item.title} x${item.qty}`).join(' | '),
      profit.revenue,
      profit.itemCost,
      profit.packagingCost,
      profit.adCost,
      profit.courierCost,
      profit.platformFee,
      profit.paymentFee,
      profit.returnReattemptCost,
      profit.otherCost,
      profit.profit,
      label,
      profit.missing.join(' '),
      ADVANCE_STATUS_LABELS[order.advance_status] ?? order.advance_status,
      order.advance_requested_amount,
      order.advance_amount,
      order.cod_amount,
    ];
  });
  return rowsToCsv(headers, rows);
}

function buildAdsCsv(data: RavaluxeBootstrap, from: string, to: string): string {
  const report = buildSalesReport(data, from, to);
  const headers = [
    'Campaign', 'Platform', 'Product SKU', 'Start Date', 'End Date', 'Budget', 'Actual Spend',
    'Inquiries', 'Linked Delivered Orders', 'Linked Revenue', 'Gross Profit Before Ads',
    'Profit After Spend', 'ROAS', 'Allocated Spend With Linked Orders', 'Incomplete Data', 'Notes',
  ];
  const rows = report.campaigns.map((row) => {
    const campaign = row.campaign;
    const product = data.products.find((item) => item.id === campaign.product_id);
    return [
      campaign.name,
      CAMPAIGN_PLATFORM_LABELS[campaign.platform] ?? campaign.platform,
      product?.sku ?? '',
      campaign.start_date ?? '',
      campaign.end_date ?? '',
      campaign.budget,
      campaign.actual_spend,
      campaign.inquiries,
      row.linked_orders,
      row.linked_revenue,
      row.gross_profit_before_ads,
      row.profit_after_spend,
      row.roas ?? '',
      row.allocated_spend,
      row.incomplete ? 'YES' : 'NO',
      campaign.notes ?? '',
    ];
  });
  return rowsToCsv(headers, rows);
}

function buildPurchasesCsv(data: RavaluxeBootstrap, from: string | null, to: string | null): string {
  const headers = [
    'Trip Date', 'Trip Title', 'Supplier', 'Trip Total Petrol', 'Trip Extra Cost', 'Trip Total Watches',
    'Petrol Per Watch', 'Extra Per Watch', 'Product', 'SKU', 'Qty', 'Actual Unit Price', 'Quoted Unit Price',
    'Petrol Share', 'Extra Share', 'Landed Unit Cost', 'Goods Line Total', 'Line Landed Total',
    'Stock Added', 'Item Notes',
  ];
  const trips = data.trips.filter((trip) => (from && to ? isDateInRange(trip.trip_date, from, to) : true));
  const rows: unknown[][] = [];
  for (const trip of trips) {
    const summary = summarizeTrip(trip, data.purchaseItems);
    for (const allocation of summary.items) {
      const item = allocation.item;
      rows.push([
        trip.trip_date,
        trip.title ?? '',
        trip.supplier_name ?? '',
        trip.total_petrol,
        trip.extra_cost,
        summary.total_watches,
        summary.petrol_per_watch,
        summary.extra_per_watch,
        item.product_name,
        item.sku ?? '',
        item.qty,
        item.actual_unit_price,
        item.quoted_unit_price ?? '',
        allocation.petrol_share,
        allocation.extra_share,
        allocation.landed_unit_cost,
        item.qty * item.actual_unit_price,
        allocation.line_landed_total,
        item.stock_added ? 'YES' : 'NO',
        item.notes ?? '',
      ]);
    }
  }
  return rowsToCsv(headers, rows);
}

export async function GET(request: Request): Promise<Response> {
  if (!isRequestAuthorized(request)) return errorJson('Session khatam ho gaya. Dobara login karein.', 401);

  const url = new URL(request.url);
  const format = url.searchParams.get('format') ?? 'csv';
  const type = url.searchParams.get('type') ?? 'orders';
  const fromParam = url.searchParams.get('from');
  const toParam = url.searchParams.get('to');
  const from = fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? fromParam : null;
  const to = toParam && /^\d{4}-\d{2}-\d{2}$/.test(toParam) ? toParam : null;

  try {
    if (format === 'json') {
      const backup = await buildRavaluxeBackup();
      const filename = `ravaluxe-backup-${todayPkt()}.json`;
      return fileResponse(JSON.stringify(backup, null, 2), filename, 'application/json; charset=utf-8');
    }

    const data = await getRavaluxeBootstrap();
    switch (type) {
      case 'orders':
        return csvResponse(buildOrdersCsv(data, from, to), 'orders');
      case 'products':
        return csvResponse(buildProductsCsv(data), 'products');
      case 'stock':
        return csvResponse(buildStockCsv(data), 'stock');
      case 'customers':
        return csvResponse(buildCustomersCsv(data), 'customers');
      case 'sales': {
        const reportFrom = from ?? monthStartPkt();
        const reportTo = to ?? todayPkt();
        return csvResponse(buildSalesCsv(data, reportFrom, reportTo), 'sales');
      }
      case 'ads': {
        const reportFrom = from ?? monthStartPkt();
        const reportTo = to ?? todayPkt();
        return csvResponse(buildAdsCsv(data, reportFrom, reportTo), 'ads');
      }
      case 'purchases':
        return csvResponse(buildPurchasesCsv(data, from, to), 'purchases');
      default:
        return errorJson('Ye export type maujood nahi hai.', 400);
    }
  } catch (error) {
    if (isRavaluxeSetupError(error)) return errorJson(RAVALUXE_SETUP_ERROR, 503);
    console.error('Ravaluxe export failed:', error instanceof Error ? error.message : 'unknown error');
    return errorJson(ravaluxeFriendlyError(error), 500);
  }
}
