/**
 * CSV import for the Profit Tracker menu.
 *
 * The browser reads the file and sends the text here, so the script does not
 * need Drive access. Columns A–J are replaced. Columns K–R are formulas and
 * are left in place, then extended if the file is longer than the template.
 */

var ORDER_FORMULA_ROWS = 200;

function showImportDialog() {
  var html = HtmlService.createHtmlOutputFromFile('ImportDialog')
    .setWidth(460)
    .setHeight(320);
  SpreadsheetApp.getUi().showModalDialog(html, 'Import order CSV');
}

function loadSampleOrders() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.alert(
    'Load sample orders',
    'This replaces the Orders tab with fictional orders for Rumah Kecil Studio. Continue?',
    ui.ButtonSet.OK_CANCEL
  );
  if (answer !== ui.Button.OK) return;
  var count = importCsvText(sampleOrdersCsv(), 'Normalised');
  ui.alert('Loaded ' + count + ' sample orders.');
}

/**
 * Called from the dialog and from Load sample orders.
 * platformChoice is "Normalised", "Shopee" or "TikTok Shop".
 * Returns the number of rows written.
 */
function importCsvText(csvText, platformChoice) {
  var records = mapCsvRecords(parseCsv(csvText), platformChoice || 'Normalised');
  var ss = SpreadsheetApp.getActive();
  var sheet = ss.getSheetByName('Orders');
  if (!sheet) {
    throw new Error('Build the workbook from the Profit Tracker menu first.');
  }

  var needed = Math.max(ORDER_FORMULA_ROWS, records.length + 5);
  ensureSheetRows_(sheet, needed + 1);
  var last = Math.max(sheet.getLastRow(), 2);
  sheet.getRange(2, 1, last - 1, 10).clearContent();

  if (records.length) {
    var values = records.map(function (record) {
      return [
        record.orderId,
        record.date,
        record.platform,
        record.sku,
        record.productName,
        record.qty,
        record.lineSales,
        record.voucher,
        record.shipping === '' ? '' : record.shipping,
        record.status,
      ];
    });
    sheet.getRange(2, 1, values.length, 10).setValues(values);
  }

  fillOrderFormulas_(sheet, needed);
  return records.length;
}

function ensureSheetRows_(sheet, rows) {
  var extra = rows - sheet.getMaxRows();
  if (extra > 0) sheet.insertRowsAfter(sheet.getMaxRows(), extra);
}
