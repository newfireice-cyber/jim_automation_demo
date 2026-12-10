/**
 * Menu for the bound spreadsheet. Reload the sheet after the first clasp push
 * so onOpen runs and "Profit Tracker" appears.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Profit Tracker')
    .addItem('Build workbook', 'buildWorkbook')
    .addItem('Import order CSV…', 'showImportDialog')
    .addItem('Load sample orders', 'loadSampleOrders')
    .addSeparator()
    .addItem('Refresh dashboard', 'refreshDashboard')
    .addToUi();
}
