// Exercises the actual vendored DOCX renderer, parser and checker together.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const Batch = require('../app/js/batch.js');
const { spawnSync } = require('node:child_process');
global.window = global;
global.self = global;
for (const file of ['vendor/docx.iife', 'js/parser', 'js/checker', 'js/wenzhong', 'js/format']) {
  (0, eval)(readFileSync(path.join(__dirname, '../app', file + '.js'), 'utf8'));
}
const template = Batch.extract({
  wz: WENZHONG.find(w => w.id === 'tongzhi'),
  opts:{redHeader:true, attachment:'【单位】回执', pageNum:true},
  form:{org:'培训办公室',title:'【单位】会议安排',to:'【单位】'},
  body:'请【单位】到【地点】报到，编号【单号】。\n特此通知。'
});
const inspect = blob => blob.arrayBuffer().then(bytes=>{
  const result = spawnSync('python3', ['-c', `
import io,zipfile,hashlib,sys,json,xml.etree.ElementTree as ET
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    assert z.testzip() is None
    m = json.loads(z.read("manifest.json"))
    assert sorted(z.namelist()) == sorted(["manifest.json", *["doc-"+x+".docx" for x in m["included"]]])
    for rec in m["records"]:
        if rec["id"] not in m["included"]: continue
        doc = z.read("doc-"+rec["id"]+".docx")
        assert hashlib.sha256(doc).hexdigest() == rec["sha256"]
        with zipfile.ZipFile(io.BytesIO(doc)) as d:
            root=ET.fromstring(d.read("word/document.xml"))
            text="".join(root.itertext())
            assert "附件：组"+rec["id"]+"回执" in text and "【" not in text
    print(json.dumps({"index":m,"raw":z.read("manifest.json").decode(), "docs":[[n,z.read(n).hex()] for n in z.namelist() if n.endswith(".docx")]}))
`], { input: Buffer.from(bytes), encoding:'utf8', maxBuffer:40 * 1024 * 1024 });
  assert.equal(result.status,0,result.stderr);
  return JSON.parse(result.stdout);
});

test('200 actual DOCX files are independently readable; one venue correction rebuilds just one',async () => {
  const csv = '单号,单位,地点\n' + Array.from({length:200}, (_,i)=>i+',组'+i+',A区').join('\n');
  const adapters = {parseText: Parser.parseText, check: Checker.run,
    renderDocx:FormatEngine.buildDocxBlob, alive:()=>true, progress:()=>{}};
  const all = await Batch.plan(template,csv,new Map(),adapters);
  const first = await inspect(await Batch.build(all,adapters));
  assert.equal(first.index.included.length,200);
  const priorHash = require('node:crypto').createHash('sha256').update(first.raw).digest('hex');
  const previous = await Batch.readPrior(new File([first.raw], 'manifest.json'), priorHash);
  const carryFiles = first.docs.filter(([name])=>name!=='doc-7.docx').map(([name,hex])=>new File([Buffer.from(hex,'hex')],name));
  const changed = await Batch.plan(template,csv.replace('组7,A区','组7,B区'),previous,adapters);
  const diff = await inspect(await Batch.build(changed,{...adapters,carryFiles}));
  assert.deepEqual(diff.index.included,['7']);
  assert.equal(diff.index.parent,priorHash);
  assert.equal(diff.index.records[8].sha256,first.index.records[8].sha256);
  assert.notEqual(diff.index.records[7].sha256,first.index.records[7].sha256);
});
