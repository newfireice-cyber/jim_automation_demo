const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const logic = require('../lib/bot-logic');

const ROOT = path.join(__dirname, '..');
const OPTIONS = {
  nowIso: '2026-12-10T03:00:00.000Z',
  ownerWa: '60000000000',
  phoneNumberId: 'PHONE_NUMBER_ID',
  graphVersion: 'v27.0',
  openAiModel: 'replace-with-your-model',
};

function load(name) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', name), 'utf8'));
}

function decide(name) {
  return logic.handleIncoming(load(name), OPTIONS);
}

test('English hours question stays on the FAQ path', function () {
  const result = decide('faq-hours-en.json');
  assert.equal(result.intent, 'faq');
  assert.equal(result.language, 'en');
  assert.match(result.reply, /8:00am/);
  assert.match(result.reply, /Kedai Runcit Pak Ali/);
  assert.equal(result.whatsappBody.to, '60000000011');
  assert.equal(result.whatsappBody.messaging_product, 'whatsapp');
});

test('Bahasa Malaysia location question uses the shop address', function () {
  const result = decide('faq-location-ms.json');
  assert.equal(result.intent, 'faq');
  assert.equal(result.language, 'ms');
  assert.match(result.reply, /Jalan Merdeka/);
  assert.match(result.reply, /pagi/);
});

test('Mandarin price-list question lists every product in Chinese', function () {
  const result = decide('faq-prices-zh.json');
  assert.equal(result.intent, 'faq');
  assert.equal(result.language, 'zh');
  assert.match(result.reply, /红毛丹牌米/);
  assert.match(result.reply, /食油/);
  assert.match(result.reply, /RM 28\.90/);
  assert.match(result.reply, /RM 16\.50/);
});

test('English order totals rice and cooking oil in sen', function () {
  const result = decide('order-en.json');
  assert.equal(result.intent, 'order');
  assert.equal(result.language, 'en');
  assert.equal(result.total_rm, '74.30');
  assert.match(result.reply, /2 x Rambutan Brand Rice 5kg — RM 57\.80/);
  assert.match(result.reply, /1 x Cooking Oil 2L — RM 16\.50/);
  assert.match(result.reply, /Total: RM 74\.30/);
  assert.equal(result.customer_name, 'John Tan');
  assert.equal(result.ownerReady, 'yes');
  assert.equal(result.ownerBody.to, '60000000000');
  assert.match(result.ownerBody.text.body, /New WhatsApp order/);
  assert.equal(result.status, 'new');
});

test('Bahasa Malaysia order uses BM product names', function () {
  const result = decide('order-ms.json');
  assert.equal(result.intent, 'order');
  assert.equal(result.language, 'ms');
  assert.equal(result.total_rm, '74.30');
  assert.match(result.reply, /Beras Cap Rambutan/);
  assert.match(result.reply, /Minyak Masak/);
  assert.match(result.reply, /Jumlah: RM 74\.30/);
  assert.match(result.items, /Rambutan Brand Rice/);
});

test('Mandarin order parses 包 and 瓶 quantities', function () {
  const result = decide('order-zh.json');
  assert.equal(result.intent, 'order');
  assert.equal(result.language, 'zh');
  assert.equal(result.total_rm, '74.30');
  assert.match(result.reply, /2 x 红毛丹牌米/);
  assert.match(result.reply, /1 x 食油/);
  assert.match(result.reply, /合计：RM 74\.30/);
});

test('a delivery status does not produce a customer reply', function () {
  const result = decide('status-delivered.json');
  assert.equal(result.intent, 'ignore');
  assert.equal(result.reply, '');
  assert.equal(result.whatsappBody, null);
});

test('an unknown question is handed to the LLM with the FAQ in the prompt', function () {
  const result = decide('unknown-en.json');
  assert.equal(result.intent, 'ai');
  assert.equal(result.language, 'en');
  assert.equal(result.reply, '');
  assert.equal(result.llmBody.messages[1].content, 'Do you sell fresh coconut on Sundays?');
  assert.match(result.systemPrompt, /Do not invent prices/);
  assert.match(result.systemPrompt, /RM 28\.90/);
  assert.match(result.systemPrompt, /Jalan Merdeka/);
  assert.equal(result.llmBody.model, 'replace-with-your-model');
});

test('a photo is answered with a short request for text', function () {
  const result = decide('image-message.json');
  assert.equal(result.intent, 'faq');
  assert.match(result.reply, /Sila hantar mesej teks/);
  assert.match(result.reply, /请发送文字消息/);
});

test('n8n wraps the WhatsApp body and the router still sees it', function () {
  const wrapped = { headers: {}, query: {}, body: load('faq-hours-en.json') };
  const result = logic.handleIncoming(wrapped, OPTIONS);
  assert.equal(result.intent, 'faq');
  assert.match(result.reply, /8:00am/);
});

test('verify accepts the matching token and echoes the challenge', function () {
  const query = load('verify-query.json');
  const ok = logic.checkVerify(query, 'replace-with-a-verify-token-you-invent');
  assert.deepEqual(ok, { ok: 'yes', challenge: '1234567890' });
  const wrong = logic.checkVerify(query, 'other-token');
  assert.equal(wrong.ok, 'no');
  assert.equal(wrong.challenge, '');
  const blank = logic.checkVerify(query, '');
  assert.equal(blank.ok, 'no');
});

test('verify also accepts a nested hub object', function () {
  const result = logic.checkVerify({
    hub: { mode: 'subscribe', verify_token: 'abc', challenge: '99' },
  }, 'abc');
  assert.equal(result.ok, 'yes');
  assert.equal(result.challenge, '99');
});

test('a price question about one product is not turned into an order', function () {
  const result = logic.handleIncoming({
    entry: [{ changes: [{ value: {
      contacts: [{ profile: { name: 'A' }, wa_id: '60000000011' }],
      messages: [{ from: '60000000011', type: 'text', text: { body: 'berapa harga beras?' } }],
    } }] }],
  }, OPTIONS);
  assert.equal(result.intent, 'faq');
  assert.equal(result.language, 'ms');
  assert.match(result.reply, /Beras Cap Rambutan/);
  assert.equal(result.total_rm, '');
});

test('the pack size inside a product name is not the quantity', function () {
  const items = logic.parseOrder('order Beras Cap Rambutan 5kg');
  assert.equal(items.length, 1);
  assert.equal(items[0].qty, 1);
  assert.equal(items[0].sku, 'RICE5');
});

test('LLM reader ignores errors and empty completions', function () {
  assert.equal(logic.readLlmContent({ error: { message: 'no' } }), '');
  assert.equal(logic.readLlmContent({ choices: [{ message: { content: '  Buka setiap hari.  ' } }] }), 'Buka setiap hari.');
  assert.equal(logic.readLlmContent(null), '');
});

test('catalog prices are the ones the bot quotes', function () {
  const rice = logic.CATALOG.products.find(function (product) { return product.sku === 'RICE5'; });
  assert.equal(rice.price, 28.9);
  assert.equal(logic.formatRm(rice.price), 'RM 28.90');
});
