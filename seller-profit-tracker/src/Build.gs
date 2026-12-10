/**
 * Builds the six tabs for the Rumah Kecil Studio profit template.
 *
 * Yellow cells are inputs. Grey cells are formulas. The fee rates written
 * here are examples — the same EXAMPLE_FEES object the unit tests use — and
 * the Fees tab says so in the sheet itself.
 *
 * Order formulas round each money step to the sen, matching computeLineProfit
 * in Profit.gs:
 *   commission    ROUND(line sales × rate% , 2)
 *   transaction   ROUND((line sales − voucher) × rate% , 2)
 *   shipping      typed cell, or Fees_DefaultShipping when the cell is blank
 *   cost of goods ROUND(qty × VLOOKUP cost , 2), or 0 when the SKU is missing
 *   net           ROUND(line sales − voucher − commission − transaction − shipping − cost , 2)
 * Rows whose status is cancelled, canceled, refunded or unpaid are left blank
 * and drop out of every total.
 */

var TEMPLATE_COLORS = {
  header: '#1f4e4a',
  headerText: '#ffffff',
  input: '#fff6d8',
  calculated: '#f4f6f6',
  banner: '#f4e3c3',
  warning: '#c47b2b',
  title: '#14332f',
};

var TEMPLATE_LABELS = [
  ['dash_title', 'Dashboard', 'Papan pemuka'],
  ['refreshed', 'Last refreshed', 'Kali terakhir dikemas kini'],
  ['example_note', 'Example fee rates — edit the Fees tab before you rely on these numbers.', 'Kadar caj contoh — ubah tab Fees sebelum guna nombor ini.'],
  ['metric', 'Metric', 'Metrik'],
  ['shopee', 'Shopee', 'Shopee'],
  ['tiktok', 'TikTok Shop', 'TikTok Shop'],
  ['all', 'All', 'Semua'],
  ['orders', 'Orders counted', 'Pesanan dikira'],
  ['line_sales', 'Line sales', 'Jualan baris'],
  ['voucher', 'Seller vouchers', 'Baucar penjual'],
  ['commission', 'Commission', 'Komisen'],
  ['txn_fee', 'Transaction fees', 'Caj transaksi'],
  ['shipping', 'Seller shipping', 'Penghantaran penjual'],
  ['cogs', 'Cost of goods', 'Kos barang'],
  ['net_profit', 'Net profit', 'Untung bersih'],
  ['margin', 'Margin', 'Margin'],
  ['sku_title', 'Profit by SKU', 'Untung mengikut SKU'],
  ['sku', 'SKU', 'SKU'],
  ['product', 'Product', 'Produk'],
  ['units', 'Units', 'Unit'],
  ['warning', 'Margin check', 'Semak margin'],
  ['month', 'Month', 'Bulan'],
  ['monthly_title', 'Monthly summary', 'Ringkasan bulanan'],
  ['platform_filter', 'Platform filter', 'Tapis platform'],
  ['low', 'Low margin', 'Margin rendah'],
];

var SAMPLE_PRODUCTS = [
  ['RK-CANDLE-01', 'Soy Candle 180g', 9.5, 'Example cost'],
  ['RK-TOWEL-02', 'Cotton Hand Towel', 7, 'Example cost'],
  ['RK-MUG-03', 'Stoneware Mug', 8.2, 'Example cost'],
  ['RK-BASKET-04', 'Rattan Basket S', 14, 'Example cost'],
  ['RK-SOAP-05', 'Lemongrass Soap Set', 6.4, 'Example cost'],
  ['RK-TRAY-06', 'Wooden Tray', 11.5, 'Example cost'],
];

function buildWorkbook() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.alert(
    'Build workbook',
    'This writes Settings, Products, Orders, Fees, Dashboard and Monthly summary. Example fee rates are not official Shopee or TikTok Shop rates. Existing rows on Orders are cleared. Continue?',
    ui.ButtonSet.OK_CANCEL
  );
  if (answer !== ui.Button.OK) return;
  buildWorkbook_();
  ui.alert('Workbook ready. Load the sample orders or import a CSV, then edit the yellow cells.');
}

function buildWorkbook_() {
  var ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone('Asia/Kuala_Lumpur');
  removeTemplateNames_(ss);

  var settings = buildSettings_(ss);
  buildProducts_(ss);
  buildFees_(ss);
  var orders = buildOrders_(ss);

  ss.setNamedRange('ActiveLabels', settings.getRange(14, 1, TEMPLATE_LABELS.length, 4));
  ss.setNamedRange('Fees_ShopeeCommission', ss.getSheetByName('Fees').getRange('B5'));
  ss.setNamedRange('Fees_ShopeeTransaction', ss.getSheetByName('Fees').getRange('B6'));
  ss.setNamedRange('Fees_TikTokCommission', ss.getSheetByName('Fees').getRange('B7'));
  ss.setNamedRange('Fees_TikTokTransaction', ss.getSheetByName('Fees').getRange('B8'));
  ss.setNamedRange('Fees_DefaultShipping', ss.getSheetByName('Fees').getRange('B9'));

  fillOrderFormulas_(orders, ORDER_FORMULA_ROWS);
  buildDashboard_(ss);
  buildMonthly_(ss);
  settings.activate();
}

function removeTemplateNames_(ss) {
  ss.getNamedRanges().forEach(function (named) {
    var name = named.getName();
    if (name === 'ActiveLabels' || name.indexOf('Fees_') === 0) named.remove();
  });
}

function getOrCreateSheet_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (protection) {
    protection.remove();
  });
  sheet.clear();
  sheet.clearConditionalFormatRules();
  sheet.setHiddenGridlines(false);
  return sheet;
}

function styleHeader_(range) {
  range
    .setBackground(TEMPLATE_COLORS.header)
    .setFontColor(TEMPLATE_COLORS.headerText)
    .setFontWeight('bold')
    .setFontFamily('Arial');
}

function labelFormula_(key) {
  return '=VLOOKUP("' + key + '",ActiveLabels,4,FALSE)';
}

function buildSettings_(ss) {
  var sheet = getOrCreateSheet_(ss, 'Settings');
  sheet.setTabColor(TEMPLATE_COLORS.header);
  sheet.setHiddenGridlines(true);

  sheet.getRange('A1').setValue('Seller profit tracker  ·  v1').setFontSize(16).setFontColor(TEMPLATE_COLORS.title).setFontWeight('bold');
  sheet.getRange('A2').setValue('Language / Bahasa');
  sheet.getRange('B2').setValue('EN');
  sheet.getRange('C2').setValue('Type EN or BM. Dashboard labels follow this cell.');
  sheet.getRange('A3').setValue('Shop name');
  sheet.getRange('B3').setValue('Rumah Kecil Studio');
  sheet.getRange('A4').setValue('Low-margin warning (%)');
  sheet.getRange('B4').setValue(15);
  sheet.getRange('C4').setValue('SKU rows at or below this margin are flagged.');
  sheet.getRange('A5').setValue('Monthly platform filter');
  sheet.getRange('B5').setValue('All');
  sheet.getRange('C5').setValue('All, Shopee, or TikTok Shop.');
  sheet.getRange('A7').setValue('Last refreshed');
  sheet.getRange('B7').setValue('');
  sheet.getRange('B7').setNumberFormat('yyyy-mm-dd hh:mm');

  sheet.getRange('A9').setValue('The rates on the Fees tab are example placeholders so the template has something to calculate. They are not official Shopee, TikTok Shop, or payment-provider rates. Replace every rate with the figure from your own seller centre before you trust the profit.');
  sheet.getRange('A9:D11').merge().setBackground(TEMPLATE_COLORS.banner).setWrap(true).setVerticalAlignment('middle');

  sheet.getRange('A13:D13').setValues([['Key', 'English', 'Bahasa Malaysia', 'Active label']]);
  styleHeader_(sheet.getRange('A13:D13'));
  sheet.getRange(14, 1, TEMPLATE_LABELS.length, 3).setValues(TEMPLATE_LABELS);
  sheet.getRange(14, 4, TEMPLATE_LABELS.length, 1).setFormula('=IF($B$2="BM",C14,B14)');

  sheet.getRange('B2:B5').setBackground(TEMPLATE_COLORS.input);
  sheet.getRange('B2').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['EN', 'BM'], true).setAllowInvalid(false).build());
  sheet.getRange('B5').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['All', 'Shopee', 'TikTok Shop'], true).setAllowInvalid(false).build());
  sheet.setColumnWidth(1, 220);
  sheet.setColumnWidth(2, 220);
  sheet.setColumnWidth(3, 280);
  sheet.setColumnWidth(4, 280);
  sheet.getRange('A1:D40').setFontFamily('Arial');
  return sheet;
}

function buildProducts_(ss) {
  var sheet = getOrCreateSheet_(ss, 'Products');
  sheet.setTabColor('#3d6b66');
  sheet.getRange('A1:D1').setValues([['SKU', 'Product name', 'Cost price (RM)', 'Notes']]);
  styleHeader_(sheet.getRange('A1:D1'));
  sheet.getRange(2, 1, SAMPLE_PRODUCTS.length, 4).setValues(SAMPLE_PRODUCTS);
  sheet.getRange('C2:C40').setNumberFormat('#,##0.00').setBackground(TEMPLATE_COLORS.input);
  sheet.getRange('A2:B40').setBackground(TEMPLATE_COLORS.input);
  sheet.setFrozenRows(1);
  sheet.setColumnWidth(1, 140);
  sheet.setColumnWidth(2, 220);
  sheet.setColumnWidth(3, 150);
  sheet.setColumnWidth(4, 220);
  sheet.getRange('A1').setNote('Add new products on the next empty row. Do not insert a row above row 2 — the dashboard reads these rows in order.');
  sheet.getRange('A1:D40').setFontFamily('Arial');
}

function buildFees_(ss) {
  var sheet = getOrCreateSheet_(ss, 'Fees');
  sheet.setTabColor(TEMPLATE_COLORS.warning);
  sheet.getRange('A1').setValue('EXAMPLE DEFAULTS — NOT OFFICIAL RATES');
  sheet.getRange('A2').setValue('These numbers are invented so the template can calculate a demo. They are not current Shopee, TikTok Shop, or payment rates. 8.5 in a percent row means 8.5 percent. Replace each yellow cell with the rate from your seller centre.');
  sheet.getRange('A1:D1').merge().setBackground(TEMPLATE_COLORS.header).setFontColor(TEMPLATE_COLORS.headerText).setFontWeight('bold');
  sheet.getRange('A2:D3').merge().setBackground(TEMPLATE_COLORS.banner).setWrap(true);

  sheet.getRange('A4:D4').setValues([['Key', 'Example value', 'Unit', 'What the template uses it for']]);
  styleHeader_(sheet.getRange('A4:D4'));
  sheet.getRange('A5:D9').setValues([
    ['shopee_commission_pct', EXAMPLE_FEES.shopeeCommissionPct, 'percent', 'EXAMPLE commission on line sales for rows whose platform is Shopee.'],
    ['shopee_transaction_pct', EXAMPLE_FEES.shopeeTransactionPct, 'percent', 'EXAMPLE transaction fee on (line sales − seller voucher) for Shopee.'],
    ['tiktok_commission_pct', EXAMPLE_FEES.tiktokCommissionPct, 'percent', 'EXAMPLE commission on line sales for rows whose platform is TikTok Shop.'],
    ['tiktok_transaction_pct', EXAMPLE_FEES.tiktokTransactionPct, 'percent', 'EXAMPLE transaction fee on (line sales − seller voucher) for TikTok Shop.'],
    ['default_shipping_rm', EXAMPLE_FEES.defaultShippingRm, 'RM', 'EXAMPLE seller shipping used when an order leaves the shipping cell blank.'],
  ]);
  sheet.getRange('B5:B9').setBackground(TEMPLATE_COLORS.input);
  sheet.getRange('B5:B8').setNumberFormat('0.0');
  sheet.getRange('B9').setNumberFormat('#,##0.00');

  sheet.getRange('A11').setValue('How one counted row is calculated').setFontWeight('bold');
  sheet.getRange('A12').setValue('Commission = line sales × that platform’s commission percent.');
  sheet.getRange('A13').setValue('Transaction fee = (line sales − seller voucher) × that platform’s transaction percent.');
  sheet.getRange('A14').setValue('Shipping = the shipping cell, or the default above when the cell is blank.');
  sheet.getRange('A15').setValue('Cost of goods = quantity × cost price on the Products tab. A missing SKU counts as zero, which overstates profit.');
  sheet.getRange('A16').setValue('Net profit = line sales − seller voucher − commission − transaction fee − shipping − cost of goods.');
  sheet.getRange('A17').setValue('Cancelled, refunded and unpaid rows are excluded. A blank status is still counted.');
  sheet.getRange('A12:A17').setWrap(true);
  sheet.setColumnWidth(1, 280);
  sheet.setColumnWidth(2, 140);
  sheet.setColumnWidth(3, 90);
  sheet.setColumnWidth(4, 520);
  sheet.setRowHeight(2, 48);
  sheet.getRange('A1:D17').setFontFamily('Arial');
}

function buildOrders_(ss) {
  var sheet = getOrCreateSheet_(ss, 'Orders');
  sheet.setTabColor('#245c7a');
  var headers = [
    'Order ID', 'Date', 'Platform', 'SKU', 'Product', 'Qty',
    'Line sales (RM)', 'Seller voucher (RM)', 'Seller shipping (RM)', 'Status',
    'Counted', 'Commission (RM)', 'Transaction fee (RM)', 'Shipping used (RM)',
    'Cost of goods (RM)', 'Net profit (RM)', 'Margin', 'Month',
  ];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  styleHeader_(sheet.getRange(1, 1, 1, headers.length));
  sheet.setFrozenRows(1);
  sheet.getRange('A1').setNote('Paste or import into columns A–J only. Columns K–R are calculated. A blank shipping cell uses the default on Fees.');
  sheet.setColumnWidth(1, 110);
  sheet.setColumnWidth(2, 110);
  sheet.setColumnWidth(5, 180);
  for (var column = 6; column <= 16; column += 1) sheet.setColumnWidth(column, 130);
  sheet.getRange('A1:R1').setFontFamily('Arial');
  return sheet;
}

/**
 * Writes the calculated columns. Safe to call again after an import: the
 * formulas are reset, imported values in A–J are not.
 */
function fillOrderFormulas_(sheet, rows) {
  ensureSheetRows_(sheet, rows + 1);
  sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (protection) {
    protection.remove();
  });
  var formulas = [
    [11, '=IF(A2="","",IF(OR(LOWER(TRIM(J2&""))="cancelled",LOWER(TRIM(J2&""))="canceled",LOWER(TRIM(J2&""))="refunded",LOWER(TRIM(J2&""))="unpaid"),"no","yes"))'],
    [12, '=IF(OR(A2="",K2<>"yes"),"",IF(C2="Shopee",ROUND(G2*Fees_ShopeeCommission/100,2),IF(C2="TikTok Shop",ROUND(G2*Fees_TikTokCommission/100,2),0)))'],
    [13, '=IF(OR(A2="",K2<>"yes"),"",IF(C2="Shopee",ROUND(MAX(0,N(G2)-N(H2))*Fees_ShopeeTransaction/100,2),IF(C2="TikTok Shop",ROUND(MAX(0,N(G2)-N(H2))*Fees_TikTokTransaction/100,2),0)))'],
    [14, '=IF(OR(A2="",K2<>"yes"),"",ROUND(IF(I2="",Fees_DefaultShipping,I2),2))'],
    [15, '=IF(OR(A2="",K2<>"yes"),"",IFERROR(ROUND(N(F2)*VLOOKUP(D2,Products!A:C,3,FALSE),2),0))'],
    [16, '=IF(OR(A2="",K2<>"yes"),"",ROUND(N(G2)-N(H2)-N(L2)-N(M2)-N(N2)-N(O2),2))'],
    [17, '=IF(OR(A2="",K2<>"yes",N(G2)=0),"",P2/G2)'],
    [18, '=IF(B2="","",IF(ISNUMBER(B2),TEXT(B2,"yyyy-mm"),IF(LEN(B2&"")>=7,LEFT(B2&"",7),"")))'],
  ];
  formulas.forEach(function (pair) {
    sheet.getRange(2, pair[0]).setFormula(pair[1]);
    if (rows > 1) sheet.getRange(2, pair[0]).copyTo(sheet.getRange(3, pair[0], rows - 1, 1));
  });
  sheet.getRange(2, 6, rows, 4).setNumberFormat('#,##0.00');
  sheet.getRange(2, 12, rows, 5).setNumberFormat('#,##0.00');
  sheet.getRange(2, 17, rows, 1).setNumberFormat('0.0%');
  sheet.getRange(2, 1, rows, 10).setBackground('#ffffff');
  sheet.getRange(2, 11, rows, 8).setBackground(TEMPLATE_COLORS.calculated);
  var protection = sheet.getRange(2, 11, rows, 8).protect().setDescription('Calculated profit columns');
  protection.setWarningOnly(true);
  var missingCost = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND($A2<>"",$K2="yes",$O2=0)')
    .setBackground('#f8e6c8')
    .setRanges([sheet.getRange(2, 1, rows, 18)])
    .build();
  sheet.setConditionalFormatRules([missingCost]);
}

function buildDashboard_(ss) {
  var sheet = getOrCreateSheet_(ss, 'Dashboard');
  sheet.setTabColor('#1f4e4a');
  sheet.setHiddenGridlines(true);
  sheet.getRange('A1').setFormula('=' + labelFormula_('dash_title').slice(1) + '&" — "&Settings!B3');
  sheet.getRange('A2').setFormula(labelFormula_('refreshed') + '&": "&IF(Settings!B7="","—",TEXT(Settings!B7,"yyyy-mm-dd hh:mm"))');
  sheet.getRange('A3').setFormula(labelFormula_('example_note'));
  sheet.getRange('A1').setFontSize(16).setFontColor(TEMPLATE_COLORS.title).setFontWeight('bold');
  sheet.getRange('A3').setFontColor('#6b5420');

  sheet.getRange('A5').setFormula(labelFormula_('metric'));
  sheet.getRange('B5').setFormula(labelFormula_('shopee'));
  sheet.getRange('C5').setFormula(labelFormula_('tiktok'));
  sheet.getRange('D5').setFormula(labelFormula_('all'));
  styleHeader_(sheet.getRange('A5:D5'));

  var metricKeys = ['orders', 'line_sales', 'voucher', 'commission', 'txn_fee', 'shipping', 'cogs', 'net_profit', 'margin'];
  metricKeys.forEach(function (key, offset) {
    sheet.getRange(6 + offset, 1).setFormula(labelFormula_(key));
  });

  sheet.getRange('B6').setFormula('=COUNTIFS(Orders!C:C,"Shopee",Orders!K:K,"yes")');
  sheet.getRange('C6').setFormula('=COUNTIFS(Orders!C:C,"TikTok Shop",Orders!K:K,"yes")');
  sheet.getRange('D6').setFormula('=COUNTIFS(Orders!K:K,"yes")');

  var sumColumns = ['G', 'H', 'L', 'M', 'N', 'O', 'P'];
  sumColumns.forEach(function (column, offset) {
    var row = 7 + offset;
    sheet.getRange(row, 2).setFormula('=SUMIFS(Orders!' + column + ':' + column + ',Orders!C:C,"Shopee",Orders!K:K,"yes")');
    sheet.getRange(row, 3).setFormula('=SUMIFS(Orders!' + column + ':' + column + ',Orders!C:C,"TikTok Shop",Orders!K:K,"yes")');
    sheet.getRange(row, 4).setFormula('=SUMIFS(Orders!' + column + ':' + column + ',Orders!K:K,"yes")');
  });
  sheet.getRange('B14').setFormula('=IF(B7=0,"",B13/B7)');
  sheet.getRange('C14').setFormula('=IF(C7=0,"",C13/C7)');
  sheet.getRange('D14').setFormula('=IF(D7=0,"",D13/D7)');
  sheet.getRange('B7:D13').setNumberFormat('"RM "#,##0.00');
  sheet.getRange('B14:D14').setNumberFormat('0.0%');
  sheet.getRange('A6:A14').setFontWeight('bold');

  sheet.getRange('A16').setFormula(labelFormula_('sku_title')).setFontSize(14).setFontWeight('bold');
  ['sku', 'product', 'units', 'line_sales', 'net_profit', 'margin', 'warning'].forEach(function (key, index) {
    sheet.getRange(17, 1 + index).setFormula(labelFormula_(key));
  });
  styleHeader_(sheet.getRange('A17:G17'));

  for (var i = 0; i < 30; i += 1) {
    var row = 18 + i;
    var productRow = 2 + i;
    sheet.getRange(row, 1).setFormula('=IF(Products!A' + productRow + '="","",Products!A' + productRow + ')');
    sheet.getRange(row, 2).setFormula('=IF(A' + row + '="","",Products!B' + productRow + ')');
    sheet.getRange(row, 3).setFormula('=IF(A' + row + '="","",SUMIFS(Orders!F:F,Orders!D:D,A' + row + ',Orders!K:K,"yes"))');
    sheet.getRange(row, 4).setFormula('=IF(A' + row + '="","",SUMIFS(Orders!G:G,Orders!D:D,A' + row + ',Orders!K:K,"yes"))');
    sheet.getRange(row, 5).setFormula('=IF(A' + row + '="","",SUMIFS(Orders!P:P,Orders!D:D,A' + row + ',Orders!K:K,"yes"))');
    sheet.getRange(row, 6).setFormula('=IF(OR(A' + row + '="",D' + row + '=0),"",E' + row + '/D' + row + ')');
    sheet.getRange(row, 7).setFormula('=IF(OR(A' + row + '="",F' + row + '=""),"",IF(F' + row + '<Settings!$B$4/100,VLOOKUP("low",ActiveLabels,4,FALSE),""))');
  }
  sheet.getRange('D18:E47').setNumberFormat('"RM "#,##0.00');
  sheet.getRange('F18:F47').setNumberFormat('0.0%');

  var lowMargin = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND($G18<>"",$G18<>0)')
    .setBackground('#f8e6c8')
    .setRanges([sheet.getRange('A18:G47')])
    .build();
  sheet.setConditionalFormatRules([lowMargin]);

  sheet.setColumnWidth(1, 180);
  sheet.setColumnWidth(2, 180);
  sheet.setColumnWidths(3, 5, 130);
  sheet.getRange('A1:G47').setFontFamily('Arial');
  sheet.setFrozenRows(5);
}

function buildMonthly_(ss) {
  var sheet = getOrCreateSheet_(ss, 'Monthly summary');
  sheet.setTabColor('#245c7a');
  sheet.setHiddenGridlines(true);
  sheet.getRange('A1').setFormula(labelFormula_('monthly_title')).setFontSize(16).setFontWeight('bold').setFontColor(TEMPLATE_COLORS.title);
  sheet.getRange('A2').setFormula(labelFormula_('platform_filter') + '&": "&Settings!B5');
  sheet.getRange('A3').setFormula(labelFormula_('example_note'));

  var headers = ['month', 'orders', 'line_sales', 'voucher', 'commission', 'txn_fee', 'shipping', 'cogs', 'net_profit', 'margin'];
  headers.forEach(function (key, index) {
    sheet.getRange(5, 1 + index).setFormula(labelFormula_(key));
  });
  styleHeader_(sheet.getRange('A5:J5'));

  sheet.getRange('A6').setFormula('=IFERROR(SORT(UNIQUE(FILTER(Orders!R2:R500,(Orders!K2:K500="yes")*(Orders!R2:R500<>"")))),"")');
  sheet.getRange('B6').setFormula(monthlyCount_());
  var sumMap = { C: 'G', D: 'H', E: 'L', F: 'M', G: 'N', H: 'O', I: 'P' };
  Object.keys(sumMap).forEach(function (dashboardColumn) {
    sheet.getRange(dashboardColumn + '6').setFormula(monthlySum_(sumMap[dashboardColumn]));
  });
  sheet.getRange('J6').setFormula('=IF(C6="","",MAP(C6#,I6#,LAMBDA(sales,profit,IF(sales=0,"",profit/sales))))');

  sheet.getRange('C6:I6').setNumberFormat('"RM "#,##0.00');
  sheet.getRange('J6').setNumberFormat('0.0%');
  sheet.setColumnWidth(1, 120);
  sheet.setColumnWidths(2, 9, 140);
  sheet.getRange('A1:J6').setFontFamily('Arial');
}

function monthlyCount_() {
  return '=IF(A6="","",MAP(A6#,LAMBDA(m,IF(Settings!$B$5="All",COUNTIFS(Orders!$R$2:$R$500,m,Orders!$K$2:$K$500,"yes"),COUNTIFS(Orders!$R$2:$R$500,m,Orders!$K$2:$K$500,"yes",Orders!$C$2:$C$500,Settings!$B$5)))))';
}

function monthlySum_(ordersColumn) {
  return '=IF(A6="","",MAP(A6#,LAMBDA(m,IF(Settings!$B$5="All",SUMIFS(Orders!$' + ordersColumn + '$2:$' + ordersColumn + '$500,Orders!$R$2:$R$500,m,Orders!$K$2:$K$500,"yes"),SUMIFS(Orders!$' + ordersColumn + '$2:$' + ordersColumn + '$500,Orders!$R$2:$R$500,m,Orders!$K$2:$K$500,"yes",Orders!$C$2:$C$500,Settings!$B$5)))))';
}
