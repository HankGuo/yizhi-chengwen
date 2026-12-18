const { test } = require('node:test');
const assert = require('node:assert/strict');
const Batch = require('../app/js/batch.js');
const cfg = { wz:{id:'tongzhi'}, form:{title:'【团队】到场通知', points:'【不导出】'}, body:'【团队】共【人数】位。', opts:{} };
const adapters = { parseText:t=>[{text:t}], check:()=>[] };
const preflight = (csv, prev=new Map(), template=cfg) => Batch.plan(Batch.extract(template), csv, prev, adapters);
const csv = '单号,团队,人数\nA,一组,1\nB,二组,2';

const sha = str => require('node:crypto').createHash('sha256').update(str).digest('hex');
const synthetic = async (plan, data = 'prior', now = {}) => {
  const ids = plan.letters.map(l=>l.id);
  const raw = JSON.stringify({format:'yizhi-letters/2', renderer:'yizhi-docx/2026-12-19',
    template:sha('template'), parent:null, included:ids, removed:[],
    records:plan.letters.map(({id,input})=>({id,input,sha256:sha(data)})), ...now});
  const file = new File([raw], 'manifest.json');
  return { raw,file, digest:sha(raw), files:ids.map(id=>new File([data], 'doc-'+id+'.docx')) };
};
const previousOf = async plan => {
  const f = await synthetic(plan);
  return Batch.readPrior(f.file, f.digest);
};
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
  const fixture = await synthetic(first);
  const previous = await Batch.readPrior(fixture.file, fixture.digest);
  rows[6][2]='09';
  const revised = '团队,人数,单号\n'+rows.reverse().map(([id,name,n])=>[name,n,id]).join('\n');
  const second = await preflight(revised,previous);
  let rendered = 0;
  const files = new Set(second.letters.filter(l=>l.state==='same').map(l=>'doc-'+l.id+'.docx'));
  await Batch.build(second, { carryFiles:fixture.files.filter(f=>files.has(f.name)), renderDocx(c){ rendered++; assert.equal(c.form.title,'校园组6到场通知'); return new Blob(['doc']); }, alive:()=>true, progress:()=>{} });
  assert.equal(rendered,1);
  const layout = await preflight(revised, previous, { ...cfg, opts:{pageNum:false} });
  assert.ok(layout.letters.every(l=>l.state==='changed'));
});
test('cancel rejects entire ZIP; no output on untouched input or missing fields',async () => {
  const all = await preflight(csv);
  const previous = await previousOf(all);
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

test('prior proof requires independently retained exact raw digest, compatible renderer, and consistent lineage', async () => {
  const plan = await preflight(csv);
  const f = await synthetic(plan);
  await assert.rejects(Batch.readPrior(f.file, ''), /独立留存/);
  await assert.rejects(Batch.readPrior(new File([f.raw + '\n'],'manifest.json'), f.digest), /不一致/);
  await assert.rejects(preflight(csv, Batch.manifest(f.raw)), /未经独立摘要/);
  for (const [override, expected] of [[{renderer:'yizhi-docx/2000-01-01'}, /没有当前排版/],
    [{included:['A']}, /必须包含/], [{removed:['B']}, /列表与记录/]]) {
    const changed = await synthetic(plan, 'prior', override);
    await assert.rejects(Batch.readPrior(changed.file, changed.digest), expected);
  }
  const legacy = JSON.stringify({format:'yizhi-letters/1', records:JSON.parse(f.raw).records});
  assert.equal(Batch.manifest(legacy).size, 2, 'legacy standalone verification remains available');
  await assert.rejects(Batch.readPrior(new File([legacy],'manifest.json'),sha(legacy)), /没有当前排版/);
});

test('delta verifies exact carried files before rendering, full rebuild and receipt remain possible', async () => {
  const first = await preflight(csv);
  const f = await synthetic(first);
  const delta = await preflight(csv.replace('二组,2','二组,3'), await Batch.readPrior(f.file, f.digest));
  let rendered = 0, summary;
  const opts = { renderDocx:()=>{rendered++;return new Blob(['new']);}, alive:()=>true, progress:()=>{}, receipt:r=>{summary=r;} };
  await assert.rejects(Batch.build(delta, opts), /实际 Word/);
  const a = f.files[0];
  await assert.rejects(Batch.build(delta, {...opts,carryFiles:[new File(['changed'],a.name)]}), /内容不符/);
  await assert.rejects(Batch.build(delta, {...opts,carryFiles:[a,a]}), /额外或重名/);
  assert.equal(rendered,0);
  assert.equal(summary,undefined);
  await Batch.build(delta, {...opts,carryFiles:[a]});
  assert.equal(rendered,1);
  assert.equal(summary.carried,1);
  assert.match(summary.manifestHash,/^[a-f0-9]{64}$/);
  await Batch.build(delta, {...opts,full:true});
  assert.equal(rendered,3);
  assert.equal(summary.carried,0);
});
