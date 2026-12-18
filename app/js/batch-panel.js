// Modal input and joined data live only while this dialog is open.
window.BatchPanel = function (adapters) {
  'use strict';
  const { read, allowed, checkBatch, guardBatch } = adapters;
  const core = window.BatchLetters;
  const $ = id => document.getElementById('batch' + id);
  const dialog = $('Dialog');
  const status = text => { $('Status').textContent = text; };
  const states = { new: '新增', changed: '变动', same: '待核沿用' };
  let source, template, plan, version = 0, busy = false;
  const live = id => dialog.open && id === version;
  function invalidate() {
    version++;
    plan = null;
    $('Review').hidden = true;
    $('Approve').checked = false;
    $('Full').checked = false;
    $('List').replaceChildren();
    $('Info').replaceChildren();
    $('Summary').textContent = '';
    $('Counts').textContent = '';
    $('Receipt').value = '';
    $('ReceiptRow').hidden = true;
    $('Files').textContent = '打包 DOCX';
    $('Files').disabled = true;
    $('Notice').textContent = '';
    status('');
  }
  function loading(active) {
    busy = active;
    $('Inputs').disabled = active;
    $('Toggles').disabled = active;
    $('Files').disabled = active || !$('Approve').checked;
  }
  function clear() {
    invalidate();
    template = source = null;
    $('Data').value = $('Csv').value = $('Past').value = $('PastHash').value = $('Carry').value = $('Manifest').value = $('Docs').value = '';
    $('Verified').textContent = $('Names').textContent = '';
    $('Verify').open = false;
    loading(false);
  }
  function save(blob, name) {
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function readFile(file, limit) {
    if (!file || file.size > limit) throw new Error('未选择文件或超过大小限制。');
    try { return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); }
    catch { throw new Error('无法读取，请存为 UTF-8 文本。'); }
  }
  $('Open').onclick = () => {
    clear();
    source = read();
    try {
      template = core.extract(source);
      $('Names').textContent = '所需列：' + [...new Set(['单号', ...template.names])].join(' · ');
    } catch (e) { status(e.message); }
    $('Check').disabled = $('Starter').disabled = !template || !allowed();
    dialog.showModal();
  };
  $('Close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  $('Starter').onclick = () => {
    const columns = [...new Set(['单号', ...template.names])];
    save(new Blob(['\uFEFF', columns.join(',') + '\r\n'], { type: 'text/csv;charset=utf-8' }), 'columns.csv');
  };
  $('Data').oninput = () => { $('Csv').value = ''; invalidate(); };
  $('Past').onchange = $('PastHash').oninput = invalidate;
  $('Carry').onchange = () => {
    $('Approve').checked = false;
    if (plan) refresh();
  };
  $('Receipt').onclick = () => $('Receipt').select();
  $('Forget').onclick = () => { $('Past').value = $('PastHash').value = $('Carry').value = ''; invalidate(); };
  $('Csv').onchange = async () => {
    invalidate();
    const id = version;
    const file = $('Csv').files[0];
    $('Data').value = '';
    if (!file) return;
    loading(true);
    try {
      const text = await readFile(file, 2_000_000);
      if (live(id)) $('Data').value = text;
    } catch (e) { if (live(id)) status(e.message); }
    finally { if (live(id)) loading(false); }
  };

  function preview() {
    const item = plan.letters[$('List').selectedIndex];
    const { form, opts, blocks } = item.cfg;
    const fields = document.createElement('dl');
    for (const [key, value] of item.values) {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = key;
      dd.textContent = value;
      fields.append(dt, dd);
    }
    const text = document.createElement('div');
    text.className = 'mail-proof';
    text.textContent = [opts.fenNo, opts.jjcd, form.org, form.docno, form.issuer, form.title, form.to,
      ...blocks.map(b => b.text), opts.attachment && '附件：' + opts.attachment,
      form.sign, form.date, opts.cc && '抄送：' + opts.cc].filter(Boolean).join('\n');
    const note = document.createElement('p');
    note.textContent = item.issues.map(i => i.msg).join(' · ') || '常规自查未发现问题，仍需人工核对。';
    $('Info').replaceChildren(fields, text, note);
  }
  function refresh() {
    const n = plan.letters.filter(l => $('Full').checked || l.state !== 'same').length;
    $('Files').textContent = n ? '打包 ' + n + ' 份 DOCX' : plan.removed.length ? '仅更新清单' : '无变化';
    $('Files').disabled = busy || !$('Approve').checked || (!n && !plan.removed.length);
  }
  $('Check').onclick = async () => {
    if (busy || !template || !allowed()) return;
    invalidate();
    const id = version;
    loading(true);
    status('正在检查整份名单…');
    try {
      const file = $('Past').files[0];
      const previous = file ? await core.readPrior(file, $('PastHash').value) : new Map();
      if (!live(id)) return;
      const result = await core.plan(template, $('Data').value, previous, { parseText: Parser.parseText, check: Checker.run });
      if (!live(id)) return;
      plan = result;
      const { letters, removed } = plan;
      const changedFirst = ['changed', 'new', 'same'];
      const counts = changedFirst.map(key => states[key] + ' ' + letters.filter(l => l.state === key).length);
      $('Counts').textContent = [...counts, '移除 ' + removed.length].join('  /  ');
      const removedNotice = removed.length ? '不再列入清单：' + removed.join('、') + '。请自行回收旧件，程序不会删除文件。' : '';
      let lockNotice = '';
      if (checkBatch) {
        const lockCheck = checkBatch(source, letters);
        if (lockCheck && lockCheck.blocked) {
          lockNotice = '字段锁预警：' + lockCheck.reason + '（打包前将拦截）。';
        }
      }
      $('Notice').textContent = [removedNotice, lockNotice].filter(Boolean).join(' ');
      $('Summary').textContent = '现有 ' + letters.length + ' 份 · ' + letters.filter(l => l.issues.some(i => i.level === 'warn')).length + ' 份有警告';
      for (const l of letters) $('List').add(new Option('第 ' + l.rowNo + ' 行 · ' + l.id + ' · ' + states[l.state] +
        (l.issues.some(i => i.level === 'warn') ? ' · 留意' : '')));
      $('List').selectedIndex = Math.max(0, letters.findIndex(l => l.state !== 'same'));
      $('Review').hidden = false;
      $('FullRow').hidden = !file;
      preview();
      status('');
      $('Review').scrollIntoView({ block: 'start' });
    } catch (e) { if (live(id)) status(e.message); }
    finally { if (live(id)) { loading(false); if (plan) refresh(); } }
  };
  $('List').onchange = preview;
  $('Prev').onclick = () => { if ($('List').selectedIndex > 0) { $('List').selectedIndex--; preview(); } };
  $('Next').onclick = () => { if ($('List').selectedIndex + 1 < plan.letters.length) { $('List').selectedIndex++; preview(); } };
  $('Approve').onchange = refresh;
  $('Full').onchange = () => { $('Approve').checked = false; refresh(); };
  $('Files').onclick = async () => {
    if (!plan || busy || $('Files').disabled || !$('Approve').checked) return;
    if (JSON.stringify(source) !== JSON.stringify(read()) || !allowed()) {
      invalidate(); status('模板或权限已变化，请关闭后重开。'); return;
    }
    const runBuild = async () => {
      if (!plan || busy || !dialog.open) return;
      if (JSON.stringify(source) !== JSON.stringify(read()) || !allowed()) {
        invalidate(); status('模板或权限已变化，请关闭后重开。'); return;
      }
      const id = version;
      loading(true);
      status('打包中，关闭窗口可取消。');
      try {
        let receipt;
        const blob = await core.build(plan, {
          full: $('Full').checked, carryFiles: [...$('Carry').files], receipt: r => { receipt = r; }, renderDocx: FormatEngine.buildDocxBlob,
          alive: () => live(id) && allowed() && JSON.stringify(source) === JSON.stringify(read()),
          progress: (n, max) => { if (live(id)) status('打包 ' + n + ' / ' + max + ' …'); },
        });
        if (!live(id)) return;
        save(blob, 'letters.zip');
        $('Receipt').value = receipt.manifestHash;
        $('ReceiptRow').hidden = false;
        status('沿用旧件已核对 ' + receipt.carried + ' 份，新打包 ' + receipt.issued +
          ' 份。已请求下载；请独立留存摘要，解压后核件，再向每位收件人提供对应文件。');
      } catch (e) { if (live(id)) status(e.message); }
      finally { if (live(id)) { $('Approve').checked = false; loading(false); } }
    };
    if (guardBatch) {
      const gate = guardBatch(source, plan.letters, () => { runBuild(); });
      if (gate && gate.blocked) {
        status('字段锁已拦截：' + (gate.reason || '存在锁定字段被改动，请先处理拦截项'));
      }
    } else {
      await runBuild();
    }
  };
  let verification = 0;
  function clearResult() { verification++; $('Verified').textContent = ''; }
  $('Manifest').onchange = $('Docs').onchange = clearResult;
  $('RunVerify').onclick = async () => {
    const id = ++verification;
    const files = [...$('Docs').files];
    const show = message => { if (id === verification && dialog.open) $('Verified').textContent = message; };
    show('计算文件摘要…');
    try {
      const idx = core.manifest(await readFile($('Manifest').files[0], 128000));
      const r = await core.verify(idx, files);
      show(['一致 ' + r.exact.length + ' / ' + idx.size, ['缺少', r.missing], ['内容不符', r.modified], ['额外或重名', r.unexpected]]
        .map(item => typeof item === 'string' ? item : item[0] + ' ' + item[1].length + '：' + (item[1].join('、') || '无')).join('\n'));
    } catch (e) { show(e.message); }
  };
  dialog.addEventListener('close', clearResult);
};
