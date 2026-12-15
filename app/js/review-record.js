// 一纸成文 · 验版卡纯逻辑，供浏览器和无 DOM 测试复用。
(function () {
  'use strict';
  const maxSize = 30_000_000;
  const fileFits = (file) => /\.docx$/i.test(file.name) && file.size >= 4 && file.size <= maxSize;
  const canRecord = ({ fingerprint, target, version, outcome, checks }) =>
    !!fingerprint && !!target && !!version.trim() &&
    (outcome === 'revise' || (outcome === 'pass' && checks.every((check) => check.checked)));

  async function hashFile(file) {
    if (!fileFits(file)) throw new Error('请选择不超过 30 MB 的 DOCX 文件。');
    const bytes = await file.arrayBuffer();
    const header = new Uint8Array(bytes, 0, 4);
    if (header[0] !== 0x50 || header[1] !== 0x4b || header[2] !== 3 || header[3] !== 4) {
      throw new Error('此文件没有 DOCX 所用的 ZIP 文件头。');
    }
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return {
      hash: Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join(''),
      size: bytes.byteLength,
    };
  }

  function buildRecord({ input, date }) {
    const { fingerprint, target, version, outcomeLabel, checks } = input;
    if (!canRecord(input)) throw new Error('请先填写完整验版信息。');
    return [
      '一纸成文 · DOCX 人工验版卡 v1',
      'SHA-256: ' + fingerprint.hash,
      '文件大小（字节）: ' + fingerprint.size,
      '记录时间（UTC）: ' + date.toISOString(),
      '核对应用: ' + target,
      '应用版本及平台: ' + version.trim(),
      '人工结果: ' + outcomeLabel,
      '',
      ...checks.map((check) => (check.checked ? '[x] ' : '[ ] ') + check.label),
      '',
      '本记录按所选文件计算摘要，各检查项为人工录入。不是自动校验、公文审批或数字签名。文件修改后需重新验版。',
      '',
    ].join('\r\n');
  }

  const api = { canRecord, fileFits, hashFile, buildRecord };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.ReviewRecord = api;
})();
