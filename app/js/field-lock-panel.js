// 一纸成文 · 字段锁与红黑合规审查 UI 控制器（纯本地，无网络请求，安全 DOM 渲染）
window.FieldLockPanel = function (adapters) {
  'use strict';

  const FL = window.FieldLock;
  const { read, applyDraft, toast } = adapters;
  const el = (id) => document.getElementById(id);

  const STATUS_TEXT = {
    intact: '一致',
    modified: '已修改',
    removed: '已删除',
    count_changed: '数量变化',
  };

  let baseline = null;
  let lockConfig = createDefaultConfig();
  let dialogCtx = null; // { source, getCandidate, allowRevert, ignorePlaceholderSlots, onProceed, labelProceed, subjectNote }

  function createDefaultConfig() {
    return {
      enabled: true,
      categories: { docNo: true, amounts: true, dates: true, orgs: true, clauses: true },
      customClauses: [],
      unlockedIds: [],
    };
  }

  function node(tag, text, cls) {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (text !== undefined && text !== null) item.textContent = String(text);
    return item;
  }

  function isActive() {
    return !!baseline;
  }

  function currentDraft() {
    return FL.normalizeDraft(read());
  }

  function evaluate(candidateOverride, opts = {}) {
    if (!baseline) return null;
    const cand = candidateOverride ? FL.normalizeDraft(candidateOverride) : currentDraft();
    const cfg = opts.ignorePlaceholderSlots
      ? { ...lockConfig, ignorePlaceholderSlots: true }
      : lockConfig;
    return FL.verifyFieldLocks(baseline, cand, cfg);
  }

  function downloadFile(content, filename, mime) {
    const blob = new Blob(['\uFEFF', content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6000);
  }

  async function exportReport(format, ctxOverride) {
    if (!baseline) {
      toast('请先锁定基准字段，再导出合规审查留痕单', true);
      return;
    }
    const ctx = ctxOverride || dialogCtx;
    const candidate = ctx && ctx.getCandidate ? FL.normalizeDraft(ctx.getCandidate()) : currentDraft();
    const result = evaluate(candidate, { ignorePlaceholderSlots: !!(ctx && ctx.ignorePlaceholderSlots) });
    if (!result) return;
    const sourceLabel = (ctx && ctx.source) || '本地字段锁合规审查';
    const displayFull = !!el('flExportFull')?.checked;
    const meta = await FL.buildAuditMeta(baseline, candidate, { source: sourceLabel });
    const report = displayFull ? result : {
      redacted: true,
      blocked: result.blocked,
      summary: result.summary,
      inventory: [],
      diffHunks: [],
      violations: result.violations.map(v => ({
        id: v.id,
        status: v.status,
        categoryLabel: v.categoryLabel,
        label: '已隐去位置',
        expected: '已隐去',
        actual: '已隐去',
      })),
    };
    if (!displayFull) {
      meta.docTitle = '已隐去';
      meta.source = '本地字段锁审查（隐去原文）';
    }
    const stamp = meta.timestamp.replace(/[:.]/g, '-').slice(0, 19);
    const shortHash = meta.candidateHash.slice(0, 8);
    if (format === 'html') {
      const html = FL.renderAuditReportHtml(report, meta);
      downloadFile(html, `compliance-audit-${stamp}-${shortHash}.html`, 'text/html;charset=utf-8');
      toast('已导出红黑合规审查留痕单（HTML）');
    } else {
      const md = FL.renderAuditReportMarkdown(report, meta);
      downloadFile(md, `compliance-audit-${stamp}-${shortHash}.md`, 'text/markdown;charset=utf-8');
      toast('已导出红黑合规审查留痕单（Markdown）');
    }
  }

  function renderStep2Bar(result) {
    const card = el('fieldLockBar');
    if (!card) return;
    const badge = el('flStatusBadge');
    const controls = el('flControls');
    const snapBtn = el('flSnapshotBtn');
    const diffBtn = el('flDiffOpenBtn');
    const clearBtn = el('flClearBtn');
    const chipsBox = el('flCatChips');
    const invBox = el('flInventory');
    const alertStrip = el('flAlertStrip');

    if (!baseline || !result) {
      card.className = 'fl-card';
      badge.className = 'fl-badge';
      badge.textContent = '未锁定';
      controls.classList.add('hidden');
      diffBtn.classList.add('hidden');
      clearBtn.classList.add('hidden');
      snapBtn.innerHTML = '<i class="ph ph-lock-key"></i> 锁定当前基准字段';
      alertStrip.classList.add('hidden');
      return;
    }

    card.className = 'fl-card ' + (result.blocked ? 'is-blocked' : 'is-locked');
    controls.classList.remove('hidden');
    diffBtn.classList.remove('hidden');
    clearBtn.classList.remove('hidden');
    snapBtn.innerHTML = '<i class="ph ph-arrows-clockwise"></i> 更新基准快照';

    if (result.blocked) {
      badge.className = 'fl-badge is-blocked';
      badge.textContent = `已阻断 · ${result.violations.length} 项变动`;
    } else {
      badge.className = result.summary.verdict === 'PASS' ? 'fl-badge is-ok' : 'fl-badge';
      badge.textContent = result.summary.verdict === 'PASS' ? `已锁定 ${result.summary.lockedTotal} 项 · 一致` : '未核查 · 无适用锚点';
    }

    // 类别开关芯片
    chipsBox.replaceChildren();
    for (const cat of FL.CATEGORIES) {
      const meta = FL.CATEGORY_META[cat];
      const stats = result.summary.byCategory[cat];
      const on = lockConfig.categories[cat] !== false;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'fl-chip' + (on ? ' is-on' : '') + (stats.violations > 0 ? ' has-err' : '');
      chip.setAttribute('aria-pressed', String(on));
      chip.append(
        node('span', meta.label),
        node('span', `(${stats.total})`, 'fl-chip-count')
      );
      chip.addEventListener('click', () => {
        lockConfig.categories[cat] = !on;
        refresh();
      });
      chipsBox.appendChild(chip);
    }

    // 锁定锚点预览胶囊
    invBox.replaceChildren();
    if (!result.inventory.length) {
      invBox.appendChild(node('span', '当前基准稿未识别到字号、金额、日期或机关字段，可手动输入自定义锁定短语。', 'muted'));
    } else {
      result.inventory.slice(0, 24).forEach((item) => {
        const isErr = item.locked && item.status !== 'intact';
        const pillCls = 'fl-anchor-pill' + (isErr ? ' is-err' : item.explicitlyUnlocked ? ' is-unlocked' : '');
        const pill = node('span', null, pillCls);
        pill.title = `${item.categoryLabel} · ${item.label}：${item.expected}`;
        pill.appendChild(node('span', `${FL.CATEGORY_META[item.category].short}：${item.expected}`));
        if (item.scope === 'custom') {
          const delBtn = node('button', '×', 'fl-pill-del');
          delBtn.type = 'button';
          delBtn.title = '移除该自定义锁定条款';
          delBtn.addEventListener('click', () => {
            lockConfig.customClauses = lockConfig.customClauses.filter((c) => c !== item.expected);
            refresh();
          });
          pill.appendChild(delBtn);
        }
        invBox.appendChild(pill);
      });
      if (result.inventory.length > 24) {
        invBox.appendChild(node('span', `等共 ${result.inventory.length} 项`, 'muted'));
      }
    }

    // 实时拦截提示条
    if (result.blocked) {
      alertStrip.classList.remove('hidden');
      alertStrip.replaceChildren();
      const msg = node('span');
      msg.append(
        node('strong', `检测到 ${result.violations.length} 项锁定字段被篡改或删除：`),
        document.createTextNode(result.violations.slice(0, 3).map((v) => `${v.label}「${v.expected}」`).join('、') + '。导出 .docx 将被拦截。')
      );
      const openBtn = node('button', '查看红黑对照', 'btn btn-primary fl-btn-sm');
      openBtn.type = 'button';
      openBtn.addEventListener('click', () => openDiffDialog({ source: '编辑区合规检查', allowRevert: true }));
      alertStrip.append(msg, openBtn);
    } else {
      alertStrip.classList.add('hidden');
      alertStrip.replaceChildren();
    }
  }

  function renderStep3Rail(result) {
    const box = el('flRailSummary');
    if (!box) return;
    box.replaceChildren();

    if (!baseline || !result) {
      box.appendChild(node('div', '未启用字段锁。锁定基准后，若导出前金额、发文字号、日期、机关或关键条款被误改，将自动拦截导出。', 'fl-rail-status is-idle'));
      const actions = node('div', null, 'fl-rail-actions');
      const lockBtn = node('button', '锁定当前基准字段', 'btn btn-secondary fl-btn-sm');
      lockBtn.type = 'button';
      lockBtn.addEventListener('click', () => snapshotCurrent());
      actions.appendChild(lockBtn);
      box.appendChild(actions);
      return;
    }

    const statusBox = node(
      'div',
      result.blocked
        ? `已阻断：${result.violations.length} 项锁定字段被改动，DOCX 导出已拦截。`
        : result.summary.verdictText,
      'fl-rail-status ' + (result.blocked ? 'is-blocked' : result.summary.verdict === 'PASS' ? 'is-ok' : 'is-idle')
    );
    box.appendChild(statusBox);

    const actions = node('div', null, 'fl-rail-actions');
    const diffBtn = node('button', result.blocked ? '处理拦截项' : '红黑对照', result.blocked ? 'btn btn-primary fl-btn-sm' : 'btn btn-secondary fl-btn-sm');
    diffBtn.type = 'button';
    diffBtn.addEventListener('click', () => openDiffDialog({ source: '成文预览合规审查', allowRevert: true }));

    const mdBtn = node('button', '留痕单 .md', 'btn btn-secondary fl-btn-sm');
    mdBtn.type = 'button';
    mdBtn.addEventListener('click', () => exportReport('md', { source: '成文预览合规审查' }));

    const htmlBtn = node('button', '留痕单 .html', 'btn btn-secondary fl-btn-sm');
    htmlBtn.type = 'button';
    htmlBtn.addEventListener('click', () => exportReport('html', { source: '成文预览合规审查' }));

    actions.append(diffBtn, mdBtn, htmlBtn);
    box.appendChild(actions);
  }

  function refresh() {
    const result = evaluate();
    renderStep2Bar(result);
    renderStep3Rail(result);
    const dlg = el('fieldLockDialog');
    if (dlg && dlg.open && dialogCtx) {
      renderDialogContent();
    }
    return result;
  }

  function snapshotCurrent(silent) {
    baseline = FL.normalizeDraft(read());
    lockConfig.unlockedIds = [];
    const result = refresh();
    if (!silent) {
      toast(`已锁定当前基准（识别 ${result ? result.summary.lockedTotal : 0} 项敏感字段）`);
    }
    return result;
  }

  function reset() {
    baseline = null;
    lockConfig = createDefaultConfig();
    dialogCtx = null;
    const dlg = el('fieldLockDialog');
    if (dlg && dlg.open) dlg.close();
    refresh();
  }

  function renderInlineDiffText(segments, side) {
    const frag = document.createDocumentFragment();
    for (const seg of segments) {
      if (seg.type === 'unchanged') {
        frag.appendChild(document.createTextNode(seg.text));
      } else if (seg.type === 'removed' && side === 'before') {
        frag.appendChild(node('del', seg.text, 'fl-del'));
      } else if (seg.type === 'added' && side === 'after') {
        frag.appendChild(node('mark', seg.text, 'fl-add'));
      }
    }
    return frag;
  }

  async function renderDialogContent() {
    const dlg = el('fieldLockDialog');
    if (!dlg || !baseline || !dialogCtx) return;

    const candidate = dialogCtx.getCandidate ? FL.normalizeDraft(dialogCtx.getCandidate()) : currentDraft();
    const result = evaluate(candidate, { ignorePlaceholderSlots: !!dialogCtx.ignorePlaceholderSlots });
    if (!result) return;

    const head = el('flDlgHead');
    const title = el('flDlgTitle');
    const sub = el('flDlgSub');
    const hashLine = el('flDlgHash');
    const verdict = el('flDlgVerdict');
    const violationsSec = el('flDlgViolationsSec');
    const violationsList = el('flDlgViolations');
    const revertAllBtn = el('flRevertAllBtn');
    const diffTableBody = el('flDlgDiffBody');
    const invList = el('flDlgInvList');
    const statusText = el('flDialogStatus');
    const proceedBtn = el('flProceedBtn');

    head.className = 'fl-dlg-head ' + (result.blocked ? '' : 'is-ok');
    title.textContent = result.blocked ? '字段锁审查 · 已拦截' : result.summary.verdict === 'PASS' ? '字段锁审查 · 已锁定字段一致' : '字段锁审查 · 未核查';
    sub.textContent = (dialogCtx.subjectNote ? dialogCtx.subjectNote + ' · ' : '') + result.summary.verdictText;
    verdict.className = 'fl-verdict-pill ' + (result.blocked ? 'is-blocked' : 'is-ok');
    verdict.textContent = result.blocked ? 'BLOCKED · 已阻断' : result.summary.verdict === 'PASS' ? 'PASS · 已锁定字段一致' : 'NOT_CHECKED · 未核查';

    hashLine.textContent = '正在计算本地 SHA-256…';
    const renderStamp = Date.now();
    dlg.dataset.hashStamp = String(renderStamp);
    Promise.all([FL.computeDraftHash(baseline), FL.computeDraftHash(candidate)]).then(([bh, ch]) => {
      if (dlg.dataset.hashStamp !== String(renderStamp)) return;
      hashLine.textContent = `基准 SHA-256: ${bh.slice(0, 16)}…  |  候选 SHA-256: ${ch.slice(0, 16)}…`;
    }).catch(() => {
      hashLine.textContent = '';
    });

    // 1. 阻断项明细
    violationsList.replaceChildren();
    if (result.violations.length) {
      violationsSec.hidden = false;
      revertAllBtn.hidden = !dialogCtx.allowRevert;
      for (const v of result.violations) {
        const card = node('div', null, 'fl-v-item');
        const top = node('div', null, 'fl-v-top');
        top.append(
          node('span', v.categoryLabel || v.category, 'fl-v-cat'),
          node('strong', v.label),
          node('span', STATUS_TEXT[v.status] || v.status, 'fl-v-status')
        );

        const diffGrid = node('div', null, 'fl-v-diff');
        const colOld = node('div', null, 'fl-v-col');
        colOld.append(node('small', '基准原值（红字锁定）'), node('del', v.expected, 'fl-del'));
        const colNew = node('div', null, 'fl-v-col');
        colNew.append(
          node('small', '当前候选值（黑字变动）'),
          v.actual ? node('mark', v.actual, 'fl-add') : node('span', '（已删除）', 'muted')
        );
        diffGrid.append(colOld, colNew);

        const actions = node('div', null, 'fl-v-actions');
        if (dialogCtx.allowRevert) {
          const revBtn = node('button', '恢复原值', 'btn btn-primary fl-btn-sm');
          revBtn.type = 'button';
          revBtn.addEventListener('click', () => {
            const reverted = FL.revertViolation(baseline, candidate, v);
            applyDraft(reverted);
            toast(`已恢复「${v.label}」原值`);
            refresh();
          });
          actions.appendChild(revBtn);
        }
        const unlockBtn = node('button', '确认解锁该字段后放行', 'btn btn-secondary fl-btn-sm');
        unlockBtn.type = 'button';
        unlockBtn.addEventListener('click', () => {
          lockConfig = FL.unlockViolation(lockConfig, v.id);
          toast(`已人工解锁「${v.expected}」`);
          refresh();
        });
        actions.appendChild(unlockBtn);

        card.append(top, diffGrid, actions);
        violationsList.appendChild(card);
      }
    } else {
      violationsSec.hidden = true;
      revertAllBtn.hidden = true;
    }

    // 2. 红黑合规对照表（元数据与正文）
    diffTableBody.replaceChildren();
    const hunks = result.diffHunks || [];
    const grouped = [];
    for (let i = 0; i < hunks.length; i++) {
      const h = hunks[i];
      if (h.type === 'unchanged') continue;
      if (h.type === 'removed' && h.pairId && hunks[i + 1] && hunks[i + 1].pairId === h.pairId) {
        const rem = [h.text], add = [];
        let locked = h.locked;
        const segs = h.segments;
        let j = i + 1;
        while (j < hunks.length && hunks[j].pairId === h.pairId) {
          if (hunks[j].type === 'removed') rem.push(hunks[j].text);
          if (hunks[j].type === 'added') add.push(hunks[j].text);
          locked = locked || hunks[j].locked;
          j++;
        }
        grouped.push({ label: h.label, before: rem.join('\n'), after: add.join('\n'), locked, segments: rem.length === 1 && add.length === 1 ? segs : null });
        i = j - 1;
      } else if (h.type === 'removed') {
        grouped.push({ label: h.label, before: h.text, after: '', locked: h.locked, segments: null });
      } else if (h.type === 'added') {
        grouped.push({ label: h.label, before: '', after: h.text, locked: h.locked, segments: null });
      }
    }

    if (!grouped.length) {
      const tr = document.createElement('tr');
      const td = node('td', '基准稿与当前候选稿完全一致，无文字差异。', 'fl-diff-empty');
      td.colSpan = 4;
      tr.appendChild(td);
      diffTableBody.appendChild(tr);
    } else {
      for (const row of grouped) {
        const tr = document.createElement('tr');
        if (row.locked) tr.className = 'is-blocked';
        const tdLabel = node('td', row.label);
        const tdState = document.createElement('td');
        tdState.appendChild(node('span', row.locked ? '阻断 · 锁定' : '允许 · 非锁定', 'fl-badge ' + (row.locked ? 'is-blocked' : 'is-ok')));

        const tdOld = document.createElement('td');
        if (row.segments) tdOld.appendChild(renderInlineDiffText(row.segments, 'before'));
        else if (row.before) tdOld.appendChild(node('del', row.before, 'fl-del'));
        else tdOld.appendChild(node('span', '—', 'muted'));

        const tdNew = document.createElement('td');
        if (row.segments) tdNew.appendChild(renderInlineDiffText(row.segments, 'after'));
        else if (row.after) tdNew.appendChild(node('mark', row.after, 'fl-add'));
        else tdNew.appendChild(node('span', '—', 'muted'));

        tr.append(tdLabel, tdState, tdOld, tdNew);
        diffTableBody.appendChild(tr);
      }
    }

    // 3. 锁定字段清单（可重新锁定人工解锁的项）
    invList.replaceChildren();
    if (!result.inventory.length) {
      invList.appendChild(node('p', '当前基准稿未配置锁定字段。', 'muted'));
    }
    for (const item of result.inventory) {
      const row = node('div', null, 'fl-inv-row');
      row.append(
        node('span', item.categoryLabel, 'fl-v-cat'),
        node('span', item.label),
        node('span', item.expected, 'fl-inv-val'),
        node('span', item.explicitlyUnlocked ? '人工已解锁' : item.locked ? (STATUS_TEXT[item.status] || item.status) : '类别未锁',
          'fl-badge ' + (item.locked && item.status !== 'intact' ? 'is-blocked' : item.locked ? 'is-ok' : ''))
      );
      if (item.explicitlyUnlocked) {
        const relockBtn = node('button', '重新锁定', 'btn btn-ghost fl-btn-sm');
        relockBtn.type = 'button';
        relockBtn.addEventListener('click', () => {
          lockConfig = FL.relockViolation(lockConfig, item.id);
          refresh();
        });
        row.appendChild(relockBtn);
      }
      invList.appendChild(row);
    }

    // 底部操作按钮
    statusText.textContent = result.blocked
      ? `仍有 ${result.violations.length} 项锁定字段未处理，请恢复原值或确认解锁后放行`
      : `全部锁定字段核对通过（允许非锁定变更 ${result.summary.unlockedChangeCount} 处）`;

    if (dialogCtx.onProceed) {
      proceedBtn.hidden = false;
      proceedBtn.textContent = dialogCtx.labelProceed || '确认放行并继续';
      proceedBtn.disabled = result.blocked;
    } else {
      proceedBtn.hidden = true;
    }
  }

  function openDiffDialog(options = {}) {
    if (!baseline) {
      toast('请先点击「锁定当前基准字段」建立基准', true);
      return;
    }
    const dlg = el('fieldLockDialog');
    if (!dlg) return;
    dialogCtx = {
      source: options.source || '红黑合规审查',
      getCandidate: options.getCandidate || null,
      allowRevert: options.allowRevert !== false,
      ignorePlaceholderSlots: !!options.ignorePlaceholderSlots,
      onProceed: options.onProceed || null,
      labelProceed: options.labelProceed || '确认放行并继续',
      subjectNote: options.subjectNote || '',
    };
    renderDialogContent();
    if (!dlg.open) dlg.showModal();
  }

  function guardAction(options = {}) {
    if (!baseline) {
      if (options.onProceed) options.onProceed();
      return { ok: true, blocked: false, violations: [] };
    }
    const candidate = options.candidate ? FL.normalizeDraft(options.candidate) : currentDraft();
    const res = evaluate(candidate, { ignorePlaceholderSlots: !!options.ignorePlaceholderSlots });
    if (!res || !res.blocked) {
      if (options.onProceed) options.onProceed();
      return res || { ok: true, blocked: false, violations: [] };
    }
    openDiffDialog({
      source: options.source || '导出前合规拦截',
      getCandidate: options.candidate ? () => options.candidate : null,
      allowRevert: options.allowRevert !== false,
      ignorePlaceholderSlots: !!options.ignorePlaceholderSlots,
      onProceed: options.onProceed || null,
      labelProceed: options.labelProceed || '确认放行并继续',
      subjectNote: options.subjectNote || '',
    });
    return res;
  }

  function checkBatch(templateDraft, letters) {
    if (!baseline) return { ok: true, blocked: false };
    const tplRes = evaluate(templateDraft, { ignorePlaceholderSlots: true });
    if (tplRes && tplRes.blocked) {
      return { ok: false, blocked: true, reason: `模板存在 ${tplRes.violations.length} 项锁定字段改动`, result: tplRes };
    }
    const batchRes = FL.verifyBatchLetters(baseline, letters, lockConfig);
    if (batchRes.blocked) {
      const first = batchRes.blockedItems[0];
      return {
        ok: false,
        blocked: true,
        reason: `单号 ${first.id} 等 ${batchRes.blockedCount} 份套打件触发字段锁拦截`,
        batchRes,
      };
    }
    return { ok: true, blocked: false, batchRes };
  }

  function guardBatch(templateDraft, letters, onProceed) {
    if (!baseline) {
      if (onProceed) onProceed();
      return { ok: true, blocked: false };
    }
    // 1. 先查模板本身
    const tplRes = evaluate(templateDraft, { ignorePlaceholderSlots: true });
    if (tplRes && tplRes.blocked) {
      openDiffDialog({
        source: '名单套打模板审查',
        getCandidate: () => templateDraft,
        allowRevert: false,
        ignorePlaceholderSlots: true,
        subjectNote: '当前套打模板存在锁定字段漂移',
        labelProceed: '确认放行并继续打包',
        onProceed,
      });
      return { ok: false, blocked: true, reason: '模板锁定字段被改动', result: tplRes };
    }
    // 2. 再逐份查展开后的所有套打文稿
    const batchRes = FL.verifyBatchLetters(baseline, letters, lockConfig);
    if (batchRes.blocked) {
      const first = batchRes.blockedItems[0];
      const letterObj = letters.find((l) => l.id === first.id);
      openDiffDialog({
        source: `名单套打补发审查（单号 ${first.id}）`,
        getCandidate: () => (letterObj ? letterObj.cfg : templateDraft),
        allowRevert: false,
        ignorePlaceholderSlots: true,
        subjectNote: `共 ${batchRes.blockedCount} 份套打件触发字段锁拦截（首个：单号 ${first.id}${first.rowNo ? '，第 ' + first.rowNo + ' 行' : ''}）`,
        labelProceed: '确认放行并继续打包',
        onProceed: () => guardBatch(templateDraft, letters, onProceed),
      });
      return {
        ok: false,
        blocked: true,
        reason: `单号 ${first.id} 等 ${batchRes.blockedCount} 份套打文稿触发字段锁拦截`,
        batchRes,
      };
    }
    if (onProceed) onProceed();
    return { ok: true, blocked: false, batchRes };
  }

  // ---------- 绑定事件 ----------
  function addCustomClause() {
    const input = el('flClauseInput');
    if (!input || !baseline) return;
    const raw = input.value.trim();
    if (!raw) return;
    const items = raw.split(/[；;\n]+/).map((s) => s.trim()).filter(Boolean);
    for (const item of items) {
      if (!lockConfig.customClauses.includes(item)) lockConfig.customClauses.push(item);
    }
    input.value = '';
    refresh();
    toast(`已添加自定义锁定条款（共 ${lockConfig.customClauses.length} 条）`);
  }

  el('flSnapshotBtn')?.addEventListener('click', () => snapshotCurrent());
  el('flDiffOpenBtn')?.addEventListener('click', () => openDiffDialog({ source: '编辑区红黑对照', allowRevert: true }));
  el('flClearBtn')?.addEventListener('click', () => {
    reset();
    toast('已解除全部字段锁定');
  });
  el('flAddClauseBtn')?.addEventListener('click', addCustomClause);
  el('flClauseInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addCustomClause();
    }
  });

  el('flRevertAllBtn')?.addEventListener('click', () => {
    if (!baseline || !dialogCtx || !dialogCtx.allowRevert) return;
    const candidate = currentDraft();
    const res = evaluate(candidate);
    if (!res || !res.violations.length) return;
    const reverted = FL.revertAllViolations(baseline, candidate, res.violations);
    applyDraft(reverted);
    toast(`已全部恢复 ${res.violations.length} 项锁定字段原值`);
    refresh();
  });

  el('flExportMdBtn')?.addEventListener('click', () => exportReport('md'));
  el('flExportHtmlBtn')?.addEventListener('click', () => exportReport('html'));
  el('flCloseBtn')?.addEventListener('click', () => el('fieldLockDialog')?.close());
  el('flDlgCloseX')?.addEventListener('click', () => el('fieldLockDialog')?.close());
  el('flProceedBtn')?.addEventListener('click', () => {
    const dlg = el('fieldLockDialog');
    if (!dialogCtx || !dialogCtx.onProceed) return;
    const candidate = dialogCtx.getCandidate ? FL.normalizeDraft(dialogCtx.getCandidate()) : currentDraft();
    const res = evaluate(candidate, { ignorePlaceholderSlots: !!dialogCtx.ignorePlaceholderSlots });
    if (res && res.blocked) {
      toast('仍有未处理的锁定字段冲突，不能放行', true);
      return;
    }
    const proceed = dialogCtx.onProceed;
    dialogCtx = null;
    if (dlg && dlg.open) dlg.close();
    proceed();
  });

  el('fieldLockDialog')?.addEventListener('close', () => {
    dialogCtx = null;
    if (el('flExportFull')) el('flExportFull').checked = false;
  });

  refresh();

  return {
    isActive,
    snapshotCurrent,
    reset,
    refresh,
    evaluate,
    openDiffDialog,
    guardAction,
    checkBatch,
    guardBatch,
    exportReport,
  };
};
