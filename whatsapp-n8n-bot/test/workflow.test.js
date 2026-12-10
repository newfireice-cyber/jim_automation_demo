const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { buildWorkflow } = require('../scripts/build-workflow');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'workflow', 'kedai-pak-ali-whatsapp.json');

function workflow() {
  return JSON.parse(fs.readFileSync(OUT, 'utf8'));
}

function nodeByName(wf, name) {
  const found = wf.nodes.find(function (node) { return node.name === name; });
  assert.ok(found, 'missing node ' + name);
  return found;
}

test('committed workflow JSON matches the builder', function () {
  const built = JSON.stringify(buildWorkflow(), null, 2) + '\n';
  assert.equal(fs.readFileSync(OUT, 'utf8'), built);
});

test('workflow JSON is structurally importable', function () {
  const wf = workflow();
  assert.equal(typeof wf.name, 'string');
  assert.ok(wf.name.length > 0);
  assert.equal(wf.active, false);
  assert.equal(wf.settings.executionOrder, 'v1');
  assert.equal(wf.settings.timezone, 'Asia/Kuala_Lumpur');
  assert.ok(Array.isArray(wf.nodes));
  assert.equal(wf.nodes.length >= 10, true);

  const names = new Set();
  wf.nodes.forEach(function (node) {
    assert.equal(names.has(node.name), false, 'duplicate name ' + node.name);
    names.add(node.name);
    assert.match(node.id, /^[0-9a-f-]{36}$/);
    assert.equal(typeof node.type, 'string');
    assert.equal(typeof node.typeVersion, 'number');
    assert.ok(Array.isArray(node.position));
    assert.equal(typeof node.parameters, 'object');
  });

  Object.keys(wf.connections).forEach(function (source) {
    assert.equal(names.has(source), true, 'connection from unknown node ' + source);
    wf.connections[source].main.forEach(function (outputs) {
      outputs.forEach(function (link) {
        assert.equal(names.has(link.node), true, 'connection to unknown node ' + link.node);
        assert.equal(link.type, 'main');
      });
    });
  });

  const inbound = nodeByName(wf, 'WhatsApp inbound');
  const verify = nodeByName(wf, 'WhatsApp verify');
  assert.equal(inbound.parameters.httpMethod, 'POST');
  assert.equal(verify.parameters.httpMethod, 'GET');
  assert.equal(inbound.parameters.path, verify.parameters.path);
  assert.equal(inbound.parameters.responseMode, 'responseNode');
  assert.equal(verify.parameters.responseMode, 'responseNode');
  assert.ok(inbound.webhookId);
  assert.ok(verify.webhookId);
  assert.notEqual(inbound.webhookId, verify.webhookId);

  const route = nodeByName(wf, 'Route intent');
  assert.ok(route.parameters.rules.values);
  assert.equal(route.parameters.rules.rules, undefined);
  assert.equal(wf.connections['Route intent'].main.length, 4);

  const sheet = nodeByName(wf, 'Log order');
  assert.equal(sheet.type, 'n8n-nodes-base.googleSheets');
  assert.equal(sheet.parameters.operation, 'append');
  assert.equal(sheet.credentials.googleSheetsOAuth2Api.name, 'Google Sheets account');

  const llm = nodeByName(wf, 'Ask LLM');
  assert.match(llm.parameters.headerParameters.parameters[0].value, /OPENAI_API_KEY/);
  assert.doesNotMatch(JSON.stringify(wf), /sk-[A-Za-z0-9]/);
  assert.doesNotMatch(JSON.stringify(wf), /EAAG|EAA[A-Za-z0-9]{20}/);
});

test('every Code node is valid JavaScript and the order path runs', function () {
  const wf = workflow();
  const payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'order-ms.json'), 'utf8'));
  wf.nodes.filter(function (node) { return node.type === 'n8n-nodes-base.code'; }).forEach(function (node) {
    const file = path.join(ROOT, 'test', '.tmp-' + node.name.replace(/\W+/g, '-') + '.js');
    fs.writeFileSync(file, node.parameters.jsCode);
    const checked = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    fs.unlinkSync(file);
    assert.equal(checked.status, 0, node.name + '\n' + checked.stderr);
  });

  const understand = nodeByName(wf, 'Understand message');
  const run = new Function('$input', '$env', '$', understand.parameters.jsCode);
  const result = run(
    { first: function () { return { json: payload }; } },
    {
      OWNER_WHATSAPP_E164: '60000000000',
      WHATSAPP_PHONE_NUMBER_ID: 'PHONE_NUMBER_ID',
      WHATSAPP_GRAPH_VERSION: 'v27.0',
      OPENAI_MODEL: 'replace-with-your-model',
      OPENAI_BASE_URL: 'https://api.openai.com/v1/chat/completions',
    },
    function () { throw new Error('$() should not run in Understand message'); }
  );
  assert.equal(result[0].json.intent, 'order');
  assert.equal(result[0].json.total_rm, '74.30');
  assert.match(understand.parameters.jsCode, /LOGIC_VERSION = '1'/);
});

test('portfolio write-up is 80 to 120 words', function () {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const match = readme.match(/## Portfolio write-up\n\n([\s\S]*?)\n## /);
  assert.ok(match, 'Portfolio write-up section missing');
  const words = match[1].trim().split(/\s+/).filter(Boolean);
  assert.ok(words.length >= 80 && words.length <= 120, 'word count ' + words.length);
});
