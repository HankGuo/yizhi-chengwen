// No localStorage, network or dynamic HTML for incoming proposals.
window.RevisionPanel = function (adapters) {
  'use strict';
  const { read, write, checkLock, guardApply } = adapters;
  const el = (id) => document.getElementById(id);
  const dialog = el('revisionDialog');
  const paste = el('revisionPaste');
  const input = el('revisionInput');
  const list = el('revisionChanges');
  const feedback = el('revisionStatus');
  const apply = el('revisionApply');
  const undo = el('revisionUndo');
  const same = (a, b) => a.source === b.source && a.body === b.body;
  let original, blocks, last;
  function clear() {
    paste.value = '';
    list.replaceChildren();
    feedback.textContent = '';
    el('revisionOutput').textContent = '';
    el('revisionPreview').open = false;
    apply.disabled = true;
    blocks = null;
    original = null;
  }
  function start(proposal) {
    clear();
    original = read();
    input.hidden = false;
    el('revisionResults').hidden = true;
    el('revisionReturn').hidden = true;
    dialog.showModal();
    if (proposal !== undefined) {
      paste.value = proposal;
      render();
    } else paste.focus();
  }

  function refresh() {
    const edits = blocks.filter((part) => !part.same);
    const accepted = edits.filter((part) => part.accepted).length;
    const result = window.Revisions.combine(blocks);
    el('revisionOutput').textContent = result || '（空正文）';
    const flags = edits.filter((part) => part.cues.length).length;
    feedback.textContent = edits.length + ' 处变更 · ' + flags + ' 处需留意 · 已采用 ' + accepted + ' 处';
    if (!result.trim()) feedback.textContent += ' · 合并后不能为空';
    else if (accepted && checkLock) {
      const lockRes = checkLock(result);
      if (lockRes && lockRes.blocked) {
        feedback.textContent += ' · 字段锁拦截 ' + lockRes.violations.length + ' 项';
      }
    }
    apply.disabled = !accepted || !result.trim() || result === original.body;
  }

  function node(tag, text, cls) {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (text !== undefined) item.textContent = text;
    return item;
  }
  // Emphasize only the middle span, preserving common context and code points.
  function highlighted(text, other) {
    const left = Array.from(text);
    const right = Array.from(other);
    let start = 0, end = 0;
    while (start < left.length && left[start] === right[start]) start++;
    while (start + end < Math.min(left.length, right.length) &&
        left[left.length - 1 - end] === right[right.length - 1 - end]) end++;
    const para = node('p');
    const cut = left.length - end;
    para.append(left.slice(0, start).join(''), node('mark', left.slice(start, cut).join('')), left.slice(cut).join(''));
    return para;
  }

  function render() {
    if (!paste.value.trim()) { feedback.textContent = '请先粘贴一份完整的候选正文。'; return; }
    try { blocks = window.Revisions.compare(original.body, paste.value); }
    catch (e) { feedback.textContent = e.message; return; }
    const edits = blocks.filter((part) => !part.same);
    if (!edits.length) { feedback.textContent = '两版正文相同，没有待选改动。'; return; }
    list.replaceChildren();
    const fragment = document.createDocumentFragment();
    edits.forEach((part, index) => {
      const card = node('article', undefined, 'change-card');
      const tools = node('div', undefined, 'change-tools');
      const kind = !part.before.length ? '插入' : !part.after.length ? '删除' : '修改';
      const where = !original.body ? '正文' : !part.before.length && part.line > original.body.split('\n').length
        ? '原稿末尾' : '原稿第 ' + part.line + ' 行' + (!part.before.length ? '前' : '');
      tools.append(node('strong', kind + ' · ' + where));
      part.cues.forEach((cue) => tools.append(node('span', cue, 'change-cue')));
      const label = node('label');
      const pick = node('input');
      pick.type = 'checkbox';
      pick.setAttribute('aria-label', '采用第 ' + (index + 1) + ' 处改动');
      label.append(pick, document.createTextNode('采用此处'));
      tools.append(label);
      card.append(tools);
      const pair = node('div', undefined, 'change-pair');
      for (const [title, rows, other] of [['原稿', part.before, part.after], ['候选稿', part.after, part.before]]) {
        const column = node('div');
        const text = rows.join('\n');
        column.append(node('small', title), text ? highlighted(text, other.join('\n'))
          : node('p', rows.length ? '（空行）' : '（无此段）'));
        pair.append(column);
      }
      card.append(pair);
      pick.addEventListener('change', () => {
        part.accepted = pick.checked;
        card.classList.toggle('adopted', pick.checked);
        refresh();
      });
      fragment.append(card);
    });
    list.append(fragment);
    input.hidden = true;
    el('revisionResults').hidden = false;
    el('revisionReturn').hidden = false;
    refresh();
    dialog.scrollTop = 0;
    list.querySelector('input').focus({ preventScroll: true });
  }

  el('revisionOpen').addEventListener('click', () => start());
  el('revisionCompare').addEventListener('click', render);
  el('revisionCancel').addEventListener('click', () => dialog.close());
  el('revisionReturn').addEventListener('click', () => {
    el('revisionResults').hidden = true;
    el('revisionReturn').hidden = true;
    input.hidden = false;
    apply.disabled = true;
    feedback.textContent = '';
    paste.focus();
  });
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  apply.addEventListener('click', () => {
    if (!blocks || apply.disabled) return;
    if (!same(original, read())) {
      feedback.textContent = '原稿已变化，请取消后重新比对。';
      apply.disabled = true;
      return;
    }
    const result = window.Revisions.combine(blocks);
    const commitMerge = () => {
      if (!same(original, read())) {
        feedback.textContent = '原稿已变化，请取消后重新比对。';
        apply.disabled = true;
        return;
      }
      last = { before: original.body, after: { source: original.source, body: result } };
      write(result);
      undo.hidden = false;
      dialog.close();
    };
    if (guardApply) {
      guardApply(result, commitMerge);
    } else {
      commitMerge();
    }
  });
  undo.addEventListener('click', () => {
    if (last && same(last.after, read())) write(last.before);
    reset();
  });
  function reset() {
    last = null;
    undo.hidden = true;
  }
  return { start, reset };
};
