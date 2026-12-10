/**
 * Pure profit and CSV helpers for the Rumah Kecil Studio template.
 *
 * These functions do not touch the spreadsheet, so the same file can be
 * syntax-checked and unit-tested with Node. The sheet formulas in Build.gs
 * follow the same steps and the same sen rounding.
 *
 * Fee rates are percents the seller types: 8.5 means 8.5 percent, not 0.085.
 * The numbers shipped with the template are examples. They are not Shopee
 * or TikTok Shop's rates.
 */

var EXAMPLE_FEES = {
  shopeeCommissionPct: 8.5,
  shopeeTransactionPct: 2.5,
  tiktokCommissionPct: 7,
  tiktokTransactionPct: 2,
  defaultShippingRm: 4.9,
};

var EXCLUDED_STATUSES = ['cancelled', 'canceled', 'refunded', 'unpaid'];

/**
 * Header names we accept, lower-cased. Add a synonym here when a seller's
 * export uses a different column title. "Deal Price" and
 * "SKU Subtotal After Discount" are read as the line sales amount, not a
 * unit price. If an export stores a unit price, change this mapping before
 * trusting the profit.
 */
var HEADER_ALIASES = {
  orderId: ['order id', 'order_id', 'order sn', 'ordersn', 'order number'],
  date: ['date', 'order creation date', 'created time', 'create time', 'order paid time'],
  platform: ['platform', 'channel'],
  sku: ['sku', 'sku reference no', 'seller sku', 'parent sku'],
  productName: ['product name', 'product', 'item name', 'product_name'],
  qty: ['qty', 'quantity', 'quantity purchased'],
  lineSales: ['line sales', 'line_sales', 'item price', 'deal price', 'sku subtotal after discount', 'product subtotal'],
  voucher: ['voucher', 'seller voucher', 'seller discount', 'seller_voucher'],
  shipping: ['shipping fee', 'shipping_fee', 'shipping fee paid by seller', 'seller shipping fee'],
  status: ['status', 'order status'],
};

function money(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

function isCountedStatus(status) {
  var normalised = String(status || '').trim().toLowerCase();
  if (!normalised) return true;
  return EXCLUDED_STATUSES.indexOf(normalised) === -1;
}

function canonicalStatus(status) {
  var normalised = String(status || '').trim().toLowerCase();
  if (!normalised) return '';
  if (normalised === 'canceled' || normalised === 'cancelled' || normalised === 'batal' || normalised === 'in cancel') {
    return 'cancelled';
  }
  if (normalised === 'refunded' || normalised === 'refund' || normalised === 'returned' || normalised === 'return') {
    return 'refunded';
  }
  if (normalised === 'unpaid' || normalised === 'awaiting payment') return 'unpaid';
  return normalised;
}

function canonicalPlatform(value, fallback) {
  var normalised = String(value || '').trim().toLowerCase();
  if (normalised === 'shopee') return 'Shopee';
  if (normalised === 'tiktok' || normalised === 'tiktok shop' || normalised === 'tik tok shop') return 'TikTok Shop';
  if (!normalised) {
    if (fallback === 'Shopee' || fallback === 'TikTok Shop') return fallback;
    return '';
  }
  return String(value).trim();
}

/**
 * Slash dates are read as day/month/year, which is the order used in Malaysia.
 * "2026-12-01 09:15" keeps the calendar date and drops the time.
 */
function normalizeDate(value) {
  var text = String(value || '').trim();
  var iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
  var slash = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slash) {
    var day = ('0' + slash[1]).slice(-2);
    var month = ('0' + slash[2]).slice(-2);
    return slash[3] + '-' + month + '-' + day;
  }
  return text;
}

function parseMoneyCell(value) {
  if (value === null || value === undefined) return '';
  var text = String(value).trim();
  if (!text) return '';
  text = text.replace(/rm/ig, '').replace(/,/g, '').trim();
  var amount = Number(text);
  if (isNaN(amount)) return '';
  return amount;
}

/**
 * Net profit for one order line.
 *
 * counted rows:
 *   commission     = line sales × platform commission %
 *   transaction    = (line sales − seller voucher) × platform transaction %
 *   shipping       = the cell, or the default when the cell is blank
 *   cost of goods  = qty × cost price (0 when the SKU is missing)
 *   net            = line sales − voucher − commission − transaction − shipping − cost
 *
 * Cancelled, refunded and unpaid rows contribute nothing. A blank status
 * still counts, so a seller who has not filled status does not lose the row.
 * A platform other than Shopee or TikTok Shop gets zero commission and zero
 * transaction fee. Shipping, the voucher and the cost still apply.
 */
function computeLineProfit(line, fees, costPrice) {
  if (!isCountedStatus(line.status)) {
    return {
      counted: false,
      commission: 0,
      transactionFee: 0,
      shippingUsed: 0,
      cogs: 0,
      netProfit: 0,
    };
  }

  var lineSales = Number(line.lineSales) || 0;
  var voucher = Number(line.voucher) || 0;
  var qty = Number(line.qty) || 0;
  var platform = String(line.platform || '');
  var commissionPct = 0;
  var transactionPct = 0;
  if (platform === 'Shopee') {
    commissionPct = Number(fees.shopeeCommissionPct) || 0;
    transactionPct = Number(fees.shopeeTransactionPct) || 0;
  } else if (platform === 'TikTok Shop') {
    commissionPct = Number(fees.tiktokCommissionPct) || 0;
    transactionPct = Number(fees.tiktokTransactionPct) || 0;
  }

  var commission = money(lineSales * commissionPct / 100);
  var transactionFee = money(Math.max(0, lineSales - voucher) * transactionPct / 100);
  var shippingBlank = line.shipping === '' || line.shipping === null || typeof line.shipping === 'undefined';
  var shippingUsed = shippingBlank ? money(fees.defaultShippingRm) : money(line.shipping);
  var missingCost = costPrice === null || typeof costPrice === 'undefined' || costPrice === '';
  var cogs = missingCost ? 0 : money(qty * Number(costPrice));
  var netProfit = money(lineSales - voucher - commission - transactionFee - shippingUsed - cogs);

  return {
    counted: true,
    commission: commission,
    transactionFee: transactionFee,
    shippingUsed: shippingUsed,
    cogs: cogs,
    netProfit: netProfit,
  };
}

function parseCsv(text) {
  var input = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (input.charAt(input.length - 1) === '\n') input = input.slice(0, -1);

  var rows = [];
  var row = [];
  var field = '';
  var inQuotes = false;

  for (var i = 0; i < input.length; i += 1) {
    var ch = input.charAt(i);
    if (inQuotes) {
      if (ch === '"') {
        if (input.charAt(i + 1) === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (!(row.length === 1 && row[0] === '')) rows.push(row);

  var kept = rows.filter(function (cells) {
    return cells.some(function (cell) { return String(cell).trim() !== ''; });
  });
  if (!kept.length) return { headers: [], rows: [] };
  return { headers: kept[0], rows: kept.slice(1) };
}

function normalizeHeader(value) {
  return String(value || '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/\.$/, '');
}

function headerIndex(headers, field) {
  var aliases = HEADER_ALIASES[field];
  var normalised = headers.map(normalizeHeader);
  for (var i = 0; i < aliases.length; i += 1) {
    var at = normalised.indexOf(aliases[i]);
    if (at >= 0) return at;
  }
  return -1;
}

function mapCsvRecords(parsed, platformChoice) {
  var headers = parsed.headers || [];
  var index = {
    orderId: headerIndex(headers, 'orderId'),
    date: headerIndex(headers, 'date'),
    platform: headerIndex(headers, 'platform'),
    sku: headerIndex(headers, 'sku'),
    productName: headerIndex(headers, 'productName'),
    qty: headerIndex(headers, 'qty'),
    lineSales: headerIndex(headers, 'lineSales'),
    voucher: headerIndex(headers, 'voucher'),
    shipping: headerIndex(headers, 'shipping'),
    status: headerIndex(headers, 'status'),
  };

  ['orderId', 'sku', 'lineSales'].forEach(function (field) {
    if (index[field] < 0) {
      throw new Error(
        'Could not find a ' + field + ' column. Headers in the file: ' +
        headers.join(', ') +
        '. Add a synonym to HEADER_ALIASES in Profit.gs if your export uses another name.'
      );
    }
  });

  return parsed.rows.map(function (cells) {
    function cell(name) {
      if (index[name] < 0) return '';
      return cells[index[name]] === undefined ? '' : cells[index[name]];
    }
    var qty = parseMoneyCell(cell('qty'));
    var shipping = parseMoneyCell(cell('shipping'));
    var lineSales = parseMoneyCell(cell('lineSales'));
    if (lineSales === '') {
      throw new Error('Order ' + cell('orderId') + ' has no numeric line sales amount.');
    }
    return {
      orderId: String(cell('orderId')).trim(),
      date: normalizeDate(cell('date')),
      platform: canonicalPlatform(cell('platform'), platformChoice),
      sku: String(cell('sku')).trim(),
      productName: String(cell('productName')).trim(),
      qty: qty === '' ? 1 : qty,
      lineSales: lineSales,
      voucher: parseMoneyCell(cell('voucher')) === '' ? 0 : parseMoneyCell(cell('voucher')),
      shipping: shipping,
      status: canonicalStatus(cell('status')),
    };
  }).filter(function (record) {
    return record.orderId || record.sku;
  });
}
