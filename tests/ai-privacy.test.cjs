const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const code = readFileSync(require.resolve('../app/js/ai.js'), 'utf8');
function boot(storage, decisions = []) {
  const page = {
    localStorage: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
    window: {confirm: message => { decisions.push(message); return false; }},
    URL,
  };
  vm.runInNewContext(code, page);
  return page.window.AI;
}

test('AI migration removes old saved key, does not send it, and keeps new key only in page memory', () => {
  const storage = new Map([['yizhi.ai', JSON.stringify({baseUrl:'https://example.invalid/v1',model:'fixture',key:'old-synthetic-key'})]]);
  const page = boot(storage);
  assert.equal(page.getConfig().key,'');
  assert.doesNotMatch(storage.get('yizhi.ai'),/key/);
  assert.equal(page.getConfig().model,'fixture');
  page.saveConfig({key:'new-synthetic-key'});
  assert.equal(page.getConfig().key,'new-synthetic-key');
  assert.equal(boot(storage).getConfig().key,'');
  assert.doesNotMatch(storage.get('yizhi.ai'),/key/);
});

test('outbound consent names the actual endpoint and fields, disallows unsafe URLs and never displays the key', () => {
  const decisions = [];
  const page = boot(new Map(), decisions);
  const cfg = {baseUrl:'https://example.invalid/v1/',model:'fixture',key:'synthetic-only'};
  assert.equal(page.confirmOutbound(cfg,'测试文本'), false);
  assert.match(decisions[0], /https:\/\/example\.invalid\/v1\/chat\/completions/);
  assert.match(decisions[0], /测试文本/);
  assert.doesNotMatch(decisions[0], /synthetic-only/);
  for (const baseUrl of ['http://example.invalid','https://name:pass@example.invalid','https://x.test/?key=x','javascript:alert(1)']) {
    assert.throws(() => page.confirmOutbound({...cfg,baseUrl},'测试文本'),/HTTPS/);
  }
  assert.equal(page.confirmOutbound({...cfg,baseUrl:'http://localhost:1234/v1'},'测试文本'), false);
});
