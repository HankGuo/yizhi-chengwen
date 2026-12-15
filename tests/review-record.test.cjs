const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createHash } = require('node:crypto');
const review = require('../app/js/review-record.js');

test('manual approval requires every item, while follow-up may remain incomplete', () => {
  const draft = { fingerprint: { hash: 'abc', size: 12 }, target: 'WPS Writer', version: 'WPS 12',
    checks: [{ label: '页码', checked: false }], outcome: 'pass' };
  assert.equal(review.canRecord(draft), false);
  assert.throws(() => review.buildRecord({ input: draft }), /完整/);
  assert.equal(review.canRecord({ ...draft, outcome: 'revise' }), true);
  assert.equal(review.canRecord({ ...draft, version: '　', outcome: 'revise' }), false);
  assert.equal(review.canRecord({ ...draft, checks: [{ checked: true }] }), true);
});

test('output includes declared version and immutable file metadata, not filename or body', () => {
  const result = review.buildRecord({ date: new Date('2026-12-15T15:00:00Z'),
    input: { fingerprint: { hash: 'abc', size: 12 }, target: 'WPS Writer', version: ' WPS 12 ',
      checks: [{ label: '分页', checked: false }], outcome: 'revise', outcomeLabel: '待修订',
      filename: '真实文件名', body: '真实正文' } });
  assert.match(result, /SHA-256: abc/);
  assert.match(result, /WPS 12\r\n/);
  assert.match(result, /\[ \] 分页/);
  assert.doesNotMatch(result, /真实文件名|真实正文/);
});

test('hashes the chosen bytes and rejects wrong size, extension or non-ZIP data', async () => {
  const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x21]);
  const file = new File([bytes], 'work.DOCX');
  assert.deepEqual(await review.hashFile(file), {
    hash: createHash('sha256').update(bytes).digest('hex'), size: bytes.length,
  });
  assert.equal(review.fileFits({ name: 'too-big.docx', size: 30_000_001 }), false);
  await assert.rejects(review.hashFile(new File([bytes], 'work.txt')), /30 MB/);
  await assert.rejects(review.hashFile(new File(['invalid'], 'work.docx')), /ZIP/);
});
