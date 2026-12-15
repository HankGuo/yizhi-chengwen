// Compare body text on the device. Each block carries both possible reconstructions.
(function (root) {
  'use strict';
  const MAX_LENGTH = 80000;
  const MAX_CELLS = 1000000;
  const MAX_ROWS = 2000;
  function lines(text) {
    if (typeof text !== 'string' || text.length > MAX_LENGTH) throw Error('每版限 8 万字符，请分段处理。');
    const rows = text.length ? text.replace(/\r\n?/g, '\n').split('\n') : [];
    if (rows.length > MAX_ROWS) throw Error('每版限 2,000 行，请分段处理。');
    return rows;
  }

  // A cue for a human, not a claim that a figure or statement is correct.
  function signals(oldText, newText) {
    const changed = (pattern) => JSON.stringify(oldText.match(pattern)) !== JSON.stringify(newText.match(pattern));
    const cues = [];
    if (changed(/[0-9０-９]+(?:[.,，．][0-9０-９]+)*[%％]?|[零〇一二三四五六七八九十百千万亿两]+|万元|元|日|月|年|人次/g))
      cues.push('数字或单位');
    if (changed(/不得|严禁|禁止|严令|不应|可以|必须|应当|务必|同意|取消|暂停|允许|不再|不予|不/g))
      cues.push('要求或否定');
    if (/[【】{}]/.test(newText)) cues.push('疑似占位');
    return cues;
  }

  function compare(base, candidate) {
    const a = lines(base), b = lines(candidate);
    const width = b.length + 1;
    if ((a.length + 1) * width > MAX_CELLS) throw Error('两版段落组合过多，请按章节分段比对。');
    const lengths = new Uint16Array((a.length + 1) * width);
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        const k = i * width + j;
        lengths[k] = a[i] === b[j] ? 1 + lengths[k + width + 1] : Math.max(lengths[k + width], lengths[k + 1]);
      }
    }
    let i = 0, j = 0;
    const blocks = [];
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) {
        blocks.push({ same: true, before: [a[i++]], after: [b[j++]] });
        continue;
      }
      const from = i, to = j;
      while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) break;
        const k = i * width + j;
        if (i < a.length && (j === b.length || lengths[k + width] >= lengths[k + 1])) i++;
        else j++;
      }
      const changed = a.slice(from, i), proposed = b.slice(to, j);
      // Pair equal-size edits line by line. For unequal runs keep insertions or
      // removals together so a partial choice cannot silently drop a paragraph.
      const count = changed.length === proposed.length ? changed.length : 1;
      for (let n = 0; n < count; n++) {
        const before = count === 1 ? changed : [changed[n]];
        const after = count === 1 ? proposed : [proposed[n]];
        blocks.push({ before, after, line: from + n + 1, cues: signals(before.join('\n'), after.join('\n')) });
      }
    }
    return blocks;
  }

  function combine(blocks) {
    return blocks.flatMap((block) => block.accepted ? block.after : block.before).join('\n');
  }

  const api = { compare, combine, signals };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Revisions = api;
})(globalThis);
