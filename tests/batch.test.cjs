const { test } = require('node:test');
const assert = require('node:assert/strict');
const Batch = require('../app/js/batch.js');
const cfg = { wz:{id:'tongzhi'}, form:{title:'【团队】到场通知', points:'【不导出】'}, body:'【团队】共【人数】位。', opts:{} };
const adapters = { parseText:t=>[{text:t}], check:()=>[] };
const preflight = (csv, prev=new Map(), template=cfg) => Batch.plan(Batch.extract(template), csv, prev, adapters);
const csv = '单号,团队,人数\nA,一组,1\nB,二组,2';

test('CSV, BOM, TSV, literal punctuation, quoted commas, escaped quotes and leading zeroes', () => {
  assert.deepEqual(Batch.parse('\uFEFF单号,团队\r\n001,"A,""组"""\r\n'), [['单号','团队'],['001','A,"组"']]);
  assert.equal(Batch.parse('单号\t团队\n001\tA,B')[1][1], 'A,B');
  for (const s of ['X\n"bad','X\na"a','X\n"a"b', 'X\n"a\nb"', 'X\na\u0000']) assert.throws(()=>Batch.parse(s));
});
test('only output variables are active; unsupported and classified templates fail closed', () => {
  assert.deepEqual(Batch.extract(cfg).names, ['团队','人数']);
  for (const v of ['【】','【团队','【一【二】','【=2+2】','【 】']) assert.throws(()=>Batch.extract({...cfg,body:v}));
  assert.throws(()=>Batch.extract({...cfg,opts:{jimi:'秘密'}}), /密级/);
});
test('no partial batches for ambiguous rows or duplicates, unexpanded fields or formulas',async () => {
  for (const s of ['a,三组,1','C,一组,1','C,三组,','C,团队,=1','C,团队,【人数】','C,三组,1,2','../,团队,1']) {
    await assert.rejects(preflight(csv+'\n'+s), /第 4 行/);
  }
  for (const s of ['团队,团队,人数','单号,人数','单号,团队,人数,隐私']) await assert.rejects(preflight(s+'\nA,一组,1'));
});
test('JSON manifest rejects malformed, duplicate or path-like identifiers',async () => {
  const record = { id:'A', sha256:'a'.repeat(64), input:'b'.repeat(64) };
  const parse = records => Batch.manifest(JSON.stringify({format:'yizhi-letters/1', records}));
  assert.equal(parse([record]).size, 1);
  for (const records of [[record,record],[{...record, id:'../A'}],[{...record,sha256:0}],[]]) assert.throws(()=>parse(records));
});
test('200 records → reorder columns and rows, change one, produce only one letter; layout changes invalidate all',async () => {
  const rows = Array.from({length:200},(_,i)=>[i+1,'校园组'+i, '01']);
  const data = '单号,团队,人数\n'+rows.join('\n');
  const first = await preflight(data);
  assert.equal(first.letters.length, 200);
  await assert.rejects(preflight(data+'\n201,END,01'),/最多 200/);
  const previous = new Map(first.letters.map(({id,input})=> [id,{id,input,sha256:'d'.repeat(64)}]));
  rows[6][2]='09';
  const revised = '团队,人数,单号\n'+rows.reverse().map(([id,name,n])=>[name,n,id]).join('\n');
  const second = await preflight(revised,previous);
  let rendered = 0;
  await Batch.build(second, { renderDocx(c){ rendered++; assert.equal(c.form.title,'校园组6到场通知'); return new Blob(['doc']); }, alive:()=>true, progress:()=>{} });
  assert.equal(rendered,1);
  const layout = await preflight(revised, previous, { ...cfg, opts:{pageNum:false} });
  assert.ok(layout.letters.every(l=>l.state==='changed'));
});
test('cancel rejects entire ZIP; no output on untouched input or missing fields',async () => {
  const all = await preflight(csv);
  const previous = new Map(all.letters.map(l=>[l.id, l]));
  const same = await preflight(csv, previous);
  await assert.rejects(Batch.build(same,{}), /没有变化/);
  let ok = true;
  await assert.rejects(Batch.build(all, { alive:()=>ok, renderDocx:()=>new Blob(['d']), progress(){ ok=false; } }), /已取消/);
});
test('content check catches missing, altered, unexpected and duplicate files',async () => {
  const record = {id:'A',sha256:'0'.repeat(64)};
  const idx = new Map([['A',record],['B',{...record,id:'B'}]]);
  const files = ['doc-A.docx','doc-A.docx','extra.docx'].map(n=>new File(['placeholder'],n));
  const result = await Batch.verify(idx, files);
  assert.deepEqual(result, {exact:[],unexpected:['doc-A.docx','extra.docx'], modified:['doc-A.docx'], missing:['doc-B.docx']});
});
