/**
 * The dashboard is formula-driven, so "refresh" does not rewrite numbers.
 * It recalculates and stamps the time shown under the title. The language
 * toggle on Settings is live and does not need this menu.
 */

function refreshDashboard() {
  var ss = SpreadsheetApp.getActive();
  var settings = ss.getSheetByName('Settings');
  var dashboard = ss.getSheetByName('Dashboard');
  if (!settings || !dashboard) {
    SpreadsheetApp.getUi().alert('Build the workbook from the Profit Tracker menu first.');
    return;
  }
  SpreadsheetApp.flush();
  settings.getRange('B7').setValue(new Date());
  ss.toast('Dashboard refreshed.');
}
