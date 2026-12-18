// 一纸成文 · 结构化字段锁与红黑合规审查引擎（纯本地，无 DOM / 网络依赖）
// 浏览器挂载 window.FieldLock，Node 通过 module.exports 导出。
(function (root) {
  'use strict';

  const VERSION = 'yizhi-field-lock/1';
  const CATEGORIES = ['docNo', 'amounts', 'dates', 'orgs', 'clauses'];
  const CATEGORY_META = {
    docNo: { key: 'docNo', label: '发文字号', short: '字号' },
    amounts: { key: 'amounts', label: '金额与比例', short: '金额' },
    dates: { key: 'dates', label: '关键日期', short: '日期' },
    orgs: { key: 'orgs', label: '发文与主送机关', short: '机关' },
    clauses: { key: 'clauses', label: '关键条款', short: '条款' },
  };

  const STRUCTURED_FIELDS = [
    { scope: 'form', field: 'org', label: '发文单位', category: 'orgs' },
    { scope: 'form', field: 'docno', label: '发文字号', category: 'docNo' },
    { scope: 'form', field: 'issuer', label: '签发人', category: null },
    { scope: 'form', field: 'title', label: '文件标题', category: null },
    { scope: 'form', field: 'to', label: '主送单位', category: 'orgs' },
    { scope: 'form', field: 'meta', label: '会议要素', category: null },
    { scope: 'form', field: 'sign', label: '落款单位', category: 'orgs' },
    { scope: 'form', field: 'date', label: '成文日期', category: 'dates' },
    { scope: 'opts', field: 'cc', label: '抄送机关', category: 'orgs' },
    { scope: 'opts', field: 'attachment', label: '附件说明', category: null },
    { scope: 'opts', field: 'fenNo', label: '份号', category: null },
    { scope: 'opts', field: 'jimi', label: '密级', category: null },
    { scope: 'opts', field: 'jjcd', label: '紧急程度', category: null },
  ];

  // ---------- 文本规范化与基础工具 ----------
  function toHalfWidthDigits(s) {
    return String(s || '').replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  }

  function normLineBreaks(s) {
    return String(s ?? '').replace(/\r\n?/g, '\n');
  }

  function normalizeDraft(input) {
    if (typeof input === 'string') {
      return { wz: null, form: {}, opts: {}, body: normLineBreaks(input) };
    }
    const src = input && typeof input === 'object' ? input : {};
    const form = src.form && typeof src.form === 'object' ? { ...src.form } : {};
    const opts = src.opts && typeof src.opts === 'object' ? { ...src.opts } : {};
    let body = '';
    if (typeof src.body === 'string') {
      body = normLineBreaks(src.body);
    } else if (Array.isArray(src.blocks)) {
      body = src.blocks.map((b) => String(b?.text ?? '')).join('\n');
    }
    const wz = src.wz && typeof src.wz === 'object'
      ? { id: src.wz.id || '', name: src.wz.name || '', cat: src.wz.cat || '', direction: src.wz.direction || '' }
      : null;
    return { wz, form, opts, body };
  }

  function cloneDraft(draft) {
    const d = normalizeDraft(draft);
    return {
      wz: d.wz ? { ...d.wz } : null,
      form: { ...d.form },
      opts: { ...d.opts },
      body: d.body,
    };
  }

  function canonicalizeDraft(draft) {
    const d = normalizeDraft(draft);
    const pick = (obj, keys) => {
      const out = {};
      for (const k of keys) {
        const v = String(obj[k] ?? '').trim();
        if (v) out[k] = v;
      }
      return out;
    };
    const canonical = {
      version: VERSION,
      wzId: d.wz?.id || '',
      form: pick(d.form, ['org', 'docno', 'issuer', 'title', 'to', 'meta', 'sign', 'date', 'attachment']),
      opts: pick(d.opts, ['cc', 'attachment', 'fenNo', 'jimi', 'jjcd']),
      body: d.body,
    };
    return JSON.stringify(canonical);
  }

  function hasTemplateSlot(text) {
    return /【[^【】0-9０-９.,，\s\r\n][^【】\r\n]*】/.test(String(text || ''));
  }

  // ---------- 同步/异步 SHA-256 ----------
  function bytesToHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function sha256SyncFallback(text) {
    if (typeof require === 'function') {
      try {
        return require('node:crypto').createHash('sha256').update(String(text), 'utf8').digest('hex');
      } catch { /* fall through to pure JS */ }
    }
    // Pure JS FIPS 180-4 SHA-256 fallback for synchronous calls outside Node
    const data = new TextEncoder().encode(String(text));
    const K = new Uint32Array([
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ]);
    const H = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ]);
    const bitLen = data.length * 8;
    const padLen = ((data.length + 9 + 63) >> 6) << 6;
    const padded = new Uint8Array(padLen);
    padded.set(data);
    padded[data.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(padLen - 4, bitLen >>> 0, false);
    const W = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let offset = 0; offset < padLen; offset += 64) {
      for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32);
    const outView = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) outView.setUint32(i * 4, H[i], false);
    return bytesToHex(out);
  }

  async function sha256Hex(text) {
    const str = String(text ?? '');
    if (globalThis.crypto && globalThis.crypto.subtle) {
      const bytes = new TextEncoder().encode(str);
      const buf = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      return bytesToHex(new Uint8Array(buf));
    }
    return sha256SyncFallback(str);
  }

  async function computeDraftHash(draft) {
    return sha256Hex(canonicalizeDraft(draft));
  }

  // ---------- 五类敏感锚点正则与抽取 ----------
  // 1. 发文字号（正文/标题引用）
  const RE_DOCNO = /[\u4e00-\u9fa5A-Za-z×✕X]{1,12}[〔\[（(][0-9０-９]{4}[〕\]）)]\s*第?[0-9０-９]{1,6}\s*号/g;

  // 2. 金额与百分比（人民币符号 / 中文大写金额 / 数字金额 / 中文小写数额 / 百分比与千分比）
  const RE_AMOUNT = new RegExp([
    '(?:人民币\\s*)?(?:[¥￥]|RMB\\s*)[0-9０-９]+(?:[,，][0-9０-９]{3})*(?:[.．][0-9０-９]+)?(?:\\s*(?:万亿|千亿|百亿|十亿|亿|千万|百万|十万|万|千|百)?(?:元|圆|美元|欧元|港元)(?:整|正)?)?',
    '(?:人民币\\s*)?[零壹贰叁肆伍陆柒捌玖拾佰仟万亿]*[壹贰叁肆伍陆柒捌玖拾佰仟][零壹贰叁肆伍陆柒捌玖拾佰仟万亿]*(?:元|圆)(?:[零壹贰叁肆伍陆柒捌玖]+角)?(?:[零壹贰叁肆伍陆柒捌玖]+分)?(?:整|正)?',
    '(?:人民币\\s*)?(?:【\\s*[0-9０-９]+(?:[,，][0-9０-９]{3})*(?:[.．][0-9０-９]+)?\\s*】|[0-9０-９]+(?:[,，][0-9０-９]{3})*(?:[.．][0-9０-９]+)?)(?:\\s*(?:万亿|千亿|百亿|十亿|亿|千万|百万|十万|万|千|百))?\\s*(?:元|圆|美元|欧元|港元)(?:整|正)?',
    '(?:人民币\\s*)?[一二两三四五六七八九十百千万亿点〇零]*[一二两三四五六七八九十百千][一二两三四五六七八九十百千万亿点〇零]*(?:万|亿|千|百)?(?:元|圆)(?![化论次结素])(?:整)?',
    '[0-9０-９]+(?:[.．][0-9０-９]+)?\\s*[%％‰]',
    '(?:百分|千分|万分)之[零〇一二三四五六七八九十百千万亿点0-9０-９.]+',
  ].join('|'), 'g');

  // 3. 关键日期（公历年月日 / ISO / 斜杠点分 / 中文大写年月日 / 月日）
  const RE_DATE = new RegExp([
    '[0-9０-９]{4}年[0-9０-９]{1,2}月[0-9０-９]{1,2}日(?:(?:至|到)[0-9０-９]{1,2}日)?',
    '[零〇一二三四五六七八九]{4}年[一二三四五六七八九十]{1,3}月[一二三四五六七八九十]{1,3}日',
    '(?:19|20)[0-9]{2}[-/.](?:1[0-2]|0?[1-9])[-/.](?:3[01]|[12][0-9]|0?[1-9])',
    '[0-9０-９]{4}年[0-9０-９]{1,2}月',
    '[0-9０-９]{1,2}月[0-9０-９]{1,2}日(?:(?:至|到)[0-9０-９]{1,2}日)?',
  ].join('|'), 'g');

  // 5. 条款编号与禁止/强约束核心句
  const RE_CLAUSE_NO = /第[零〇一二三四五六七八九十百千万0-9０-９]+条(?:第[零〇一二三四五六七八九十百千万0-9０-９]+款)?(?:第[零〇一二三四五六七八九十百千万0-9０-９]+项)?/g;
  const RE_BINDING_CLAUSE = /(?:不得|严禁|禁止|严令|不予|一律不得|禁止任何)/;

  // 正文首行主送称谓（如「各县（市、区）人民政府：」，排除标题编号及键值字段）
  const RE_SALUTATION = /^[^：:。；;！？!?\n]{2,60}[：:]$/;
  const RE_SALUTATION_EXCLUDE = /^(?:[一二三四五六七八九十]+[、.]|（[一二三四五六七八九十]+）|\d+[.、]|附件|抄送|主送|地点|时间|联系人|联系电话|会议|议定事项|出席|列席)/;

  function isValidDateMatch(token, fullText, index) {
    const prev = index > 0 ? fullText[index - 1] : '';
    const next = index + token.length < fullText.length ? fullText[index + token.length] : '';
    const half = toHalfWidthDigits(token);
    const sep = half.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (sep) {
      if (/[0-9０-９.]/.test(prev) || /[0-9０-９.]/.test(next)) return false;
      const m = Number(sep[2]);
      const d = Number(sep[3]);
      return m >= 1 && m <= 12 && d >= 1 && d <= 31;
    }
    const md = half.match(/^(?:(\d{4})年)?(\d{1,2})月(?:(\d{1,2})日(?:(?:至|到)(\d{1,2})日)?)?$/);
    if (md) {
      if (!md[1] && /[0-9０-９年]/.test(prev)) return false;
      const m = Number(md[2]);
      const d = md[3] ? Number(md[3]) : 1;
      const d2 = md[4] ? Number(md[4]) : 1;
      return m >= 1 && m <= 12 && d >= 1 && d <= 31 && d2 >= 1 && d2 <= 31;
    }
    return true;
  }

  function isValidAmountMatch(token, fullText, index) {
    const t = token.trim();
    if (!t) return false;
    // 排除「公元」「纪元」「多元」「单元」误匹配（中文小写分支仅以一二...开头，不会含公/纪，但防御前面紧跟汉字词）
    if (/^[一二两三四五六七八九]元$/.test(t)) {
      const prev = index > 0 ? fullText[index - 1] : '';
      if (/[多单公纪上开]/.test(prev)) return false;
    }
    return true;
  }

  function scanMatches(text, regex, validator) {
    const out = [];
    if (!text) return out;
    const re = new RegExp(regex.source, regex.flags);
    let m;
    while ((m = re.exec(text)) !== null) {
      const val = m[0].trim();
      if (!val) continue;
      if (validator && !validator(val, text, m.index)) continue;
      out.push({ value: val, index: m.index, length: m[0].length });
    }
    return out;
  }

  function extractBindingClausesFromLine(line) {
    const results = [];
    if (!line || !RE_BINDING_CLAUSE.test(line)) return results;
    const sentences = line.split(/[。；;！？!?]+/);
    for (const sentence of sentences) {
      if (!RE_BINDING_CLAUSE.test(sentence)) continue;
      const parts = sentence.split(/[，,]+/);
      for (const part of parts) {
        const cleaned = part.trim();
        if (cleaned.length >= 4 && RE_BINDING_CLAUSE.test(cleaned)) {
          results.push(cleaned);
        }
      }
    }
    return results;
  }

  function normalizeCustomClauses(input) {
    if (!input) return [];
    const list = Array.isArray(input) ? input : String(input).split(/\r?\n|；|;/);
    const seen = new Set();
    const out = [];
    for (const item of list) {
      const s = String(item || '').trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
    return out;
  }

  function countSubstring(haystack, needle) {
    if (!haystack || !needle) return 0;
    let count = 0, pos = 0;
    while ((pos = haystack.indexOf(needle, pos)) !== -1) {
      count++;
      pos += needle.length;
    }
    return count;
  }

  function findFirstSalutation(body) {
    const lines = normLineBreaks(body).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t) continue;
      if (RE_SALUTATION.test(t) && !RE_SALUTATION_EXCLUDE.test(t)) {
        return { value: t, lineIndex: i };
      }
      break;
    }
    return null;
  }

  function extractSensitiveFields(rawDraft, options = {}) {
    const draft = normalizeDraft(rawDraft);
    const customClauses = normalizeCustomClauses(options.customClauses);
    const buckets = { docNo: [], amounts: [], dates: [], orgs: [], clauses: [] };

    const addStructured = (category, scope, field, label, rawValue) => {
      const value = String(rawValue ?? '').trim();
      if (!value) return;
      buckets[category].push({
        id: `${category}:${scope}.${field}`,
        category,
        scope,
        field,
        label,
        value,
        count: 1,
        lines: [],
      });
    };

    // 结构化元数据字段
    addStructured('docNo', 'form', 'docno', '发文字号', draft.form.docno);
    addStructured('dates', 'form', 'date', '成文日期', draft.form.date);
    addStructured('orgs', 'form', 'org', '发文单位', draft.form.org);
    addStructured('orgs', 'form', 'to', '主送单位', draft.form.to);
    addStructured('orgs', 'form', 'sign', '落款单位', draft.form.sign);
    addStructured('orgs', 'opts', 'cc', '抄送机关', draft.opts.cc);

    // 正文首行主送称谓
    const salutation = findFirstSalutation(draft.body);
    if (salutation) {
      buckets.orgs.push({
        id: 'orgs:body.salutation',
        category: 'orgs',
        scope: 'body',
        field: 'salutation',
        label: '正文主送称谓',
        value: salutation.value,
        count: 1,
        lines: [salutation.lineIndex + 1],
      });
    }

    // 文本扫描目标：正文 + 标题 + 会议要素 + 附件说明 + 主送（供字号引用）
    const textSources = [
      { field: 'body', labelPrefix: '正文', text: draft.body },
      { field: 'title', labelPrefix: '标题', text: String(draft.form.title || '') },
      { field: 'meta', labelPrefix: '会议要素', text: String(draft.form.meta || '') },
      { field: 'attachment', labelPrefix: '附件说明', text: String(draft.form.attachment || draft.opts.attachment || '') },
    ];

    const collectTextTokens = (category, label, regex, validator, extraSources = []) => {
      const map = new Map();
      const sources = [...textSources, ...extraSources];
      for (const src of sources) {
        if (!src.text) continue;
        const lines = normLineBreaks(src.text).split('\n');
        lines.forEach((line, idx) => {
          const hits = scanMatches(line, regex, validator);
          for (const hit of hits) {
            const key = `${src.field}\0${hit.value}`;
            if (!map.has(key)) {
              map.set(key, {
                id: `${category}:${src.field}:${hit.value}`,
                category,
                scope: 'text',
                field: src.field,
                label: src.field === 'body' ? label : `${src.labelPrefix}${label}`,
                value: hit.value,
                count: 0,
                lines: [],
              });
            }
            const entry = map.get(key);
            entry.count++;
            entry.lines.push(idx + 1);
          }
        });
      }
      for (const entry of map.values()) buckets[category].push(entry);
    };

    collectTextTokens('docNo', '引用字号', RE_DOCNO, null, [
      { field: 'to', labelPrefix: '主送', text: String(draft.form.to || '') },
    ]);
    collectTextTokens('amounts', '金额/比例', RE_AMOUNT, isValidAmountMatch);
    collectTextTokens('dates', '关键日期', RE_DATE, isValidDateMatch);

    // 自动提取关键条款编号与强约束短句（仅正文）
    const clauseMap = new Map();
    const customSet = new Set(customClauses);
    const bodyLines = draft.body ? draft.body.split('\n') : [];
    bodyLines.forEach((line, idx) => {
      for (const hit of scanMatches(line, RE_CLAUSE_NO)) {
        if (customSet.has(hit.value)) continue;
        const key = `auto:${hit.value}`;
        if (!clauseMap.has(key)) {
          clauseMap.set(key, {
            id: `clauses:body:${hit.value}`,
            category: 'clauses',
            scope: 'text',
            field: 'body',
            label: '条款编号',
            value: hit.value,
            count: 0,
            lines: [],
          });
        }
        clauseMap.get(key).count++;
        clauseMap.get(key).lines.push(idx + 1);
      }
      for (const clause of extractBindingClausesFromLine(line)) {
        if (customSet.has(clause)) continue;
        const key = `bind:${clause}`;
        if (!clauseMap.has(key)) {
          clauseMap.set(key, {
            id: `clauses:body:${clause}`,
            category: 'clauses',
            scope: 'text',
            field: 'body',
            label: '强约束条款',
            value: clause,
            count: 0,
            lines: [],
          });
        }
        clauseMap.get(key).count++;
        clauseMap.get(key).lines.push(idx + 1);
      }
    });
    for (const entry of clauseMap.values()) buckets.clauses.push(entry);

    // 自定义锁定短语（扫描全文：正文 + 标题 + 表单关键字段）
    const fullText = [
      draft.form.title || '',
      draft.form.org || '',
      draft.form.docno || '',
      draft.form.to || '',
      draft.form.meta || '',
      draft.form.sign || '',
      draft.form.date || '',
      draft.opts.cc || '',
      draft.form.attachment || draft.opts.attachment || '',
      draft.body,
    ].join('\n');

    for (const phrase of customClauses) {
      const cnt = countSubstring(fullText, phrase);
      const matchedLines = [];
      bodyLines.forEach((line, idx) => {
        if (line.includes(phrase)) matchedLines.push(idx + 1);
      });
      buckets.clauses.push({
        id: `clauses:custom:${phrase}`,
        category: 'clauses',
        scope: 'custom',
        field: matchedLines.length ? 'body' : 'document',
        label: '自定义锁定条款',
        value: phrase,
        count: Math.max(1, cnt),
        presentInBaseline: cnt > 0,
        lines: matchedLines,
      });
    }

    const all = CATEGORIES.flatMap((c) => buckets[c]);
    return {
      ...buckets,
      all,
      counts: Object.fromEntries(CATEGORIES.map((c) => [c, buckets[c].length])),
      total: all.length,
    };
  }

  // ---------- 行级 LCS Diff 与行内红黑字符切片 ----------
  function inlineSegments(before, after) {
    const left = Array.from(String(before ?? ''));
    const right = Array.from(String(after ?? ''));
    let start = 0;
    while (start < left.length && start < right.length && left[start] === right[start]) start++;
    let end = 0;
    while (
      start + end < left.length &&
      start + end < right.length &&
      left[left.length - 1 - end] === right[right.length - 1 - end]
    ) end++;
    const segs = [];
    const prefix = left.slice(0, start).join('');
    const rem = left.slice(start, left.length - end).join('');
    const add = right.slice(start, right.length - end).join('');
    const suffix = end > 0 ? left.slice(left.length - end).join('') : '';
    if (prefix) segs.push({ type: 'unchanged', text: prefix });
    if (rem) segs.push({ type: 'removed', text: rem });
    if (add) segs.push({ type: 'added', text: add });
    if (suffix) segs.push({ type: 'unchanged', text: suffix });
    return segs;
  }

  function diffLines(baseText, candText) {
    const a = baseText ? normLineBreaks(baseText).split('\n') : [];
    const b = candText ? normLineBreaks(candText).split('\n') : [];
    const MAX_CELLS = 500000;
    if ((a.length + 1) * (b.length + 1) > MAX_CELLS) {
      // 超大文稿降级为线性首尾对齐
      let s = 0;
      while (s < a.length && s < b.length && a[s] === b[s]) s++;
      let e = 0;
      while (s + e < a.length && s + e < b.length && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
      const ops = [];
      for (let i = 0; i < s; i++) ops.push({ same: true, before: [a[i]], after: [b[i]], lineBefore: i + 1, lineAfter: i + 1 });
      const rem = a.slice(s, a.length - e), add = b.slice(s, b.length - e);
      if (rem.length || add.length) ops.push({ same: false, before: rem, after: add, lineBefore: s + 1, lineAfter: s + 1 });
      for (let k = 0; k < e; k++) {
        ops.push({
          same: true,
          before: [a[a.length - e + k]],
          after: [b[b.length - e + k]],
          lineBefore: a.length - e + k + 1,
          lineAfter: b.length - e + k + 1,
        });
      }
      return ops;
    }

    const width = b.length + 1;
    const dp = new Uint16Array((a.length + 1) * width);
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        const k = i * width + j;
        dp[k] = a[i] === b[j] ? 1 + dp[k + width + 1] : Math.max(dp[k + width], dp[k + 1]);
      }
    }
    let i = 0, j = 0;
    const ops = [];
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) {
        ops.push({ same: true, before: [a[i]], after: [b[j]], lineBefore: i + 1, lineAfter: j + 1 });
        i++; j++;
        continue;
      }
      const fromI = i, fromJ = j;
      while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) break;
        const k = i * width + j;
        if (i < a.length && (j === b.length || dp[k + width] >= dp[k + 1])) i++;
        else j++;
      }
      const rem = a.slice(fromI, i);
      const add = b.slice(fromJ, j);
      if (rem.length === add.length) {
        for (let n = 0; n < rem.length; n++) {
          ops.push({
            same: false,
            before: [rem[n]],
            after: [add[n]],
            lineBefore: fromI + n + 1,
            lineAfter: fromJ + n + 1,
          });
        }
      } else {
        ops.push({ same: false, before: rem, after: add, lineBefore: fromI + 1, lineAfter: fromJ + 1 });
      }
    }
    return ops;
  }

  // ---------- 规范化锁配置 ----------
  function normalizeLockConfig(lockConfig = {}) {
    const cfg = lockConfig && typeof lockConfig === 'object' ? lockConfig : {};
    const enabled = cfg.enabled !== false;
    const categories = {};
    if (Array.isArray(cfg.lockedCategories)) {
      const set = new Set(cfg.lockedCategories);
      for (const c of CATEGORIES) categories[c] = set.has(c);
    } else {
      const rawCats = cfg.categories && typeof cfg.categories === 'object' ? cfg.categories : {};
      for (const c of CATEGORIES) categories[c] = rawCats[c] !== false;
    }
    const customClauses = normalizeCustomClauses(cfg.customClauses);
    const unlockedIds = new Set(Array.isArray(cfg.unlockedIds) ? cfg.unlockedIds.map(String) : []);
    const ignorePlaceholderSlots = !!cfg.ignorePlaceholderSlots;
    return { enabled, categories, customClauses, unlockedIds, ignorePlaceholderSlots };
  }

  function getFieldValue(draft, scope, field) {
    if (scope === 'form') return String(draft.form[field] ?? '').trim();
    if (scope === 'opts') {
      if (field === 'attachment') return String(draft.form.attachment || draft.opts.attachment || '').trim();
      return String(draft.opts[field] ?? '').trim();
    }
    return '';
  }

  function collectFullDocText(draft) {
    return [
      draft.form.title || '',
      draft.form.org || '',
      draft.form.docno || '',
      draft.form.to || '',
      draft.form.meta || '',
      draft.form.sign || '',
      draft.form.date || '',
      draft.opts.cc || '',
      draft.form.attachment || draft.opts.attachment || '',
      draft.body,
    ].join('\n');
  }

  // ---------- 核心验证：verifyFieldLocks ----------
  function verifyFieldLocks(rawBaseline, rawCandidate, rawLockConfig = {}) {
    const baseline = normalizeDraft(rawBaseline);
    const candidate = normalizeDraft(rawCandidate);
    const cfg = normalizeLockConfig(rawLockConfig);

    const baseAnchors = extractSensitiveFields(baseline, { customClauses: cfg.customClauses });
    const candAnchors = extractSensitiveFields(candidate, { customClauses: cfg.customClauses });
    const lineOps = diffLines(baseline.body, candidate.body);

    const violations = [];
    const unlockedChanges = [];
    const inventory = [];
    const violatedByField = new Map(); // 'form:docno' -> [violationId]
    const violatedBodyLines = new Map(); // lineBefore -> [violationId]

    const markFieldViolation = (key, id) => {
      if (!violatedByField.has(key)) violatedByField.set(key, []);
      violatedByField.get(key).push(id);
    };
    const markBodyLineViolation = (lineNo, id) => {
      if (!violatedBodyLines.has(lineNo)) violatedBodyLines.set(lineNo, []);
      violatedBodyLines.get(lineNo).push(id);
    };

    const byCategory = Object.fromEntries(
      CATEGORIES.map((c) => [c, { total: 0, intact: 0, violations: 0, unlocked: 0 }])
    );

    // 预建候选文本锚点索引（按 category + field -> Map(value -> entry)）
    const candTextIndex = new Map();
    for (const cat of ['docNo', 'amounts', 'dates', 'clauses']) {
      for (const item of candAnchors[cat]) {
        if (item.scope !== 'text') continue;
        const mapKey = `${cat}\0${item.field}`;
        if (!candTextIndex.has(mapKey)) candTextIndex.set(mapKey, new Map());
        candTextIndex.get(mapKey).set(item.value, item);
      }
    }
    const baseTextIndex = new Map();
    for (const cat of ['docNo', 'amounts', 'dates', 'clauses']) {
      for (const item of baseAnchors[cat]) {
        if (item.scope !== 'text') continue;
        const mapKey = `${cat}\0${item.field}`;
        if (!baseTextIndex.has(mapKey)) baseTextIndex.set(mapKey, new Map());
        baseTextIndex.get(mapKey).set(item.value, item);
      }
    }

    // 寻找配对变更行中的同类替换值
    function findPairedReplacement(anchor) {
      if (anchor.field !== 'body') {
        const candVal = anchor.field === 'attachment'
          ? getFieldValue(candidate, 'opts', 'attachment')
          : getFieldValue(candidate, 'form', anchor.field);
        const reMap = { docNo: RE_DOCNO, amounts: RE_AMOUNT, dates: RE_DATE };
        const re = reMap[anchor.category];
        if (!re || !candVal) return null;
        const baseSet = baseTextIndex.get(`${anchor.category}\0${anchor.field}`) || new Map();
        const hits = scanMatches(candVal, re, anchor.category === 'dates' ? isValidDateMatch : null);
        for (const h of hits) {
          const baseEntry = baseSet.get(h.value);
          if (!baseEntry) return h.value;
        }
        return null;
      }

      const reMap = { docNo: RE_DOCNO, amounts: RE_AMOUNT, dates: RE_DATE, clauses: RE_CLAUSE_NO };
      const re = reMap[anchor.category];
      const baseSet = baseTextIndex.get(`${anchor.category}\0body`) || new Map();
      const candSet = candTextIndex.get(`${anchor.category}\0body`) || new Map();

      // 优先在对齐的变更块内找替换值
      for (const op of lineOps) {
        if (op.same || !op.before.length || !op.after.length) continue;
        const beforeText = op.before.join('\n');
        const afterText = op.after.join('\n');
        if (!beforeText.includes(anchor.value)) continue;
        if (anchor.category === 'clauses' && anchor.label !== '条款编号') {
          return afterText.trim();
        }
        if (re) {
          const hits = scanMatches(
            afterText,
            re,
            anchor.category === 'dates' ? isValidDateMatch : anchor.category === 'amounts' ? isValidAmountMatch : null
          );
          for (const h of hits) {
            const bCnt = baseSet.get(h.value)?.count || 0;
            const cCnt = candSet.get(h.value)?.count || 0;
            if (cCnt > bCnt || !beforeText.includes(h.value)) return h.value;
          }
        }
      }

      // 若行位置移动，在全局新增同类别项中寻找候选
      if (re) {
        for (const [val, entry] of candSet.entries()) {
          const bCnt = baseSet.get(val)?.count || 0;
          if (entry.count > bCnt) return val;
        }
      }
      return null;
    }

    const candFullText = collectFullDocText(candidate);
    const candSalutation = findFirstSalutation(candidate.body);

    for (const anchor of baseAnchors.all) {
      if (cfg.ignorePlaceholderSlots && hasTemplateSlot(anchor.value)) {
        continue;
      }

      const categoryActive = cfg.enabled && cfg.categories[anchor.category] !== false;
      const explicitlyUnlocked = cfg.unlockedIds.has(anchor.id);
      const isLocked = categoryActive && !explicitlyUnlocked;

      if (categoryActive) {
        byCategory[anchor.category].total++;
        if (explicitlyUnlocked) byCategory[anchor.category].unlocked++;
      }

      let status = 'intact';
      let actual = anchor.value;
      let actualCount = anchor.count;

      if (anchor.scope === 'form' || anchor.scope === 'opts') {
        const cur = getFieldValue(candidate, anchor.scope, anchor.field);
        if (cur !== anchor.value) {
          status = cur ? 'modified' : 'removed';
          actual = cur || null;
          actualCount = cur ? 1 : 0;
        }
      } else if (anchor.scope === 'body' && anchor.field === 'salutation') {
        const cur = candSalutation ? candSalutation.value : '';
        if (cur !== anchor.value) {
          status = cur ? 'modified' : 'removed';
          actual = cur || null;
          actualCount = cur ? 1 : 0;
        }
      } else if (anchor.scope === 'custom') {
        const curCount = countSubstring(candFullText, anchor.value);
        actualCount = curCount;
        if (curCount === 0) {
          // 查找基准所在行是否被改写
          let modifiedLine = null;
          for (const op of lineOps) {
            if (!op.same && op.before.join('\n').includes(anchor.value) && op.after.length) {
              modifiedLine = op.after.join('\n').trim();
              break;
            }
          }
          status = modifiedLine ? 'modified' : 'removed';
          actual = modifiedLine || null;
        } else if (anchor.presentInBaseline && curCount !== anchor.count) {
          status = 'count_changed';
          actual = `出现 ${curCount} 处（基准 ${anchor.count} 处）`;
        }
      } else if (anchor.scope === 'text') {
        const candMap = candTextIndex.get(`${anchor.category}\0${anchor.field}`);
        const candEntry = candMap ? candMap.get(anchor.value) : null;
        const curCount = candEntry ? candEntry.count : 0;
        actualCount = curCount;
        if (curCount === 0) {
          const replacement = findPairedReplacement(anchor);
          status = replacement ? 'modified' : 'removed';
          actual = replacement || null;
        } else if (curCount !== anchor.count) {
          const replacement = findPairedReplacement(anchor);
          status = 'count_changed';
          actual = replacement
            ? `${replacement}（基准 ${anchor.count} 处，现存 ${curCount} 处）`
            : `剩余 ${curCount} 处（基准 ${anchor.count} 处）`;
        }
      }

      inventory.push({
        id: anchor.id,
        category: anchor.category,
        categoryLabel: CATEGORY_META[anchor.category].label,
        scope: anchor.scope,
        field: anchor.field,
        label: anchor.label,
        expected: anchor.value,
        expectedCount: anchor.count,
        actual,
        actualCount,
        locked: isLocked,
        explicitlyUnlocked,
        status,
        lines: anchor.lines || [],
      });

      if (status === 'intact') {
        if (isLocked) byCategory[anchor.category].intact++;
      } else if (isLocked) {
        byCategory[anchor.category].violations++;
        const violation = {
          id: anchor.id,
          category: anchor.category,
          categoryLabel: CATEGORY_META[anchor.category].label,
          scope: anchor.scope,
          field: anchor.field,
          label: anchor.label,
          expected: anchor.value,
          actual,
          expectedCount: anchor.count,
          actualCount,
          status,
          lines: anchor.lines || [],
        };
        violations.push(violation);
        if (anchor.scope === 'form' || anchor.scope === 'opts') {
          markFieldViolation(`${anchor.scope}:${anchor.field}`, anchor.id);
        } else if (anchor.field !== 'body' && anchor.field !== 'document') {
          markFieldViolation(`form:${anchor.field}`, anchor.id);
        } else {
          for (const ln of anchor.lines || []) markBodyLineViolation(ln, anchor.id);
        }
      } else {
        unlockedChanges.push({
          scope: anchor.scope,
          field: anchor.field,
          label: anchor.label,
          category: anchor.category,
          before: anchor.value,
          after: actual || '',
          reason: explicitlyUnlocked ? 'explicitly_unlocked' : 'category_unlocked',
        });
      }
    }

    // 构建结构化元数据 + 正文红黑 diffHunks
    const diffHunks = [];
    const seenUnlockedKeys = new Set(unlockedChanges.map((u) => `${u.scope}:${u.field}:${u.before}`));

    for (const meta of STRUCTURED_FIELDS) {
      const before = getFieldValue(baseline, meta.scope, meta.field);
      const after = getFieldValue(candidate, meta.scope, meta.field);
      if (!before && !after) continue;
      const key = `${meta.scope}:${meta.field}`;
      const vIds = violatedByField.get(key) || [];
      if (before === after) {
        diffHunks.push({
          scope: meta.scope,
          field: meta.field,
          label: meta.label,
          type: 'unchanged',
          text: before,
          locked: false,
          violationIds: [],
        });
      } else {
        const segs = before && after ? inlineSegments(before, after) : null;
        if (before) {
          diffHunks.push({
            scope: meta.scope,
            field: meta.field,
            label: meta.label,
            type: 'removed',
            text: before,
            pairId: key,
            locked: vIds.length > 0,
            violationIds: [...vIds],
            segments: segs,
          });
        }
        if (after) {
          diffHunks.push({
            scope: meta.scope,
            field: meta.field,
            label: meta.label,
            type: 'added',
            text: after,
            pairId: key,
            locked: vIds.length > 0,
            violationIds: [...vIds],
            segments: segs,
          });
        }
        if (!vIds.length && !seenUnlockedKeys.has(`${key}:${before}`)) {
          unlockedChanges.push({
            scope: meta.scope,
            field: meta.field,
            label: meta.label,
            category: meta.category,
            before,
            after,
            reason: 'unlocked_field',
          });
        }
      }
    }

    // 正文红黑 diffHunks
    let pairSeq = 0;
    for (const op of lineOps) {
      if (op.same) {
        diffHunks.push({
          scope: 'body',
          field: 'body',
          label: `正文第 ${op.lineBefore} 行`,
          lineBefore: op.lineBefore,
          lineAfter: op.lineAfter,
          type: 'unchanged',
          text: op.before[0],
          locked: false,
          violationIds: [],
        });
        continue;
      }
      pairSeq++;
      const pairId = `body:${pairSeq}`;
      const vIds = [];
      for (let k = 0; k < op.before.length; k++) {
        const ids = violatedBodyLines.get(op.lineBefore + k);
        if (ids) vIds.push(...ids);
      }
      const uniqueVIds = [...new Set(vIds)];
      const beforeJoined = op.before.join('\n');
      const afterJoined = op.after.join('\n');
      const segs = op.before.length === 1 && op.after.length === 1
        ? inlineSegments(beforeJoined, afterJoined)
        : null;

      op.before.forEach((line, idx) => {
        diffHunks.push({
          scope: 'body',
          field: 'body',
          label: `正文第 ${op.lineBefore + idx} 行`,
          lineBefore: op.lineBefore + idx,
          lineAfter: null,
          type: 'removed',
          text: line,
          pairId,
          locked: uniqueVIds.length > 0,
          violationIds: uniqueVIds,
          segments: segs,
        });
      });
      op.after.forEach((line, idx) => {
        diffHunks.push({
          scope: 'body',
          field: 'body',
          label: `正文第 ${op.lineAfter + idx} 行`,
          lineBefore: null,
          lineAfter: op.lineAfter + idx,
          type: 'added',
          text: line,
          pairId,
          locked: uniqueVIds.length > 0,
          violationIds: uniqueVIds,
          segments: segs,
        });
      });

      if (!uniqueVIds.length) {
        unlockedChanges.push({
          scope: 'body',
          field: 'body',
          label: op.before.length ? `正文第 ${op.lineBefore} 行` : `正文新增第 ${op.lineAfter} 行`,
          category: null,
          before: beforeJoined,
          after: afterJoined,
          reason: 'unlocked_content',
        });
      }
    }

    const blocked = violations.length > 0;
    const lockedActive = inventory.filter((x) => x.locked);
    const summary = {
      verdict: blocked ? 'BLOCKED' : lockedActive.length ? 'PASS' : 'NOT_CHECKED',
      verdictText: blocked
        ? `已阻断：检测到 ${violations.length} 项锁定字段被篡改或删除`
        : lockedActive.length
          ? `通过：全部 ${lockedActive.length} 项锁定字段保持一致`
          : '未核查：未启用字段锁或没有适用的锁定锚点',
      lockedTotal: lockedActive.length,
      lockedIntact: lockedActive.filter((x) => x.status === 'intact').length,
      violationCount: violations.length,
      unlockedChangeCount: unlockedChanges.length,
      explicitlyUnlockedCount: inventory.filter((x) => x.explicitlyUnlocked).length,
      byCategory,
    };

    const result = {
      ok: !blocked,
      blocked,
      violations,
      diffHunks,
      unlockedChanges,
      inventory,
      summary,
    };

    // 供离线留痕单生成时自动计算确定性 SHA-256（不可枚举，避免干扰 deepEqual）
    Object.defineProperty(result, '_canonical', {
      value: {
        baseline: canonicalizeDraft(baseline),
        candidate: canonicalizeDraft(candidate),
        docTitle: candidate.form.title || baseline.form.title || '',
        wzName: candidate.wz?.name || baseline.wz?.name || '',
      },
      enumerable: false,
    });

    return result;
  }

  // ---------- 恢复原值与解锁控制 ----------
  function revertViolation(rawBaseline, rawCandidate, violation) {
    const baseline = normalizeDraft(rawBaseline);
    const next = cloneDraft(rawCandidate);
    if (!violation) return next;

    if (violation.scope === 'form') {
      next.form[violation.field] = baseline.form[violation.field] ?? '';
      return next;
    }
    if (violation.scope === 'opts') {
      if (violation.field === 'attachment' && baseline.form.attachment) {
        next.form.attachment = baseline.form.attachment;
      } else {
        next.opts[violation.field] = baseline.opts[violation.field] ?? '';
      }
      return next;
    }
    if (violation.scope === 'body' && violation.field === 'salutation') {
      const baseSal = findFirstSalutation(baseline.body);
      if (!baseSal) return next;
      const lines = next.body ? next.body.split('\n') : [];
      const curSal = findFirstSalutation(next.body);
      if (curSal) lines[curSal.lineIndex] = baseSal.value;
      else lines.unshift(baseSal.value);
      next.body = lines.join('\n');
      return next;
    }
    if (violation.scope === 'text' && violation.field !== 'body') {
      if (violation.field === 'attachment') {
        if (baseline.form.attachment) next.form.attachment = baseline.form.attachment;
        else next.opts.attachment = baseline.opts.attachment ?? '';
      } else {
        next.form[violation.field] = baseline.form[violation.field] ?? '';
      }
      return next;
    }

    // 正文文本 / 自定义条款恢复：优先局部替换（保留同行其他非锁定改动），否则按对齐块还原基准行
    const expected = String(violation.expected || '');
    const needCount = violation.expectedCount || 1;
    if (expected && countSubstring(next.body, expected) >= needCount && violation.scope !== 'custom') {
      return next;
    }
    const ops = diffLines(baseline.body, next.body);
    const outLines = [];
    let restored = false;
    const actualToken = violation.status === 'modified' && typeof violation.actual === 'string'
      ? violation.actual
      : null;

    for (const op of ops) {
      if (op.same) {
        outLines.push(...op.after);
        continue;
      }
      const beforeContains = op.before.some((l) => l.includes(expected));
      if (!beforeContains) {
        outLines.push(...op.after);
        continue;
      }
      if (
        actualToken &&
        op.before.length === 1 &&
        op.after.length === 1 &&
        op.after[0].includes(actualToken) &&
        violation.label !== '强约束条款' &&
        violation.scope !== 'custom'
      ) {
        outLines.push(op.after[0].replace(actualToken, expected));
        restored = true;
      } else if (op.before.length > op.after.length && op.after.length > 0 && violation.status === 'removed') {
        // 保留相邻行的非锁定改动，仅按相对位置插回被删去的含锁定字段基准行
        const merged = [...op.after];
        op.before.forEach((bLine, idx) => {
          if (bLine.includes(expected) && !merged.includes(bLine)) {
            const insertAt = Math.min(idx, merged.length);
            merged.splice(insertAt, 0, bLine);
            restored = true;
          }
        });
        outLines.push(...merged);
      } else {
        outLines.push(...op.before);
        restored = true;
      }
    }

    if (!restored && violation.scope === 'custom') {
      // 如果自定义条款在结构化字段中，恢复对应结构化字段
      for (const meta of STRUCTURED_FIELDS) {
        const baseVal = getFieldValue(baseline, meta.scope, meta.field);
        if (baseVal.includes(expected)) {
          if (meta.scope === 'form') next.form[meta.field] = baseVal;
          else next.opts[meta.field] = baseVal;
          restored = true;
        }
      }
    }

    if (restored && outLines.length) {
      next.body = outLines.join('\n');
    } else if (!restored && expected && countSubstring(next.body, expected) < needCount && baseline.body.includes(expected)) {
      next.body = baseline.body;
    }
    return next;
  }

  function revertAllViolations(rawBaseline, rawCandidate, violations) {
    let current = cloneDraft(rawCandidate);
    for (const v of violations || []) {
      current = revertViolation(rawBaseline, current, v);
    }
    return current;
  }

  function unlockViolation(lockConfig, violationId) {
    const cfg = normalizeLockConfig(lockConfig);
    const nextIds = new Set(cfg.unlockedIds);
    if (violationId) nextIds.add(String(violationId));
    return {
      enabled: cfg.enabled,
      categories: { ...cfg.categories },
      customClauses: [...cfg.customClauses],
      unlockedIds: [...nextIds],
      ignorePlaceholderSlots: cfg.ignorePlaceholderSlots,
    };
  }

  function relockViolation(lockConfig, violationId) {
    const cfg = normalizeLockConfig(lockConfig);
    const nextIds = new Set(cfg.unlockedIds);
    nextIds.delete(String(violationId));
    return {
      enabled: cfg.enabled,
      categories: { ...cfg.categories },
      customClauses: [...cfg.customClauses],
      unlockedIds: [...nextIds],
      ignorePlaceholderSlots: cfg.ignorePlaceholderSlots,
    };
  }

  // ---------- 批量套打与补发漂移检查 ----------
  function verifyBatchLetters(baselineTemplate, letters, lockConfig = {}) {
    const cfg = { ...lockConfig, ignorePlaceholderSlots: true };
    const results = [];
    for (const letter of letters || []) {
      const candidate = letter.cfg || letter;
      const res = verifyFieldLocks(baselineTemplate, candidate, cfg);
      results.push({ id: letter.id || '', rowNo: letter.rowNo || null, result: res });
    }
    const blockedItems = results.filter((r) => r.result.blocked);
    return {
      ok: blockedItems.length === 0,
      blocked: blockedItems.length > 0,
      totalChecked: results.length,
      blockedCount: blockedItems.length,
      blockedItems,
      results,
    };
  }

  function verifyBatchReissue(previousLetters, currentLetters, lockConfig = {}) {
    const prevMap = previousLetters instanceof Map
      ? previousLetters
      : new Map((previousLetters || []).map((l) => [l.id, l]));
    const cfg = { ...lockConfig, ignorePlaceholderSlots: false };
    const results = [];
    for (const cur of currentLetters || []) {
      const prev = prevMap.get(cur.id);
      if (!prev) continue;
      const res = verifyFieldLocks(prev.cfg || prev, cur.cfg || cur, cfg);
      results.push({ id: cur.id, rowNo: cur.rowNo || null, result: res });
    }
    const blockedItems = results.filter((r) => r.result.blocked);
    return {
      ok: blockedItems.length === 0,
      blocked: blockedItems.length > 0,
      totalChecked: results.length,
      blockedCount: blockedItems.length,
      blockedItems,
      results,
    };
  }

  // ---------- 红黑合规审查留痕单（Markdown & 自包含 HTML） ----------
  async function buildAuditMeta(baseline, candidate, extra = {}) {
    const baselineHash = extra.baselineHash || await computeDraftHash(baseline);
    const candidateHash = extra.candidateHash || await computeDraftHash(candidate);
    const timestamp = extra.timestamp || new Date().toISOString();
    const base = normalizeDraft(baseline);
    const cand = normalizeDraft(candidate);
    return {
      docTitle: extra.docTitle || cand.form.title || base.form.title || '未命名文稿',
      wzName: extra.wzName || cand.wz?.name || base.wz?.name || '公文草稿',
      source: extra.source || '本地合规审查',
      timestamp,
      baselineHash,
      candidateHash,
    };
  }

  function resolveAuditMeta(result, meta = {}) {
    const canon = result && result._canonical ? result._canonical : null;
    const baselineHash = meta.baselineHash
      || (meta.baseline ? sha256SyncFallback(canonicalizeDraft(meta.baseline)) : null)
      || (canon ? sha256SyncFallback(canon.baseline) : sha256SyncFallback(''));
    const candidateHash = meta.candidateHash
      || (meta.candidate ? sha256SyncFallback(canonicalizeDraft(meta.candidate)) : null)
      || (canon ? sha256SyncFallback(canon.candidate) : sha256SyncFallback(''));
    const timestamp = meta.timestamp || new Date().toISOString();
    const docTitle = meta.docTitle || (canon && canon.docTitle) || '未命名文稿';
    const wzName = meta.wzName || (canon && canon.wzName) || '公文草稿';
    const source = meta.source || '本地合规审查';
    const auditSeed = JSON.stringify({
      version: VERSION,
      verdict: result.summary?.verdict || (result.blocked ? 'BLOCKED' : 'NOT_CHECKED'),
      baselineHash,
      candidateHash,
      violations: (result.violations || []).map((v) => [v.id, v.status, v.expected, v.actual]),
    });
    const auditHash = meta.auditHash || sha256SyncFallback(auditSeed);
    return { docTitle, wzName, source, timestamp, baselineHash, candidateHash, auditHash };
  }

  const STATUS_LABEL = {
    intact: '一致',
    modified: '已修改',
    removed: '已删除',
    count_changed: '数量变化',
  };

  function mdEscape(s) {
    return String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
  }

  function htmlEscape(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function groupChangedHunks(diffHunks) {
    const rows = [];
    const hunks = diffHunks || [];
    for (let i = 0; i < hunks.length; i++) {
      const h = hunks[i];
      if (h.type === 'unchanged') continue;
      if (h.type === 'removed' && h.pairId && hunks[i + 1] && hunks[i + 1].type === 'added' && hunks[i + 1].pairId === h.pairId) {
        const remLines = [h.text];
        const addLines = [];
        let locked = h.locked;
        const label = h.label;
        let j = i + 1;
        while (j < hunks.length && hunks[j].pairId === h.pairId) {
          if (hunks[j].type === 'removed') remLines.push(hunks[j].text);
          if (hunks[j].type === 'added') addLines.push(hunks[j].text);
          locked = locked || hunks[j].locked;
          j++;
        }
        rows.push({ label, kind: 'modified', before: remLines.join('\n'), after: addLines.join('\n'), locked });
        i = j - 1;
      } else if (h.type === 'removed') {
        rows.push({ label: h.label, kind: 'removed', before: h.text, after: '', locked: h.locked });
      } else if (h.type === 'added') {
        rows.push({ label: h.label, kind: 'added', before: '', after: h.text, locked: h.locked });
      }
    }
    return rows;
  }

  function auditVerdict(result) {
    if (result.blocked) return ['BLOCKED', '已阻断'];
    return result.summary?.verdict === 'PASS'
      ? ['PASS', '审查通过（仅限已锁定字段）']
      : ['NOT_CHECKED', '未核查'];
  }

  function renderAuditReportMarkdown(result, meta = {}) {
    const m = resolveAuditMeta(result, meta);
    const [code, label] = auditVerdict(result);
    const lines = [
      '# 一纸成文 · 红黑合规审查留痕单',
      '',
      `- **审查结论**：\`${code}\` — ${label}`,
      `- **审查摘要**：${result.summary?.verdictText || ''}`,
      `- **文稿标题**：${m.docTitle}`,
      `- **文种**：${m.wzName}`,
      `- **审查场景**：${m.source}`,
      `- **审查时间（UTC）**：${m.timestamp}`,
      `- **基准稿 SHA-256**：\`${m.baselineHash}\``,
      `- **候选稿 SHA-256**：\`${m.candidateHash}\``,
      `- **审查输入摘要 SHA-256（非文件签名）**：\`${m.auditHash}\``,
      '',
      '## 一、阻断项明细',
      '',
    ];

    if (!result.violations || !result.violations.length) {
      lines.push(code === 'PASS' ? '无阻断项，全部已锁定字段与基准稿一致。' : '本次未核查字段，不能据此放行。');
    } else {
      lines.push('| 类别 | 字段/位置 | 状态 | 基准原值（红） | 当前候选值（黑） |');
      lines.push('| --- | --- | --- | --- | --- |');
      for (const v of result.violations) {
        const exp = `~~${mdEscape(v.expected)}~~`;
        const act = v.actual ? `**${mdEscape(v.actual)}**` : '（已删除）';
        lines.push(`| ${mdEscape(v.categoryLabel || v.category)} | ${mdEscape(v.label)} | ${STATUS_LABEL[v.status] || v.status} | ${exp} | ${act} |`);
      }
    }

    lines.push('', '## 二、锁定字段清单', '');
    const inv = result.inventory || [];
    if (!inv.length) {
      lines.push(result.redacted ? '字段清单已隐去。' : '当前基准稿未检测到或未配置锁定锚点。');
    } else {
      lines.push('| 类别 | 项名 | 基准值 | 锁定状态 | 核对结果 |');
      lines.push('| --- | --- | --- | --- | --- |');
      for (const item of inv) {
        const lockState = item.explicitlyUnlocked ? '人工解锁放行' : item.locked ? '已锁定' : '未锁定';
        lines.push(`| ${mdEscape(item.categoryLabel)} | ${mdEscape(item.label)} | ${mdEscape(item.expected)} | ${lockState} | ${STATUS_LABEL[item.status] || item.status} |`);
      }
    }

    lines.push('', '## 三、红黑合规对照表', '');
    const diffRows = groupChangedHunks(result.diffHunks);
    if (!diffRows.length) {
      lines.push(result.redacted ? '文字差异已隐去。' : '基准稿与候选稿无差异。');
    } else {
      lines.push('| 位置/字段 | 判定 | 基准原文（红字删除） | 候选文本（黑字新增/改写） |');
      lines.push('| --- | --- | --- | --- |');
      for (const row of diffRows) {
        const badge = row.locked ? '**[阻断-锁定字段]**' : '[允许-非锁定变更]';
        const beforeCell = row.before ? `~~${mdEscape(row.before)}~~` : '—';
        const afterCell = row.after ? `**${mdEscape(row.after)}**` : '—';
        lines.push(`| ${mdEscape(row.label)} | ${badge} | ${beforeCell} | ${afterCell} |`);
      }
    }

    lines.push(
      '',
      '---',
      '',
      '> 本留痕单由「一纸成文」在本机离线生成，所有 SHA-256 摘要均基于规范化文稿内容计算，不上传任何服务器。本单用于改稿防误改留痕，不等同于单位公文审批或法定数字签名。',
      ''
    );
    return lines.join('\n');
  }

  function renderAuditReportHtml(result, meta = {}) {
    const m = resolveAuditMeta(result, meta);
    const isBlocked = !!result.blocked;
    const [code, label] = auditVerdict(result);
    const diffRows = groupChangedHunks(result.diffHunks);
    const inv = result.inventory || [];
    const violations = result.violations || [];

    const violationRows = violations.length
      ? violations.map((v) => `
        <tr class="row-blocked">
          <td><span class="tag tag-cat">${htmlEscape(v.categoryLabel || v.category)}</span></td>
          <td>${htmlEscape(v.label)}</td>
          <td><span class="tag tag-err">${htmlEscape(STATUS_LABEL[v.status] || v.status)}</span></td>
          <td><del class="red">${htmlEscape(v.expected)}</del></td>
          <td>${v.actual ? `<strong class="blk">${htmlEscape(v.actual)}</strong>` : '<span class="muted">（已删除）</span>'}</td>
        </tr>`).join('')
      : '<tr><td colspan="5" class="empty">' + (code === 'PASS' ? '无阻断项，全部锁定字段保持一致。' : '本次未核查字段，不能据此放行。') + '</td></tr>';

    const inventoryRows = inv.length
      ? inv.map((item) => {
        const lockLabel = item.explicitlyUnlocked ? '人工解锁放行' : item.locked ? '已锁定' : '未锁定';
        const resCls = item.status === 'intact' ? 'tag-ok' : item.locked ? 'tag-err' : 'tag-warn';
        return `
        <tr>
          <td>${htmlEscape(item.categoryLabel)}</td>
          <td>${htmlEscape(item.label)}</td>
          <td>${htmlEscape(item.expected)}</td>
          <td>${htmlEscape(lockLabel)}</td>
          <td><span class="tag ${resCls}">${htmlEscape(STATUS_LABEL[item.status] || item.status)}</span></td>
        </tr>`;
      }).join('')
      : '<tr><td colspan="5" class="empty">' + (result.redacted ? '字段清单已隐去。' : '未配置锁定字段。') + '</td></tr>';

    const diffTableRows = diffRows.length
      ? diffRows.map((row) => `
        <tr class="${row.locked ? 'row-blocked' : ''}">
          <td>${htmlEscape(row.label)}</td>
          <td><span class="tag ${row.locked ? 'tag-err' : 'tag-ok'}">${row.locked ? '阻断 · 锁定字段' : '允许 · 非锁定变更'}</span></td>
          <td>${row.before ? `<del class="red">${htmlEscape(row.before)}</del>` : '<span class="muted">—</span>'}</td>
          <td>${row.after ? `<strong class="blk">${htmlEscape(row.after)}</strong>` : '<span class="muted">—</span>'}</td>
        </tr>`).join('')
      : '<tr><td colspan="4" class="empty">' + (result.redacted ? '文字差异已隐去。' : '基准稿与候选稿内容完全一致。') + '</td></tr>';

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>红黑合规审查留痕单 - ${htmlEscape(m.docTitle)}</title>
<style>
  :root { --red:#B42318; --red-bg:#FBEAE9; --ink:#1C1917; --ink2:#57534E; --bg:#F5F5F4; --line:#E7E5E4; --ok:#15803D; --ok-bg:#DCFCE7; --warn:#B45309; --warn-bg:#FEF3C7; }
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif; background:var(--bg); color:var(--ink); font-size:13px; line-height:1.65; padding:24px; }
  .sheet { max-width:960px; margin:0 auto; background:#fff; border:1px solid var(--line); border-top:4px solid var(--red); border-radius:10px; padding:28px 32px; }
  header { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; border-bottom:1px solid var(--line); padding-bottom:16px; margin-bottom:20px; }
  h1 { font-size:20px; letter-spacing:.5px; }
  .sub { color:var(--ink2); font-size:12px; margin-top:4px; }
  .verdict { font-size:14px; font-weight:700; padding:6px 14px; border-radius:999px; white-space:nowrap; }
  .verdict-pass { background:var(--ok-bg); color:var(--ok); }
  .verdict-blocked { background:var(--red-bg); color:var(--red); }
  .meta { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px 20px; background:var(--bg); border-radius:8px; padding:14px 16px; margin-bottom:22px; font-size:12px; }
  .meta dt { color:var(--ink2); }
  .meta dd { font-weight:600; word-break:break-all; }
  .mono { font-family:ui-monospace,"SF Mono",Consolas,monospace; font-size:11px; }
  h2 { font-size:15px; margin:20px 0 10px; padding-left:10px; border-left:3px solid var(--red); }
  table { width:100%; border-collapse:collapse; margin-bottom:16px; font-size:12px; }
  th, td { border:1px solid var(--line); padding:8px 10px; text-align:left; vertical-align:top; word-break:break-word; }
  th { background:var(--bg); font-weight:600; color:var(--ink2); }
  .row-blocked { background:#FFF7F6; }
  .red { color:var(--red); background:var(--red-bg); text-decoration:line-through; padding:1px 4px; border-radius:3px; white-space:pre-wrap; }
  .blk { color:var(--ink); background:var(--warn-bg); font-weight:700; padding:1px 4px; border-radius:3px; white-space:pre-wrap; }
  .muted { color:#A8A29E; }
  .empty { text-align:center; color:var(--ink2); padding:14px; }
  .tag { display:inline-block; font-size:11px; font-weight:600; padding:2px 8px; border-radius:999px; }
  .tag-err { background:var(--red-bg); color:var(--red); }
  .tag-ok { background:var(--ok-bg); color:var(--ok); }
  .tag-warn { background:var(--warn-bg); color:var(--warn); }
  .tag-cat { background:var(--bg); color:var(--ink); border:1px solid var(--line); }
  footer { margin-top:24px; padding-top:12px; border-top:1px solid var(--line); color:var(--ink2); font-size:11px; }
  @media print { body { background:#fff; padding:0; } .sheet { border:none; border-top:3px solid var(--red); padding:12px 0; } }
</style>
</head>
<body>
<article class="sheet">
  <header>
    <div>
      <h1>一纸成文 · 红黑合规审查留痕单</h1>
      <p class="sub">${htmlEscape(result.summary?.verdictText || '')}</p>
    </div>
    <span class="verdict ${isBlocked ? 'verdict-blocked' : code === 'PASS' ? 'verdict-pass' : ''}">${code} · ${label}</span>
  </header>
  <dl class="meta">
    <div><dt>文稿标题</dt><dd>${htmlEscape(m.docTitle)}</dd></div>
    <div><dt>文种 / 场景</dt><dd>${htmlEscape(m.wzName)} · ${htmlEscape(m.source)}</dd></div>
    <div><dt>审查时间（UTC）</dt><dd class="mono">${htmlEscape(m.timestamp)}</dd></div>
    <div><dt>审查输入摘要 SHA-256（非文件签名）</dt><dd class="mono">${htmlEscape(m.auditHash)}</dd></div>
    <div><dt>基准稿 SHA-256</dt><dd class="mono">${htmlEscape(m.baselineHash)}</dd></div>
    <div><dt>候选稿 SHA-256</dt><dd class="mono">${htmlEscape(m.candidateHash)}</dd></div>
  </dl>
  <h2>一、阻断项明细（${violations.length}）</h2>
  <table>
    <thead><tr><th>类别</th><th>字段/位置</th><th>状态</th><th>基准原值（红）</th><th>当前候选值（黑）</th></tr></thead>
    <tbody>${violationRows}</tbody>
  </table>
  <h2>二、锁定字段清单（${inv.length}）</h2>
  <table>
    <thead><tr><th>类别</th><th>项名</th><th>基准值</th><th>锁定状态</th><th>核对结果</th></tr></thead>
    <tbody>${inventoryRows}</tbody>
  </table>
  <h2>三、红黑合规对照表（${result.redacted ? '已隐去' : diffRows.length + ' 处差异'}）</h2>
  <table>
    <thead><tr><th>位置/字段</th><th>判定</th><th>基准原文（红字删除）</th><th>候选文本（黑字新增/改写）</th></tr></thead>
    <tbody>${diffTableRows}</tbody>
  </table>
  <footer>本留痕单由「一纸成文」100% 离线在本地生成，摘要按规范化文稿内容计算，不上传任何服务器。不等同于公文审批或法定数字签名。</footer>
</article>
</body>
</html>`;
  }

  const api = {
    VERSION,
    CATEGORIES,
    CATEGORY_META,
    normalizeDraft,
    canonicalizeDraft,
    sha256Hex,
    computeDraftHash,
    extractSensitiveFields,
    verifyFieldLocks,
    revertViolation,
    revertAllViolations,
    unlockViolation,
    relockViolation,
    verifyBatchLetters,
    verifyBatchReissue,
    buildAuditMeta,
    renderAuditReportMarkdown,
    renderAuditReportHtml,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FieldLock = api;
})(globalThis);
