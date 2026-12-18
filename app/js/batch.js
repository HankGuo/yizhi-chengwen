// Pure mail-merge core. No DOM, persistence, remote APIs, or expression evaluation.
(function () {
  'use strict';
  const encoder = new TextEncoder();
  const LIMIT = 200;
  const VERSION = 'yizhi-letters/2';
  const LEGACY_VERSION = 'yizhi-letters/1';
  // Update this with any change that can alter rendered Word bytes/layout.
  const RENDERER = 'yizhi-docx/2026-12-19';
  const trustedPrior = new WeakMap();
  const planned = new WeakMap();
  const idPattern = /^[A-Z0-9][A-Z0-9_-]{0,23}$/;
  const digestPattern = /^[0-9a-f]{64}$/;
  const unsafeText = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069\ufffe\uffff]/;
  const tokens = /【([^【】\r\n]{1,40})】/gu;
  const fail = (message) => { throw new Error(message); };
  const fileName = id => 'doc-' + id + '.docx';
  const validId = id => typeof id === 'string' && idPattern.test(id);
  const digest = async (bytes) => {
    if (!globalThis.crypto?.subtle) fail('浏览器缺少 Web Crypto，请用 HTTPS、localhost 或本地文件。');
    const buffer = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('');
  };

  // Comma and tab-delimited data only. Reject ambiguous input rather than guessing
  // where one person's record ends and the next begins.
  function parse(source) {
    if (!source.trim() || source.length > 2_000_000 || unsafeText.test(source)) fail('请提供不含控制字符、最多 200 万字符的名单。');
    const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    const delimiter = text.split('\n', 1)[0].includes('\t') ? '\t' : ',';
    const rows = [];
    let row = [], cell = '', quoted = false, ended = false;
    for (let i = 0; i <= text.length; i++) {
      const ch = i === text.length ? '\n' : text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else { quoted = false; ended = true; }
        } else if (ch === '\n') fail('第 ' + (rows.length + 1) + ' 行有跨行单元格或引号未闭合，请改为单行。');
        else cell += ch;
      } else if (ch === delimiter || ch === '\n') {
        row.push(cell.trim());
        if (row.length > 33 || cell.length > 512) fail('最多 32 个变量列，单格最多 512 字符。');
        cell = '';
        ended = false;
        if (ch === '\n') {
          rows.push(row);
          if (rows.length > LIMIT + 1) fail('一次最多 200 份，请拆分名单。');
          row = [];
        }
      } else if (ended || (ch === '"' && cell)) fail('第 ' + (rows.length + 1) + ' 行引号格式有误。');
      else if (ch === '"') quoted = true;
      else cell += ch;
    }
    if (rows.length < 2) fail('需要表头和至少一条记录。');
    return rows;
  }

  // Match only fields actually rendered to Word. Exclude the AI instructions.
  function extract({ wz, form, opts, body }) {
    if (opts.jimi) fail('不支持带密级的套打，请按单位保密流程处理。');
    const names = new Set();
    const read = value => {
      const text = String(value ?? '');
      const rest = text.replace(tokens, (_, name) => {
        const key = name.trim();
        if (!key || /[,\t"【】]|^[=+@-]/u.test(key)) fail('变量名不能为空或含分隔符，请用【单位】这类短名称。');
        names.add(key);
        return '';
      });
      if (/[【】]/.test(rest) || unsafeText.test(text)) fail('检查模板括号与控制字符，变量名限 40 字符。');
      return text;
    };
    const fields = {
      title: read(form.title), to: read(form.to), docno: read(form.docno),
      org: opts.redHeader || opts.banji ? read(form.org) : '',
      issuer: wz.direction === '上行' ? read(form.issuer) : '',
      date: read(form.date), sign: read(form.sign),
    };
    const options = {
      redHeader: !!opts.redHeader, banji: !!opts.banji, pageNum: opts.pageNum !== false,
      titleFont: opts.titleFont, jjcd: opts.jjcd, fenNo: read(opts.fenNo),
      cc: opts.banji ? read(opts.cc) : '', attachment: read(form.attachment || opts.attachment),
    };
    const original = read(body);
    if (!fields.title.trim() || !original.trim()) fail('先在模板中填写标题与正文。');
    if (!names.size) fail('请返回修改，在标题、正文、主送单位或附件说明等位置插入【单位】这类变量。');
    if (names.size > 32) fail('模板最多支持 32 个不同变量。');
    return { names: [...names], wz, form: fields, opts: options, body: original };
  }

  function render(template, mapping, parseText) {
    const replace = v => typeof v === 'string' ? v.replace(tokens, (_, name) => mapping.get(name.trim())) : v;
    const merge = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, replace(v)]));
    const { wz, form, opts, body } = template;
    return { wz, form: merge(form), opts: merge(opts), blocks: parseText(replace(body)) };
  }

  function manifest(text) {
    if (text.length > 128000) fail('清单过大。');
    let data;
    try { data = JSON.parse(text); } catch { fail('清单必须是本工具生成的 manifest.json。'); }
    const entries = data?.records;
    if (![VERSION, LEGACY_VERSION].includes(data?.format) || !Array.isArray(entries) || !entries.length || entries.length > LIMIT) fail('清单格式或版本不符。');
    const index = new Map();
    for (const item of entries) {
      if (!item || !validId(item.id) || index.has(item.id) ||
        !['input', 'sha256'].every(k => typeof item[k] === 'string' && digestPattern.test(item[k]))) fail('清单存在无效单号、重复单号或错误摘要。');
      index.set(item.id, { id: item.id, input: item.input, sha256: item.sha256 });
    }
    if (data.format === VERSION) {
      if (typeof data.renderer !== 'string' || !/^yizhi-docx\/\d{4}-\d{2}-\d{2}$/.test(data.renderer) ||
          typeof data.template !== 'string' || !digestPattern.test(data.template) ||
          !(data.parent === null || typeof data.parent === 'string' && digestPattern.test(data.parent)) ||
          !Array.isArray(data.included) || !Array.isArray(data.removed)) fail('清单缺少渲染版本、批次关系或文件列表。');
      for (const [values, present] of [[data.included, true], [data.removed, false]]) {
        if (values.length > LIMIT || new Set(values).size !== values.length ||
            values.some(id => !validId(id) || index.has(id) !== present)) fail('清单文件列表与记录不一致。');
      }
      if (!data.parent && (data.removed.length || data.included.length !== index.size)) fail('首发或全量清单必须包含全部文件。');
    }
    return index;
  }

  // Trust is anchored to an independently retained hash, never a checksum inside
  // the candidate file. Hash the exact bytes before decoding.
  async function readPrior(file, expectedHash) {
    const expected = String(expectedHash ?? '').trim().toLowerCase();
    if (!digestPattern.test(expected)) fail('需要从上期独立留存记录输入 64 位清单 SHA-256。');
    if (!file || !file.size || file.size > 128000) fail('未选择上期清单或清单过大。');
    const bytes = await file.arrayBuffer();
    if (await digest(bytes) !== expected) fail('上期清单摘要与独立留存值不一致，请勿沿用。');
    let source;
    try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { fail('清单必须是 UTF-8。'); }
    const index = manifest(source);
    const data = JSON.parse(source);
    if (data.format !== VERSION || data.renderer !== RENDERER) {
      fail('上期清单没有当前排版版本，不能沿用。请移除上期清单后全量重做。');
    }
    trustedPrior.set(index, expected);
    return index;
  }

  // Before rendering any files check the entire set, including unused previous IDs.
  // Renderer version is part of this protocol: bump when layout defaults change.
  async function plan(template, csv, previous, { parseText, check }) {
    const parent = trustedPrior.get(previous);
    if (previous.size && !parent) fail('不能沿用未经独立摘要核对的上期清单。');
    const templateHash = await digest(encoder.encode(JSON.stringify([
      RENDERER, template.wz.id, template.wz.direction, template.form, template.opts, template.body,
    ])));
    const [headers, ...rows] = parse(csv);
    if (headers.some(v => !v) || new Set(headers).size !== headers.length) fail('表头不能有空列或重复列。');
    const expected = new Set(['单号', ...template.names]);
    const missing = Array.from(expected).filter(k => !headers.includes(k));
    if (missing.length) fail('缺少列：' + missing.join('、'));
    if (headers.some(k => !expected.has(k))) fail('请移除模板未使用的列：' + headers.filter(k => !expected.has(k)).join('、'));
    const seen = new Set(), fingerprints = new Map(), letters = [], errors = [];
    let total = 0;
    for (const [i, cells] of rows.entries()) {
      const rowNo = i + 2;
      const problem = message => errors.push('第 ' + rowNo + ' 行：' + message);
      if (cells.length !== headers.length) { problem('列数不符'); continue; }
      const values = new Map(headers.map((name, pos) => [name, cells[pos]]));
      const code = values.get('单号').toUpperCase();
      if (!/^[A-Za-z0-9_-]+$/.test(values.get('单号')) || !validId(code)) { problem('单号用 1–24 位英文和数字，可含中划线和下划线，不以符号开头'); continue; }
      if (seen.has(code)) { problem('重复单号 ' + code); continue; }
      seen.add(code);
      const invalid = headers.filter(k => !values.get(k) || /[【】\t]|^=/.test(values.get(k)));
      if (invalid.length) { problem(invalid.join('、') + ' 不能为空或含占位符、制表符、等号开头的公式'); continue; }
      const cfg = render(template, values, parseText);
      const issues = check(cfg);
      const critical = issues.find(issue => issue.level === 'error');
      if (critical) { problem(critical.msg); continue; }
      const payload = JSON.stringify([RENDERER, cfg.wz.id, cfg.wz.direction, cfg.form, cfg.opts, cfg.blocks]);
      total += payload.length;
      if (total > 2_000_000) fail('展开的文稿过长，请拆分名单（总计含排版信息限 200 万字符）。');
      const input = await digest(encoder.encode(payload));
      if (fingerprints.has(input)) { problem('与 ' + fingerprints.get(input) + ' 的文稿相同，请核对重复行或在稿中加入【单号】'); continue; }
      fingerprints.set(input, code);
      const old = previous.get(code);
      const state = !old ? 'new' : old.input !== input ? 'changed' : 'same';
      letters.push({ id: code, input, state, old, cfg, issues, rowNo, values });
    }
    if (errors.length) fail(errors.slice(0, 8).join('\n') + (errors.length > 8 ? '\n共 ' + errors.length + ' 条错误' : ''));
    const removed = Array.from(previous.keys()).filter(key => !seen.has(key));
    const result = { letters, removed };
    planned.set(result, { templateHash, parent: parent ?? null });
    return result;
  }

  // ZIP32, STORE only. The inner DOCX files are already compressed.
  const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let j = 0; j < 8; j++) i = (i >>> 1) ^ ((i & 1) ? 0xedb88320 : 0);
    return i;
  });
  function zip(entries) {
    const files = [], directory = [];
    let pos = 0, dirLength = 0;
    for (const [name, data] of entries) {
      const file = encoder.encode(name);
      let crc = 0xffffffff;
      for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x800, true);
      local.setUint16(12, 33, true); // Fixed legal DOS date 1980-01-01, not a creation timestamp.
      local.setUint32(14, crc ^ 0xffffffff, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, file.length, true);
      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, 20, true);
      new Uint8Array(central.buffer, 6, 26).set(new Uint8Array(local.buffer, 4, 26));
      central.setUint32(42, pos, true);
      files.push(local, file, data);
      directory.push(central, file);
      pos += 30 + file.length + data.length;
      dirLength += 46 + file.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, dirLength, true);
    end.setUint32(16, pos, true);
    return new Blob([...files, ...directory, end], { type: 'application/zip' });
  }

  async function build(plan, { full, renderDocx, alive, progress, carryFiles = [], receipt = () => {} }) {
    const meta = planned.get(plan);
    if (!meta) fail('请先完成整批预检。');
    const { letters, removed } = plan;
    const records = [], entries = [];
    const include = letters.filter(l => full || l.state !== 'same');
    if (!include.length && !removed.length) fail('没有变化，无须另发。');
    const carried = new Map(letters.filter(l => !full && l.state === 'same').map(l => [l.id, l.old]));
    if (carried.size) {
      if (!meta.parent) fail('缺少确认过的上期清单。');
      if (!carryFiles.length) fail('请先选择所有沿用件的实际 Word 文件。');
      const checked = await verify(carried, carryFiles);
      if (checked.missing.length || checked.modified.length || checked.unexpected.length) {
        const details = [['缺少', checked.missing], ['内容不符', checked.modified], ['额外或重名', checked.unexpected]]
          .filter(([, files]) => files.length).map(([label, files]) =>
            label + ' ' + files.length + '：' + files.slice(0, 5).join('、')).join('；');
        fail('沿用件核验未通过：' + details);
      }
    }
    let size = 0;
    for (const letter of letters) {
      if (!alive()) fail('已取消，未下载文件。');
      if (!full && letter.state === 'same') { records.push(letter.old); continue; }
      const data = new Uint8Array(await (await renderDocx(letter.cfg)).arrayBuffer());
      size += data.length;
      if (size > 64 * 1024 * 1024) fail('打包超过 64 MiB，请拆分名单。');
      records.push({ id: letter.id, input: letter.input, sha256: await digest(data) });
      entries.push([fileName(letter.id), data]);
      progress(entries.length, include.length);
    }
    if (!alive()) fail('已取消，未下载文件。');
    const metadata = { format: VERSION, renderer: RENDERER, template: meta.templateHash,
      parent: meta.parent, records, removed, included: include.map(l => l.id) };
    const manifestBytes = encoder.encode(JSON.stringify(metadata, null, 2));
    entries.push(['manifest.json', manifestBytes]);
    const manifestHash = await digest(manifestBytes);
    if (!alive()) fail('已取消，未下载文件。');
    const archive = zip(entries);
    receipt({ manifestHash, carried: carried.size, issued: include.length });
    return archive;
  }

  async function verify(index, files) {
    if (!files.length || files.length > LIMIT) fail('请选择 1–200 个解压后的 .docx 文件。');
    const pending = new Set(Array.from(index.keys(), fileName));
    const results = { exact: [], unexpected: [], modified: [], missing: [] };
    let size = 0;
    for (const file of files) {
      if ((size += file.size) > 64 * 1024 * 1024) fail('合计超过 64 MiB。');
      if (!pending.delete(file.name)) { results.unexpected.push(file.name); continue; }
      const id = file.name.slice(4, -5);
      if (await digest(await file.arrayBuffer()) === index.get(id).sha256) results.exact.push(file.name);
      else results.modified.push(file.name);
    }
    results.missing = [...pending];
    return results;
  }
  const api = { parse, extract, plan, build, manifest, readPrior, verify };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.BatchLetters = api;
})();
