/**
 * Builds the importable n8n workflow from lib/bot-logic.js.
 *
 * The Code nodes contain a copy of the library so a client can import one
 * JSON file. Run `node scripts/build-workflow.js` after changing the library
 * or data/catalog.json. The unit tests fail if the committed JSON is stale.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'workflow', 'kedai-pak-ali-whatsapp.json');

function loadLibrarySource() {
  const raw = fs.readFileSync(path.join(ROOT, 'lib', 'bot-logic.js'), 'utf8');
  const catalog = fs.readFileSync(path.join(ROOT, 'data', 'catalog.json'), 'utf8').trim();
  const withoutRequire = raw.replace(
    "const CATALOG = require('../data/catalog.json');",
    'const CATALOG = ' + catalog + ';'
  );
  const cut = withoutRequire.indexOf('module.exports');
  if (cut < 0) throw new Error('bot-logic.js is missing module.exports');
  return withoutRequire.slice(0, cut).trim() + '\n';
}

function codeNode(id, name, position, wrapper, notes) {
  return {
    parameters: {
      mode: 'runOnceForAllItems',
      language: 'javaScript',
      jsCode: loadLibrarySource() + '\n' + wrapper.trim() + '\n',
    },
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position: position,
    id: id,
    name: name,
    notes: notes,
    notesInFlow: true,
  };
}

function webhookNode(id, name, webhookId, position, method, responseMode, notes) {
  return {
    parameters: {
      multipleMethods: false,
      httpMethod: method,
      path: 'pak-ali-whatsapp',
      authentication: 'none',
      responseMode: responseMode,
      options: {},
    },
    type: 'n8n-nodes-base.webhook',
    typeVersion: 2.1,
    position: position,
    id: id,
    name: name,
    webhookId: webhookId,
    notes: notes,
    notesInFlow: true,
  };
}

function respondNode(id, name, position, bodyExpression, statusCode, notes) {
  return {
    parameters: {
      respondWith: 'text',
      responseBody: bodyExpression,
      options: {
        responseCode: statusCode,
        enableStreaming: false,
        responseHeaders: {
          entries: [
            { name: 'Content-Type', value: 'text/plain' },
          ],
        },
      },
    },
    type: 'n8n-nodes-base.respondToWebhook',
    typeVersion: 1.5,
    position: position,
    id: id,
    name: name,
    notes: notes,
    notesInFlow: true,
  };
}

function ifYes(id, name, position, leftExpression, notes) {
  return {
    parameters: {
      conditions: {
        options: {
          caseSensitive: true,
          leftValue: '',
        },
        conditions: [
          {
            leftValue: leftExpression,
            rightValue: 'yes',
            operator: {
              type: 'string',
              operation: 'equals',
            },
          },
        ],
        combinator: 'and',
      },
      options: {},
    },
    type: 'n8n-nodes-base.if',
    typeVersion: 2.2,
    position: position,
    id: id,
    name: name,
    notes: notes,
    notesInFlow: true,
  };
}

function switchIntent(id, name, position) {
  function rule(value, outputKey) {
    return {
      conditions: {
        options: {
          caseSensitive: true,
          leftValue: '',
          typeValidation: 'strict',
        },
        conditions: [
          {
            leftValue: '={{ $json.intent }}',
            rightValue: value,
            operator: {
              type: 'string',
              operation: 'equals',
            },
          },
        ],
        combinator: 'and',
      },
      renameOutput: true,
      outputKey: outputKey,
    };
  }
  return {
    parameters: {
      rules: {
        values: [
          rule('faq', 'FAQ'),
          rule('order', 'Order'),
          rule('ai', 'AI'),
        ],
      },
      options: {
        fallbackOutput: 'extra',
      },
    },
    type: 'n8n-nodes-base.switch',
    typeVersion: 3.5,
    position: position,
    id: id,
    name: name,
    notes: 'FAQ and orders are answered from the catalog. Anything else goes to the LLM branch. Status callbacks fall through to Ignore.',
    notesInFlow: true,
  };
}

function httpJson(id, name, position, urlExpression, bodyExpression, authExpression, notes) {
  return {
    parameters: {
      method: 'POST',
      url: urlExpression,
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: 'Authorization', value: authExpression },
          { name: 'Content-Type', value: 'application/json' },
        ],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: bodyExpression,
      options: {},
    },
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: position,
    id: id,
    name: name,
    notes: notes,
    notesInFlow: true,
    onError: 'continueRegularOutput',
  };
}

function sheetColumn(id) {
  return {
    id: id,
    displayName: id,
    required: false,
    defaultMatch: false,
    display: true,
    type: 'string',
    canBeUsedToMatch: true,
  };
}

function sheetsNode(id, name, position) {
  const fields = ['timestamp', 'customer_name', 'customer_wa', 'language', 'items', 'total_rm', 'raw_message', 'status'];
  const value = {};
  fields.forEach(function (field) {
    value[field] = "={{ $('Understand message').item.json." + field + ' }}';
  });
  return {
    parameters: {
      resource: 'sheet',
      operation: 'append',
      documentId: {
        __rl: true,
        mode: 'id',
        value: '={{ $env.GOOGLE_SHEET_ID }}',
      },
      sheetName: {
        __rl: true,
        mode: 'name',
        value: 'Orders',
      },
      columns: {
        mappingMode: 'defineBelow',
        value: value,
        matchingColumns: [],
        schema: fields.map(sheetColumn),
      },
      options: {},
    },
    type: 'n8n-nodes-base.googleSheets',
    typeVersion: 4.5,
    position: position,
    id: id,
    name: name,
    notes: 'Appends one row. Create a tab named Orders with these headers before you publish the workflow.',
    notesInFlow: true,
    credentials: {
      googleSheetsOAuth2Api: {
        id: 'REPLACE_AFTER_IMPORT',
        name: 'Google Sheets account',
      },
    },
  };
}

function noOp(id, name, position, notes) {
  return {
    parameters: {},
    type: 'n8n-nodes-base.noOp',
    typeVersion: 1,
    position: position,
    id: id,
    name: name,
    notes: notes,
    notesInFlow: true,
  };
}

function buildWorkflow() {
  const understandWrapper = `
const raw = $input.first().json;
const decision = handleIncoming(raw, {
  nowIso: new Date().toISOString(),
  ownerWa: $env.OWNER_WHATSAPP_E164 || '',
  phoneNumberId: $env.WHATSAPP_PHONE_NUMBER_ID || '',
  graphVersion: $env.WHATSAPP_GRAPH_VERSION || 'v27.0',
  openAiModel: $env.OPENAI_MODEL || 'replace-with-your-model',
  openAiBaseUrl: $env.OPENAI_BASE_URL || 'https://api.openai.com/v1/chat/completions',
});
return [{ json: decision }];
`;

  const verifyWrapper = `
const query = ($input.first().json && $input.first().json.query) || {};
const result = checkVerify(query, $env.WHATSAPP_VERIFY_TOKEN || '');
return [{ json: result }];
`;

  const readLlmWrapper = `
const original = $('Understand message').first().json;
const httpResult = $input.first().json;
const answer = readLlmContent(httpResult) || original.fallbackReply || fallbackReply(original.language);
const whatsappBody = buildTextMessage(original.waId || original.customer_wa, answer);
return [{ json: Object.assign({}, original, { reply: answer, whatsappBody: whatsappBody }) }];
`;

  const nodes = [
    webhookNode(
      '11111111-1111-4111-8111-111111111101',
      'WhatsApp verify',
      '22222222-2222-4222-8222-222222222201',
      [0, 0],
      'GET',
      'responseNode',
      'Meta calls this once when you save the callback URL. The body of the response must be hub.challenge.'
    ),
    codeNode(
      '11111111-1111-4111-8111-111111111102',
      'Check verify token',
      [280, 0],
      verifyWrapper,
      'Compares hub.verify_token with WHATSAPP_VERIFY_TOKEN. A blank expected token never matches.'
    ),
    ifYes(
      '11111111-1111-4111-8111-111111111103',
      'Verify token ok?',
      [560, 0],
      '={{ $json.ok }}',
      'True returns the challenge. False returns 403 so a wrong token is not accepted.'
    ),
    respondNode(
      '11111111-1111-4111-8111-111111111104',
      'Reply challenge',
      [860, -80],
      '={{ $json.challenge }}',
      200,
      'Plain text, not JSON. Meta rejects a quoted challenge.'
    ),
    respondNode(
      '11111111-1111-4111-8111-111111111105',
      'Reply forbidden',
      [860, 100],
      'forbidden',
      403,
      'Wrong verify token.'
    ),
    webhookNode(
      '11111111-1111-4111-8111-111111111106',
      'WhatsApp inbound',
      '22222222-2222-4222-8222-222222222202',
      [0, 360],
      'POST',
      'responseNode',
      'Customer messages and delivery statuses. Same path as the verify webhook, POST instead of GET.'
    ),
    respondNode(
      '11111111-1111-4111-8111-111111111107',
      'Acknowledge webhook',
      [280, 360],
      'ok',
      200,
      'Returns HTTP 200 before Google Sheets or the LLM, so Meta does not retry the delivery.'
    ),
    codeNode(
      '11111111-1111-4111-8111-111111111108',
      'Understand message',
      [560, 360],
      understandWrapper,
      'Language, FAQ, and order parsing. The copy of the rules lives in lib/bot-logic.js in the repo.'
    ),
    switchIntent(
      '11111111-1111-4111-8111-111111111109',
      'Route intent',
      [860, 360]
    ),
    httpJson(
      '11111111-1111-4111-8111-111111111110',
      'Send FAQ reply',
      [1160, 200],
      '={{ $json.graphUrl }}',
      '={{ JSON.stringify($json.whatsappBody) }}',
      "={{ 'Bearer ' + $env.WHATSAPP_TOKEN }}",
      'Graph API text message. The token is an environment variable, not stored in this file.'
    ),
    httpJson(
      '11111111-1111-4111-8111-111111111111',
      'Send order confirmation',
      [1160, 380],
      '={{ $json.graphUrl }}',
      '={{ JSON.stringify($json.whatsappBody) }}',
      "={{ 'Bearer ' + $env.WHATSAPP_TOKEN }}",
      'Customer confirmation goes out before the sheet write, so a Sheets credential problem still leaves the customer with a reply.'
    ),
    sheetsNode(
      '11111111-1111-4111-8111-111111111112',
      'Log order',
      [1460, 380]
    ),
    ifYes(
      '11111111-1111-4111-8111-111111111113',
      'Owner configured?',
      [1760, 380],
      "={{ $('Understand message').item.json.ownerReady }}",
      'Skips the owner alert when OWNER_WHATSAPP_E164 is empty.'
    ),
    httpJson(
      '11111111-1111-4111-8111-111111111114',
      'Alert owner',
      [2060, 280],
      "={{ $('Understand message').item.json.graphUrl }}",
      "={{ JSON.stringify($('Understand message').item.json.ownerBody) }}",
      "={{ 'Bearer ' + $env.WHATSAPP_TOKEN }}",
      'WhatsApp to the owner. Their chat must be inside the 24-hour window, or replace this node with an approved template.'
    ),
    noOp(
      '11111111-1111-4111-8111-111111111115',
      'Skip owner alert',
      [2060, 480],
      'OWNER_WHATSAPP_E164 was empty. The order is still on the sheet and the customer was still confirmed.'
    ),
    httpJson(
      '11111111-1111-4111-8111-111111111116',
      'Ask LLM',
      [1160, 580],
      '={{ $json.llmUrl }}',
      '={{ JSON.stringify($json.llmBody) }}',
      "={{ 'Bearer ' + $env.OPENAI_API_KEY }}",
      'OpenAI-compatible chat completion. The system prompt is the FAQ and price list only. The key is an environment variable.'
    ),
    codeNode(
      '11111111-1111-4111-8111-111111111117',
      'Read LLM answer',
      [1460, 580],
      readLlmWrapper,
      'Uses the model text when the call worked, otherwise the canned fallback in the customer\'s language.'
    ),
    httpJson(
      '11111111-1111-4111-8111-111111111118',
      'Send AI reply',
      [1760, 580],
      '={{ $json.graphUrl }}',
      '={{ JSON.stringify($json.whatsappBody) }}',
      "={{ 'Bearer ' + $env.WHATSAPP_TOKEN }}",
      'Sends the grounded answer, or the fallback if the model call failed.'
    ),
    noOp(
      '11111111-1111-4111-8111-111111111119',
      'Ignore',
      [1160, 760],
      'Delivery statuses and other events with no customer text. Meta already received HTTP 200.'
    ),
  ];

  function outs(pairs) {
    const byIndex = [];
    pairs.forEach(function (pair) {
      const index = pair[0];
      const target = pair[1];
      while (byIndex.length <= index) byIndex.push([]);
      byIndex[index].push({ node: target, type: 'main', index: 0 });
    });
    return { main: byIndex };
  }

  const connections = {
    'WhatsApp verify': outs([[0, 'Check verify token']]),
    'Check verify token': outs([[0, 'Verify token ok?']]),
    'Verify token ok?': outs([[0, 'Reply challenge'], [1, 'Reply forbidden']]),
    'WhatsApp inbound': outs([[0, 'Acknowledge webhook']]),
    'Acknowledge webhook': outs([[0, 'Understand message']]),
    'Understand message': outs([[0, 'Route intent']]),
    'Route intent': outs([
      [0, 'Send FAQ reply'],
      [1, 'Send order confirmation'],
      [2, 'Ask LLM'],
      [3, 'Ignore'],
    ]),
    'Send order confirmation': outs([[0, 'Log order']]),
    'Log order': outs([[0, 'Owner configured?']]),
    'Owner configured?': outs([[0, 'Alert owner'], [1, 'Skip owner alert']]),
    'Ask LLM': outs([[0, 'Read LLM answer']]),
    'Read LLM answer': outs([[0, 'Send AI reply']]),
  };

  return {
    name: 'Kedai Runcit Pak Ali — WhatsApp FAQ and orders',
    nodes: nodes,
    pinData: {},
    connections: connections,
    active: false,
    settings: {
      executionOrder: 'v1',
      timezone: 'Asia/Kuala_Lumpur',
    },
    tags: [],
  };
}

function main() {
  const workflow = buildWorkflow();
  const json = JSON.stringify(workflow, null, 2) + '\n';
  if (process.argv.indexOf('--check') >= 0) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (current !== json) {
      console.error('workflow JSON is stale. Run: node scripts/build-workflow.js');
      process.exit(1);
    }
    console.log('workflow JSON matches lib/bot-logic.js');
    return;
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, json);
  console.log('Wrote ' + path.relative(ROOT, OUT));
}

module.exports = { buildWorkflow: buildWorkflow, loadLibrarySource: loadLibrarySource };

if (require.main === module) main();
