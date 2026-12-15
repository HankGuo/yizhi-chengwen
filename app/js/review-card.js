// 一纸成文 · 本地验版记录。文件不发送至任何服务。
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const dialog = $('reviewDialog');
  const form = $('reviewForm');
  const fileInput = $('reviewFile');
  const checks = Array.from(form.querySelectorAll('input[type="checkbox"]'));
  const target = $('reviewTarget');
  const version = $('reviewVersion');
  const outcome = $('reviewOutcome');
  const download = $('reviewDownload');
  const Record = globalThis.ReviewRecord;
  const guidance = '验版卡不含文件名、正文或附件名，不等同自动校验、公文审批或数字签名。';
  let fingerprint = null;
  let generation = 0;

  function snapshot() {
    return {
      fingerprint,
      target: target.value,
      version: version.value,
      outcome: outcome.value,
      outcomeLabel: outcome.selectedOptions[0].textContent,
      checks: checks.map((check) => ({ label: check.value, checked: check.checked })),
    };
  }

  function update() {
    const allChecked = checks.every((check) => check.checked);
    const needsChecks = outcome.value === 'pass' && !allChecked;
    $('reviewStatus').textContent = needsChecks ? '人工确认全部检查项后，才能记录「版式可交付」。' : guidance;
    download.disabled = !Record.canRecord(snapshot());
  }

  function resetChecks() {
    for (const check of checks) check.checked = false;
    outcome.value = '';
    update();
  }

  $('reviewOpen').addEventListener('click', () => {
    form.reset();
    generation++;
    fingerprint = null;
    $('reviewFileStatus').textContent = '在浏览器本地计算 SHA-256，不上传文件。';
    update();
    dialog.showModal();
  });

  fileInput.addEventListener('change', async () => {
    const revision = ++generation;
    const file = fileInput.files[0];
    fingerprint = null;
    resetChecks();
    const status = $('reviewFileStatus');
    if (!file) {
      status.textContent = '未选择文件。';
      return;
    }
    if (!Record.fileFits(file)) {
      status.textContent = '请选择不超过 30 MB 的 DOCX 文件。';
      return;
    }
    if (!globalThis.crypto?.subtle) {
      status.textContent = '当前浏览器未提供 Web Crypto，请使用 HTTPS、localhost 或本地文件重试。';
      return;
    }
    status.textContent = '正在计算 SHA-256…';
    try {
      const recorded = await Record.hashFile(file);
      if (revision !== generation) return;
      fingerprint = recorded;
      status.textContent = 'SHA-256：' + recorded.hash;
      update();
    } catch (error) {
      if (revision !== generation) return;
      status.textContent = error.message || '无法读取文件，请重新选择。';
    }
  });
  target.addEventListener('change', () => {
    version.value = '';
    resetChecks();
  });
  form.addEventListener('input', update);
  form.addEventListener('change', update);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (download.disabled || !fingerprint) return;
    const text = Record.buildRecord({ input: snapshot(), date: new Date() });
    const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'docx-review-' + fingerprint.hash.slice(0, 12) + '.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  });
})();
