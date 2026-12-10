/**
 * Replay a saved webhook payload through the same functions n8n will run.
 * No network. Usage:
 *   node scripts/simulate.js samples/order-ms.json
 *   node scripts/simulate.js samples/verify-query.json
 */

const fs = require('fs');
const path = require('path');
const logic = require('../lib/bot-logic');

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/simulate.js <payload.json>');
  process.exit(1);
}

const payload = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));

if (payload['hub.mode'] || payload.hub) {
  const token = process.env.WHATSAPP_VERIFY_TOKEN || 'replace-with-a-verify-token-you-invent';
  console.log(JSON.stringify(logic.checkVerify(payload, token), null, 2));
  process.exit(0);
}

const decision = logic.handleIncoming(payload, {
  nowIso: '2026-12-10T03:00:00.000Z',
  ownerWa: process.env.OWNER_WHATSAPP_E164 || '60000000000',
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || 'PHONE_NUMBER_ID',
  graphVersion: process.env.WHATSAPP_GRAPH_VERSION || 'v27.0',
  openAiModel: process.env.OPENAI_MODEL || 'replace-with-your-model',
  openAiBaseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1/chat/completions',
});

console.log('Intent: ' + decision.intent + '  Language: ' + decision.language);
console.log('--- reply ---');
console.log(decision.reply || '(no customer reply)');
if (decision.intent === 'order') {
  console.log('--- sheet ---');
  console.log(decision.items);
  console.log('Total RM ' + decision.total_rm);
}
