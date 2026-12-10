/**
 * Kedai Runcit Pak Ali — WhatsApp routing.
 *
 * This file is the source of truth. scripts/build-workflow.js copies it into
 * the n8n Code nodes so the imported workflow does not depend on this folder.
 * Keep the behaviour here, then rebuild the workflow JSON.
 *
 * Money is rounded to the nearest sen on each line and again on the total,
 * which is the same rule a cashier would use. Quantities are whole packs the
 * customer typed next to the product ("2 rice", "米 x2"), capped at 99 so a
 * postcode or a year cannot become a quantity.
 */

const LOGIC_VERSION = '1';

const CATALOG = require('../data/catalog.json');

const HOURS_RE = /opening hours|what time|business hours|\bopen\b|\bclose\b|\bbuka\b|\btutup\b|waktu|operasi|营业|开门|几点|营业时间/;
const LOCATION_RE = /where\b|address|location|\blokasi\b|\balamat\b|di mana|dimana|地址|在哪|怎么去/;
const PRICE_RE = /price list|prices|\bprice\b|how much|\bmenu\b|\bharga\b|\bberapa\b|senarai|价格|多少钱|价目|价钱|菜单/;
const BUY_RE = /\b(order|buy|beli)\b|\bnak\b|\bmahu\b|\bi want\b|我要|想买|订购/;
const GREETING_RE = /^(hi|hello|hey|hai|helo|你好|您好|嗨|help|bantuan)(\b|!|\s|$)/i;

const BM_WORDS = [
  'saya', 'nak', 'mahu', 'boleh', 'berapa', 'harga', 'kedai', 'lokasi',
  'alamat', 'buka', 'tutup', 'pagi', 'malam', 'senarai', 'terima kasih',
  'esok', 'barang', 'pesanan', 'sila', 'tidak', 'bila', 'di mana', 'dimana',
  'minggu', 'hari',
];

/**
 * WhatsApp sends the business payload at the top level. n8n's Webhook node
 * wraps that payload as { headers, params, query, body }. Accept both.
 */
function unwrapWhatsapp(payload) {
  if (!payload || typeof payload !== 'object') return null;
  if (payload.body && typeof payload.body === 'object' && (payload.body.entry || payload.body.object)) {
    return payload.body;
  }
  return payload;
}

function extractInbound(body) {
  const value = body && body.entry && body.entry[0]
    && body.entry[0].changes && body.entry[0].changes[0]
    && body.entry[0].changes[0].value;
  if (!value) return { kind: 'empty' };
  const message = value.messages && value.messages[0];
  if (!message) return { kind: 'status' };
  const contact = (value.contacts && value.contacts[0]) || {};
  const profile = contact.profile || {};
  return {
    kind: 'message',
    type: message.type || '',
    text: message.type === 'text' && message.text ? String(message.text.body || '') : '',
    waId: String(message.from || ''),
    name: String(profile.name || ''),
  };
}

function detectLanguage(text) {
  if (/[\u3400-\u9fff]/.test(text)) return 'zh';
  const lowered = String(text || '').toLowerCase();
  for (let i = 0; i < BM_WORDS.length; i += 1) {
    const word = BM_WORDS[i];
    if (word.indexOf(' ') >= 0) {
      if (lowered.indexOf(word) >= 0) return 'ms';
      continue;
    }
    const re = new RegExp('(^|[^a-z])' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z]|$)', 'i');
    if (re.test(lowered)) return 'ms';
  }
  return 'en';
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function aliasIndex(text, alias) {
  if (/[\u3400-\u9fff]/.test(alias)) {
    return text.indexOf(alias);
  }
  const re = new RegExp('(^|[^a-z0-9])(' + escapeRegExp(alias) + ')([^a-z0-9]|$)', 'i');
  const match = re.exec(text);
  if (!match) return -1;
  return match.index + match[1].length;
}

function qtyNear(text, index, aliasLength) {
  const before = text.slice(Math.max(0, index - 12), index);
  const befores = before.match(/\d+/g);
  if (befores && befores.length) {
    const n = parseInt(befores[befores.length - 1], 10);
    if (n >= 1 && n <= 99) return n;
  }
  const after = text.slice(index + aliasLength, index + aliasLength + 8);
  const times = after.match(/^\s*[x×]\s*(\d{1,2})\b/i);
  if (times) {
    const n = parseInt(times[1], 10);
    if (n >= 1 && n <= 99) return n;
  }
  return null;
}

function money(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

function formatRm(amount) {
  return 'RM ' + money(amount).toFixed(2);
}

/**
 * One hit per SKU: the longest alias wins, so "minyak masak" beats "minyak"
 * and "air mineral" is not confused with a shorter token. The number written
 * immediately before the product, or "x2" immediately after it, is the quantity.
 */
function parseOrder(text) {
  const source = String(text || '');
  const hits = [];
  CATALOG.products.forEach(function (product) {
    let best = null;
    product.aliases.forEach(function (alias) {
      const index = aliasIndex(source, alias);
      if (index < 0) return;
      const candidate = {
        product: product,
        alias: alias,
        index: index,
        qty: qtyNear(source, index, alias.length),
      };
      if (!best || alias.length > best.alias.length || (alias.length === best.alias.length && index < best.index)) {
        best = candidate;
      }
    });
    if (best) hits.push(best);
  });
  hits.sort(function (a, b) { return a.index - b.index; });
  return hits.map(function (hit) {
    const qty = hit.qty || 1;
    return {
      sku: hit.product.sku,
      qty: qty,
      qtyExplicit: hit.qty != null,
      unitPrice: hit.product.price,
      name: hit.product.name,
      lineTotal: money(hit.product.price * qty),
    };
  });
}

function detectFaqTopic(text) {
  const source = String(text || '').trim();
  const lowered = source.toLowerCase();
  if (HOURS_RE.test(lowered) || HOURS_RE.test(source)) return 'hours';
  if (LOCATION_RE.test(lowered) || LOCATION_RE.test(source)) return 'location';
  if (PRICE_RE.test(lowered) || PRICE_RE.test(source)) return 'prices';
  if (GREETING_RE.test(source)) return 'help';
  return null;
}

function isBuying(text) {
  const source = String(text || '');
  return BUY_RE.test(source) || BUY_RE.test(source.toLowerCase());
}

function classify(text) {
  const items = parseOrder(text);
  const topic = detectFaqTopic(text);
  const buying = isBuying(text);
  if (topic && !(buying && items.length)) {
    return { intent: 'faq', topic: topic, items: items };
  }
  const explicit = items.filter(function (item) { return item.qtyExplicit; });
  if (items.length && (buying || explicit.length)) {
    return { intent: 'order', topic: null, items: items };
  }
  if (items.length === 1 && !buying) {
    return { intent: 'faq', topic: 'prices', items: items };
  }
  return { intent: 'ai', topic: null, items: [] };
}

function productLine(item, language) {
  const name = item.name[language] || item.name.en;
  return item.qty + ' x ' + name + ' — ' + formatRm(item.lineTotal);
}

function priceList(language, onlyItems) {
  const rows = (onlyItems && onlyItems.length ? onlyItems : CATALOG.products.map(function (product) {
    return { qty: 1, name: product.name, unitPrice: product.price, lineTotal: product.price, sku: product.sku };
  })).map(function (item) {
    const name = item.name[language] || item.name.en;
    const price = item.unitPrice != null ? item.unitPrice : item.lineTotal;
    return '- ' + name + ' — ' + formatRm(price);
  });
  return rows.join('\n');
}

function replyFor(language, topic, items) {
  const shop = CATALOG.shop;
  const highlighted = (items || []).filter(function (item) { return item && item.name; });
  if (language === 'ms') {
    if (topic === 'hours') {
      return shop.name + ' buka ' + shop.hours.ms + '.\n\nHantar "menu" untuk senarai harga, atau pesanan seperti "2 beras dan 1 minyak masak".';
    }
    if (topic === 'location') {
      return shop.name + '\n' + shop.address + '\n\nWaktu operasi: ' + shop.hours.ms + '.';
    }
    if (topic === 'prices') {
      const lead = highlighted.length
        ? 'Harga yang anda tanya:\n' + priceList('ms', highlighted) + '\n\nSenarai penuh:\n'
        : 'Senarai harga ' + shop.name + ':\n';
      return lead + priceList('ms') + '\n\nUntuk pesan, hantar kuantiti dan barang. Contoh: "2 beras dan 1 minyak masak".';
    }
    return 'Hai, ini ' + shop.name + '. Tanya waktu operasi, alamat, atau senarai harga. Untuk pesan, hantar contoh: "2 beras dan 1 minyak masak".';
  }
  if (language === 'zh') {
    if (topic === 'hours') {
      return shop.name + ' 的营业时间是' + shop.hours.zh + '。\n\n发送“菜单”查看价目，或发送订单，例如“2包米和1瓶食油”。';
    }
    if (topic === 'location') {
      return shop.name + '\n地址：' + shop.address + '\n营业时间：' + shop.hours.zh + '。';
    }
    if (topic === 'prices') {
      const lead = highlighted.length
        ? '您询问的价格：\n' + priceList('zh', highlighted) + '\n\n全部价目：\n'
        : shop.name + ' 价目表：\n';
      return lead + priceList('zh') + '\n\n下单请发送数量和商品，例如“2包米和1瓶食油”。';
    }
    return '您好，这里是 ' + shop.name + '。可以询问营业时间、地址或价目，也可以这样下单：“2包米和1瓶食油”。';
  }
  if (topic === 'hours') {
    return shop.name + ' is open ' + shop.hours.en + '.\n\nReply "menu" for the price list, or send an order like "2 rice and 1 cooking oil".';
  }
  if (topic === 'location') {
    return shop.name + '\n' + shop.address + '\n\nOpening hours: ' + shop.hours.en + '.';
  }
  if (topic === 'prices') {
    const lead = highlighted.length
      ? 'Price you asked about:\n' + priceList('en', highlighted) + '\n\nFull price list:\n'
      : 'Price list for ' + shop.name + ':\n';
    return lead + priceList('en') + '\n\nTo order, send a quantity and the product. Example: "2 rice and 1 cooking oil".';
  }
  return 'Hi, this is ' + shop.name + '. Ask for opening hours, the address, or the price list. To order, send something like "2 rice and 1 cooking oil".';
}

function nonTextReply() {
  return 'Please send a text message.\nSila hantar mesej teks.\n请发送文字消息。';
}

function fallbackReply(language) {
  if (language === 'ms') {
    return 'Saya boleh bantu dengan waktu operasi, alamat kedai, senarai harga, dan pesanan ringkas. Sila cuba salah satu, atau hantar "menu".';
  }
  if (language === 'zh') {
    return '我可以回答营业时间、地址和价目，也可以帮您下简单的订单。请换个说法，或发送“菜单”。';
  }
  return 'I can help with opening hours, the shop address, the price list, and simple orders. Please try one of those, or send "menu".';
}

function orderReply(language, items) {
  const lines = items.map(function (item) { return productLine(item, language); });
  const total = money(items.reduce(function (sum, item) { return sum + item.lineTotal; }, 0));
  if (language === 'ms') {
    return 'Pesanan diterima untuk ' + CATALOG.shop.name + ':\n' + lines.join('\n') + '\nJumlah: ' + formatRm(total) + '\nKami akan sahkan pesanan ini sebentar lagi. Terima kasih.';
  }
  if (language === 'zh') {
    return '已收到 ' + CATALOG.shop.name + ' 的订单：\n' + lines.join('\n') + '\n合计：' + formatRm(total) + '\n我们稍后向您确认。谢谢。';
  }
  return 'Order received for ' + CATALOG.shop.name + ':\n' + lines.join('\n') + '\nTotal: ' + formatRm(total) + '\nWe will confirm this order shortly. Thank you.';
}

function englishSummary(items) {
  return items.map(function (item) {
    return item.qty + ' x ' + item.name.en + ' @ ' + formatRm(item.unitPrice) + ' = ' + formatRm(item.lineTotal);
  }).join('; ');
}

function buildSystemPrompt() {
  const shop = CATALOG.shop;
  const lines = [
    'You are the WhatsApp assistant for ' + shop.name + ', a neighbourhood grocer in Kajang, Selangor, Malaysia.',
    'Answer only with the facts in this brief. If the answer is not here, say you will ask Pak Ali to confirm. Do not invent prices, hours, addresses, or stock.',
    'Reply in the same language the customer used: English, Bahasa Malaysia, or Mandarin. Keep the reply under 120 words.',
    'Shop: ' + shop.name,
    'Address: ' + shop.address,
    'Hours (English): ' + shop.hours.en,
    'Hours (Bahasa Malaysia): ' + shop.hours.ms,
    'Hours (Mandarin): ' + shop.hours.zh,
    'Price list:',
  ];
  CATALOG.products.forEach(function (product) {
    lines.push('- ' + product.name.en + ' / ' + product.name.ms + ' / ' + product.name.zh + ' — ' + formatRm(product.price));
  });
  lines.push('Simple orders are taken by a separate step. If the customer is trying to buy, ask them to send a quantity and a product, for example "2 rice and 1 cooking oil".');
  return lines.join('\n');
}

function buildTextMessage(to, body) {
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: String(to || ''),
    type: 'text',
    text: { preview_url: false, body: String(body || '') },
  };
}

function ownerText(decision) {
  return [
    'New WhatsApp order — ' + CATALOG.shop.name,
    'Customer: ' + (decision.customer_name || 'Unknown') + ' (' + decision.customer_wa + ')',
    'Language: ' + decision.language,
    decision.items,
    'Total: RM ' + decision.total_rm,
    'Message: ' + decision.raw_message,
  ].join('\n');
}

function emptyDecision(partial) {
  return Object.assign({
    intent: 'ignore',
    language: 'en',
    reply: '',
    waId: '',
    customer_name: '',
    customer_wa: '',
    raw_message: '',
    items: '',
    total_rm: '',
    timestamp: '',
    status: '',
    ownerReady: 'no',
    graphUrl: '',
    whatsappBody: null,
    ownerBody: null,
    llmUrl: '',
    llmBody: null,
    systemPrompt: '',
  }, partial || {});
}

/**
 * @param {object} payload WhatsApp Cloud API body, or an n8n webhook item.
 * @param {object} [options]
 * @param {string} [options.nowIso]
 * @param {string} [options.ownerWa] digits only, no plus sign
 * @param {string} [options.phoneNumberId]
 * @param {string} [options.graphVersion] Graph API version, default v27.0
 * @param {string} [options.openAiModel]
 * @param {string} [options.openAiBaseUrl]
 */
function handleIncoming(payload, options) {
  const opts = options || {};
  const nowIso = opts.nowIso || new Date().toISOString();
  const graphVersion = opts.graphVersion || 'v27.0';
  const phoneNumberId = opts.phoneNumberId || '';
  const graphUrl = 'https://graph.facebook.com/' + graphVersion + '/' + (phoneNumberId || 'PHONE_NUMBER_ID') + '/messages';
  const ownerWa = String(opts.ownerWa || '').replace(/[^\d]/g, '');
  const inbound = extractInbound(unwrapWhatsapp(payload));

  if (!inbound || inbound.kind !== 'message') {
    return emptyDecision({ timestamp: nowIso, graphUrl: graphUrl });
  }

  const base = {
    timestamp: nowIso,
    waId: inbound.waId,
    customer_name: inbound.name,
    customer_wa: inbound.waId,
    graphUrl: graphUrl,
    ownerReady: ownerWa ? 'yes' : 'no',
    status: 'new',
  };

  if (inbound.type !== 'text' || !String(inbound.text || '').trim()) {
    const reply = nonTextReply();
    return emptyDecision(Object.assign(base, {
      intent: 'faq',
      language: 'en',
      reply: reply,
      raw_message: '',
      whatsappBody: buildTextMessage(inbound.waId, reply),
    }));
  }

  const text = inbound.text.trim();
  const language = detectLanguage(text);
  const decision = classify(text);
  const systemPrompt = buildSystemPrompt();
  let reply = '';
  let summary = '';
  let total = '';

  if (decision.intent === 'order') {
    reply = orderReply(language, decision.items);
    summary = englishSummary(decision.items);
    total = money(decision.items.reduce(function (sum, item) { return sum + item.lineTotal; }, 0)).toFixed(2);
  } else if (decision.intent === 'faq') {
    reply = replyFor(language, decision.topic, decision.items);
  } else {
    reply = '';
  }

  const customerBody = reply ? buildTextMessage(inbound.waId, reply) : null;
  const ownerMessage = decision.intent === 'order'
    ? ownerText({
      customer_name: inbound.name,
      customer_wa: inbound.waId,
      language: language,
      items: summary,
      total_rm: total,
      raw_message: text,
    })
    : '';

  return emptyDecision(Object.assign(base, {
    intent: decision.intent,
    language: language,
    reply: reply,
    raw_message: text,
    items: summary,
    total_rm: total,
    whatsappBody: customerBody,
    ownerBody: ownerMessage ? buildTextMessage(ownerWa, ownerMessage) : null,
    llmUrl: opts.openAiBaseUrl || 'https://api.openai.com/v1/chat/completions',
    llmBody: {
      model: opts.openAiModel || 'replace-with-your-model',
      temperature: 0.2,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: text },
      ],
    },
    systemPrompt: systemPrompt,
    fallbackReply: fallbackReply(language),
  }));
}

/**
 * Meta's webhook verification is a GET with hub.mode, hub.verify_token and
 * hub.challenge. The response body must be the challenge, nothing else.
 * Query parsers sometimes leave the dots in the key ("hub.mode") and
 * sometimes nest them. Accept both.
 */
function checkVerify(query, expectedToken) {
  const q = query || {};
  const nested = q.hub && typeof q.hub === 'object' ? q.hub : {};
  const mode = q['hub.mode'] || nested.mode || '';
  const token = q['hub.verify_token'] || nested.verify_token || '';
  const challenge = q['hub.challenge'] || nested.challenge || '';
  const expected = String(expectedToken || '');
  const ok = mode === 'subscribe' && expected.length > 0 && String(token) === expected && String(challenge).length > 0;
  return {
    ok: ok ? 'yes' : 'no',
    challenge: ok ? String(challenge) : '',
  };
}

/**
 * Pull the assistant text out of an OpenAI-compatible chat completion.
 * Returns '' when the call failed or the shape is unexpected, so the
 * workflow can send the canned fallback instead of an empty bubble.
 */
function readLlmContent(httpJson) {
  if (!httpJson || typeof httpJson !== 'object') return '';
  if (httpJson.error) return '';
  const choice = httpJson.choices && httpJson.choices[0];
  const message = choice && choice.message;
  const content = message && message.content;
  if (typeof content !== 'string') return '';
  const trimmed = content.trim();
  if (!trimmed) return '';
  return trimmed.slice(0, 3500);
}

module.exports = {
  LOGIC_VERSION: LOGIC_VERSION,
  CATALOG: CATALOG,
  detectLanguage: detectLanguage,
  parseOrder: parseOrder,
  classify: classify,
  handleIncoming: handleIncoming,
  checkVerify: checkVerify,
  readLlmContent: readLlmContent,
  fallbackReply: fallbackReply,
  buildTextMessage: buildTextMessage,
  buildSystemPrompt: buildSystemPrompt,
  money: money,
  formatRm: formatRm,
};
