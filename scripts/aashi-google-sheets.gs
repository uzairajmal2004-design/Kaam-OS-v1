const SHEET_ID = '1Jc7vlOPKQZ5fpotcNUjyO0UdFEo7Bw35oacadINHQtk';
const ORDERS_SHEET_NAME = 'Sheet1';
const FOLLOWUPS_SHEET_NAME = 'Aashi Follow-ups';
const SHARED_SECRET = 'CHANGE_ME_TO_A_LONG_RANDOM_SECRET';
const TIMEZONE = 'Asia/Karachi';

const ORDER_COLUMNS = {
  customer: 1,
  price: 2,
  delivery: 3,
  status: 4,
  product: 5,
  note: 6,
  tracking: 7,
  phone: 8,
  extra: 9,
  net: 10,
  cost: 11,
  profit: 12,
  aashiNote: 18,
  city: 19,
  address: 20
};

const ORDER_HEADER_LABELS = {
  18: 'Aashi Note',
  19: 'City',
  20: 'Address'
};

const FOLLOWUP_HEADERS = [
  'ID',
  'Created At (PKT)',
  'Due At (PKT)',
  'Customer',
  'Order Row',
  'Tracking',
  'Note',
  'Status'
];

function doGet(e) {
  return handleRequest_(e, false);
}

function doPost(e) {
  return handleRequest_(e, true);
}

function jsonOutput_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function handleRequest_(e, isPost) {
  try {
    var params = {};
    if (isPost) {
      if (e && e.postData && e.postData.contents) {
        params = JSON.parse(e.postData.contents);
      }
    } else if (e && e.parameter) {
      params = { token: e.parameter.token, action: e.parameter.action };
      if (e.parameter.payload) {
        var payload = JSON.parse(e.parameter.payload);
        for (var key in payload) {
          if (Object.prototype.hasOwnProperty.call(payload, key)) params[key] = payload[key];
        }
      }
    }

    if (!SHARED_SECRET || SHARED_SECRET === 'CHANGE_ME_TO_A_LONG_RANDOM_SECRET') {
      return jsonOutput_({ ok: false, error: 'SHARED_SECRET Apps Script mein set nahi hua.' });
    }
    if (String(params.token || '') !== SHARED_SECRET) {
      return jsonOutput_({ ok: false, error: 'Unauthorized' });
    }

    var action = String(params.action || '');
    var spreadsheet = SpreadsheetApp.openById(SHEET_ID);

    if (action === 'ping') {
      return jsonOutput_({
        ok: true,
        service: 'aashi-google-sheets',
        sheet: spreadsheet.getName(),
        timezone: spreadsheet.getSpreadsheetTimeZone()
      });
    }
    if (action === 'append_order') {
      return jsonOutput_(appendOrder_(spreadsheet, params.order || {}));
    }
    if (action === 'update_order') {
      return jsonOutput_(updateOrder_(spreadsheet, params.row, params.fields || {}));
    }
    if (action === 'add_followup') {
      return jsonOutput_(addFollowup_(spreadsheet, params.followup || {}));
    }
    return jsonOutput_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOutput_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function getOrdersSheet_(spreadsheet) {
  var sheet = spreadsheet.getSheetByName(ORDERS_SHEET_NAME);
  if (!sheet) throw new Error('Orders tab nahi mila: ' + ORDERS_SHEET_NAME);
  return sheet;
}

function safeText_(value) {
  if (value === null || value === undefined) return '';
  var text = String(value).trim();
  if (/^[=+\-@]/.test(text)) return "'" + text;
  return text;
}

function requiredText_(value, label) {
  var text = safeText_(value);
  if (!text) throw new Error(label + ' required hai.');
  return text;
}

function optionalNumber_(value, label) {
  if (value === null || value === undefined || String(value).trim() === '') return '';
  var parsed = Number(String(value).replace(/,/g, '').trim());
  if (!isFinite(parsed)) throw new Error(label + ' valid number hona chahiye.');
  return Math.round(parsed * 100) / 100;
}

function requiredNumber_(value, label) {
  var parsed = optionalNumber_(value, label);
  if (parsed === '') throw new Error(label + ' required hai.');
  return parsed;
}

function formatPkt_(date) {
  return Utilities.formatDate(date, TIMEZONE, 'dd MMM yyyy, h:mm a');
}

function ensureOrderHeaders_(sheet) {
  for (var col in ORDER_HEADER_LABELS) {
    if (Object.prototype.hasOwnProperty.call(ORDER_HEADER_LABELS, col)) {
      var cell = sheet.getRange(1, Number(col));
      if (String(cell.getValue() || '').trim() === '') cell.setValue(ORDER_HEADER_LABELS[col]);
    }
  }
}

function validateOrderRow_(sheet, row) {
  var rowNumber = Number(row);
  if (!isFinite(rowNumber) || Math.floor(rowNumber) !== rowNumber || rowNumber < 3) {
    throw new Error('Valid order row (3 ya us se upar) required hai.');
  }
  var lastRow = sheet.getLastRow();
  if (rowNumber > Math.max(lastRow, 2)) throw new Error('Order row ' + rowNumber + ' sheet mein maujood nahi.');
  var identity = sheet.getRange(rowNumber, 1, 1, 12).getValues()[0];
  var hasData = false;
  for (var i = 0; i < identity.length; i++) {
    if (String(identity[i] || '').trim() !== '') {
      hasData = true;
      break;
    }
  }
  if (!hasData) throw new Error('Row ' + rowNumber + ' khali hai.');
  return rowNumber;
}

function appendOrder_(spreadsheet, order) {
  var sheet = getOrdersSheet_(spreadsheet);
  ensureOrderHeaders_(sheet);

  var customer = requiredText_(order.customer, 'Customer name');
  var product = requiredText_(order.product, 'Product');
  var phone = requiredText_(order.phone, 'Phone');
  var price = requiredNumber_(order.price, 'Price');
  var delivery = optionalNumber_(order.delivery, 'Delivery charges');
  var extra = optionalNumber_(order.extra, 'Extra deduction');
  var cost = optionalNumber_(order.cost, 'Cost');
  var status = safeText_(order.status) || 'UNDELIVED';
  var tracking = safeText_(order.tracking);
  var note = safeText_(order.note);
  var aashiNote = safeText_(order.aashi_note);
  var city = safeText_(order.city);
  var address = safeText_(order.address);

  var deliveryNumber = delivery === '' ? 0 : delivery;
  var extraNumber = extra === '' ? 0 : extra;
  var net = Math.round((price - deliveryNumber - extraNumber) * 100) / 100;
  var profit = cost === '' ? '' : Math.round((net - cost) * 100) / 100;

  var row = Math.max(sheet.getLastRow(), 2) + 1;
  sheet.getRange(row, 1, 1, 12).setValues([[
    customer,
    price,
    deliveryNumber,
    status,
    product,
    note,
    tracking,
    String(phone),
    extraNumber,
    net,
    cost === '' ? '' : cost,
    profit
  ]]);
  sheet.getRange(row, ORDER_COLUMNS.phone).setNumberFormat('@');
  sheet.getRange(row, ORDER_COLUMNS.aashiNote, 1, 3).setValues([[aashiNote, city, address]]);

  return {
    ok: true,
    row: row,
    order: {
      row: row,
      customer: customer,
      price: price,
      delivery: deliveryNumber,
      status: status,
      product: product,
      note: note,
      tracking: tracking,
      phone: phone,
      extra: extraNumber,
      net: net,
      cost: cost === '' ? null : cost,
      profit: profit === '' ? null : profit,
      aashi_note: aashiNote,
      city: city,
      address: address
    }
  };
}

function updateOrder_(spreadsheet, row, fields) {
  var sheet = getOrdersSheet_(spreadsheet);
  ensureOrderHeaders_(sheet);
  var rowNumber = validateOrderRow_(sheet, row);
  var updates = {};

  if (Object.prototype.hasOwnProperty.call(fields, 'customer')) {
    updates.customer = requiredText_(fields.customer, 'Customer name');
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'product')) {
    updates.product = requiredText_(fields.product, 'Product');
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'phone')) {
    updates.phone = requiredText_(fields.phone, 'Phone');
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'price')) {
    updates.price = requiredNumber_(fields.price, 'Price');
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'delivery')) {
    updates.delivery = requiredNumber_(fields.delivery, 'Delivery charges');
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'extra')) {
    updates.extra = optionalNumber_(fields.extra, 'Extra deduction');
    if (updates.extra === '') updates.extra = 0;
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'cost')) {
    updates.cost = optionalNumber_(fields.cost, 'Cost');
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'status')) {
    updates.status = requiredText_(fields.status, 'Status');
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'tracking')) {
    updates.tracking = safeText_(fields.tracking);
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'note')) {
    updates.note = safeText_(fields.note);
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'aashi_note')) {
    updates.aashiNote = safeText_(fields.aashi_note);
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'city')) {
    updates.city = safeText_(fields.city);
  }
  if (Object.prototype.hasOwnProperty.call(fields, 'address')) {
    updates.address = safeText_(fields.address);
  }

  var keys = Object.keys(updates);
  if (keys.length === 0) throw new Error('Update ke liye koi field nahi diya.');

  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    var col = ORDER_COLUMNS[key];
    if (key === 'phone') sheet.getRange(rowNumber, col).setNumberFormat('@');
    sheet.getRange(rowNumber, col).setValue(updates[key]);
  }

  var moneyChanged =
    Object.prototype.hasOwnProperty.call(updates, 'price') ||
    Object.prototype.hasOwnProperty.call(updates, 'delivery') ||
    Object.prototype.hasOwnProperty.call(updates, 'extra');
  var costChanged = Object.prototype.hasOwnProperty.call(updates, 'cost');

  if (moneyChanged || costChanged) {
    var current = sheet.getRange(rowNumber, 1, 1, 12).getValues()[0];
    var numericPrice = optionalNumber_(current[ORDER_COLUMNS.price - 1], 'Price');
    var numericDelivery = optionalNumber_(current[ORDER_COLUMNS.delivery - 1], 'Delivery charges');
    var numericExtra = optionalNumber_(current[ORDER_COLUMNS.extra - 1], 'Extra deduction');
    var numericCost = optionalNumber_(current[ORDER_COLUMNS.cost - 1], 'Cost');

    if (numericPrice !== '' && numericDelivery !== '') {
      var net = Math.round((numericPrice - numericDelivery - (numericExtra === '' ? 0 : numericExtra)) * 100) / 100;
      sheet.getRange(rowNumber, ORDER_COLUMNS.net).setValue(net);
      if (numericCost !== '') {
        sheet.getRange(rowNumber, ORDER_COLUMNS.profit).setValue(Math.round((net - numericCost) * 100) / 100);
      }
    } else if (costChanged) {
      var existingNet = optionalNumber_(current[ORDER_COLUMNS.net - 1], 'Net');
      if (existingNet !== '' && numericCost !== '') {
        sheet.getRange(rowNumber, ORDER_COLUMNS.profit).setValue(Math.round((existingNet - numericCost) * 100) / 100);
      }
    }
  }

  return { ok: true, row: rowNumber, updated_fields: keys };
}

function getFollowupsSheet_(spreadsheet) {
  var sheet = spreadsheet.getSheetByName(FOLLOWUPS_SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(FOLLOWUPS_SHEET_NAME);
  var firstRow = sheet.getRange(1, 1, 1, FOLLOWUP_HEADERS.length).getValues()[0];
  var headersEmpty = true;
  for (var i = 0; i < firstRow.length; i++) {
    if (String(firstRow[i] || '').trim() !== '') {
      headersEmpty = false;
      break;
    }
  }
  if (headersEmpty) {
    sheet.getRange(1, 1, 1, FOLLOWUP_HEADERS.length).setValues([FOLLOWUP_HEADERS]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function addFollowup_(spreadsheet, followup) {
  var customer = requiredText_(followup.customer, 'Customer');
  var note = requiredText_(followup.note, 'Follow-up note');
  var dueAt = safeText_(followup.due_at);
  if (!dueAt) throw new Error('due_at required hai.');
  var id = safeText_(followup.id) || 'FU-' + Date.now() + '-' + Utilities.getUuid().slice(0, 6);
  var createdAt = formatPkt_(new Date());
  var orderRow = followup.order_row === null || followup.order_row === undefined || followup.order_row === ''
    ? ''
    : Number(followup.order_row);
  var tracking = safeText_(followup.tracking);
  var sheet = getFollowupsSheet_(spreadsheet);

  var row = Math.max(sheet.getLastRow() + 1, 2);
  sheet.getRange(row, 1, 1, FOLLOWUP_HEADERS.length).setValues([[
    id,
    createdAt,
    dueAt,
    customer,
    orderRow === '' ? '' : orderRow,
    tracking,
    note,
    'pending'
  ]]);

  var orderUpdated = false;
  if (orderRow !== '' && isFinite(orderRow)) {
    var ordersSheet = getOrdersSheet_(spreadsheet);
    ensureOrderHeaders_(ordersSheet);
    var validatedRow = validateOrderRow_(ordersSheet, orderRow);
    var summary = 'Follow-up ' + dueAt + ': ' + note;
    ordersSheet.getRange(validatedRow, ORDER_COLUMNS.aashiNote).setValue(safeText_(summary));
    orderUpdated = true;
  }

  return {
    ok: true,
    row: row,
    id: id,
    followup: {
      id: id,
      created_at: createdAt,
      due_at: dueAt,
      customer: customer,
      order_row: orderRow === '' ? null : orderRow,
      tracking: tracking,
      note: note,
      status: 'pending'
    },
    order_note_updated: orderUpdated
  };
}
