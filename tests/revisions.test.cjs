const test = require('node:test');
const assert = require('node:assert/strict');
const { compare, signals, combine } = require('../app/js/revisions.js');

test('reconstruct both versions, including empty lines, repeats and positions', () => {
  const texts = ['', 'A', 'A\n', '\n', 'B\nC\n\n', 'A\nA\nB', '<img>\n😺', 'A\r\nB\rC'];
  for (const x of texts) for (const y of texts) {
    const blocks = compare(x, y);
    assert.equal(combine(blocks), x.replace(/\r\n?/g, '\n'));
    blocks.forEach(b => b.accepted = true);
    assert.equal(combine(blocks), y.replace(/\r\n?/g, '\n'));
  }
});
test('adjacent modifications are individually selectable', () => {
  const changes = compare('地点甲\n原定12日\n不得修改', '地点乙\n现定15日\n可以修改');
  changes[0].accepted = true;
  assert.equal(combine(changes), '地点乙\n原定12日\n不得修改');
  assert.deepEqual(changes[1].cues, ['数字或单位']);
  assert.deepEqual(changes[2].cues, ['要求或否定']);
});
test('placeholder and amount prompts are local heuristics', () => {
  assert.deepEqual(signals('10万元', '10元【人】'), ['数字或单位', '疑似占位']);
  assert.deepEqual(signals('费用３００元', '费用５００元'), ['数字或单位']);
  assert.deepEqual(signals('甲', '乙'), []);
});
test('reject large inputs before allocating the diff matrix', () => {
  assert.throws(() => compare('1'.repeat(80001), 'a'), /字符/);
  assert.throws(() => compare('\n'.repeat(2000), 'a'), /行/);
  assert.throws(() => compare('a\n'.repeat(1000), 'b\n'.repeat(1000)), /章节/);
});
