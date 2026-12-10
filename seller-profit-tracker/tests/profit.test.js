const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

function loadGs(name) {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', name), 'utf8'), sandbox, { filename: name });
  return sandbox;
}

const profit = loadGs('Profit.gs');
const sample = loadGs('SampleData.gs');

const COSTS = {
  'RK-CANDLE-01': 9.5,
  'RK-TOWEL-02': 7,
  'RK-MUG-03': 8.2,
  'RK-BASKET-04': 14,
  'RK-SOAP-05': 6.4,
  'RK-TRAY-06': 11.5,
};

test('every Apps Script file parses', function () {
  fs.readdirSync(path.join(ROOT, 'src')).filter(function (name) { return name.endsWith('.gs'); }).forEach(function (name) {
    const tmp = path.join(ROOT, 'tests', '.tmp-' + name + '.js');
    fs.writeFileSync(tmp, fs.readFileSync(path.join(ROOT, 'src', name)));
    const checked = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
    fs.unlinkSync(tmp);
    assert.equal(checked.status, 0, name + '\n' + checked.stderr);
  });
});

test('the candle example matches the documented sen rounding', function () {
  const result = profit.computeLineProfit({
    platform: 'Shopee',
    qty: 2,
    lineSales: 58,
    voucher: 0,
    shipping: 5.2,
    status: 'completed',
  }, profit.EXAMPLE_FEES, 9.5);
  assert.equal(result.counted, true);
  assert.equal(result.commission, 4.93);
  assert.equal(result.transactionFee, 1.45);
  assert.equal(result.shippingUsed, 5.2);
  assert.equal(result.cogs, 19);
  assert.equal(result.netProfit, 27.42);
});

test('a blank shipping cell uses the example default', function () {
  const result = profit.computeLineProfit({
    platform: 'TikTok Shop',
    qty: 1,
    lineSales: 32,
    voucher: 5,
    shipping: '',
    status: 'completed',
  }, profit.EXAMPLE_FEES, 8.2);
  assert.equal(result.shippingUsed, 4.9);
  assert.equal(result.commission, 2.24);
  assert.equal(result.transactionFee, 0.54);
  assert.equal(result.netProfit, 11.12);
});

test('cancelled, refunded and unpaid rows contribute nothing', function () {
  ['cancelled', 'canceled', 'refunded', 'unpaid', 'Cancelled'].forEach(function (status) {
    const result = profit.computeLineProfit({
      platform: 'Shopee', qty: 1, lineSales: 40, voucher: 0, shipping: 4, status: status,
    }, profit.EXAMPLE_FEES, 10);
    assert.equal(result.counted, false);
    assert.equal(result.netProfit, 0);
  });
});

test('a missing SKU does not invent a cost', function () {
  const result = profit.computeLineProfit({
    platform: 'Shopee', qty: 1, lineSales: 20, voucher: 0, shipping: 4, status: 'completed',
  }, profit.EXAMPLE_FEES, null);
  assert.equal(result.cogs, 0);
  assert.equal(result.netProfit, 13.8);
});

test('sample CSV matches the script and the counted rows add up', function () {
  const file = fs.readFileSync(path.join(ROOT, 'sample-data', 'orders-sample.csv'), 'utf8');
  assert.equal(sample.sampleOrdersCsv().trim(), file.trim());
  const parsed = profit.parseCsv(file);
  const records = profit.mapCsvRecords(parsed, 'Normalised');
  assert.equal(records.length, 15);
  const counted = records.filter(function (record) {
    return profit.computeLineProfit(record, profit.EXAMPLE_FEES, COSTS[record.sku] == null ? null : COSTS[record.sku]).counted;
  });
  assert.equal(counted.length, 12);
  const total = profit.money(counted.reduce(function (sum, record) {
    const cost = Object.prototype.hasOwnProperty.call(COSTS, record.sku) ? COSTS[record.sku] : null;
    return sum + profit.computeLineProfit(record, profit.EXAMPLE_FEES, cost).netProfit;
  }, 0));
  assert.equal(records[0].orderId, 'RK-1001');
  assert.equal(records[1].shipping, '');
  assert.equal(total, 250.64);
});

test('Shopee-style headers map, including a quoted comma and a cancelled row', function () {
  const parsed = profit.parseCsv(fs.readFileSync(path.join(ROOT, 'sample-data', 'shopee-style-export.csv'), 'utf8'));
  const records = profit.mapCsvRecords(parsed, 'Shopee');
  assert.equal(records[0].date, '2026-12-01');
  assert.equal(records[0].sku, 'RK-CANDLE-01');
  assert.equal(records[0].platform, 'Shopee');
  assert.equal(records[0].lineSales, 29);
  assert.equal(records[0].status, 'completed');
  assert.equal(records[1].productName, 'Stoneware Mug, blue');
  assert.equal(records[1].status, 'cancelled');
  assert.equal(records[1].qty, 2);
});

test('TikTok-style headers use day/month/year and the chosen platform', function () {
  const parsed = profit.parseCsv(fs.readFileSync(path.join(ROOT, 'sample-data', 'tiktok-style-export.csv'), 'utf8'));
  const records = profit.mapCsvRecords(parsed, 'TikTok Shop');
  assert.equal(records[0].date, '2026-12-02');
  assert.equal(records[0].platform, 'TikTok Shop');
  assert.equal(records[0].sku, 'RK-SOAP-05');
  assert.equal(records[0].status, 'delivered');
  assert.equal(profit.isCountedStatus(records[0].status), true);
});

test('a BOM and a missing amount are reported clearly', function () {
  const parsed = profit.parseCsv('\uFEFForder_id,sku,line_sales\nRK-1,RK-MUG-03,10\n');
  assert.equal(profit.mapCsvRecords(parsed, 'Shopee')[0].platform, 'Shopee');
  assert.throws(function () {
    profit.mapCsvRecords(profit.parseCsv('order id,sku\nA,B\n'), 'Shopee');
  }, /lineSales/);
});

test('the sheet formulas use the same steps as computeLineProfit', function () {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'Build.gs'), 'utf8');
  assert.match(source, /EXAMPLE DEFAULTS — NOT OFFICIAL RATES/);
  assert.match(source, /Fees_ShopeeCommission\/100/);
  assert.match(source, /Fees_TikTokTransaction\/100/);
  assert.match(source, /Fees_DefaultShipping/);
  assert.match(source, /ROUND\(N\(G2\)-N\(H2\)-N\(L2\)-N\(M2\)-N\(N2\)-N\(O2\),2\)/);
  assert.match(source, /"cancelled"/);
  assert.match(source, /EXAMPLE_FEES/);
});

test('portfolio write-up is 80 to 120 words', function () {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const match = readme.match(/## Portfolio write-up\n\n([\s\S]*?)\n## /);
  assert.ok(match, 'Portfolio write-up section missing');
  const words = match[1].trim().split(/\s+/).filter(Boolean);
  assert.ok(words.length >= 80 && words.length <= 120, 'word count ' + words.length);
});
