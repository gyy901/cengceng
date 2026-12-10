/* 层层 · 用户笔记：选中文字记笔记、原文高亮回看、笔记列表与定位 */
/* ---------------- notes ---------------- */
const NOTE_MAX = 600;                                  // 一次最多能选多少字来记笔记
const noteDlg = $('#noteDlg');
let noteCtx = null;                                    // 正在编辑的笔记：{tid, mid, id?, start, len, quote}

function fmtNoteTime(ts){
  const d = new Date(ts), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function noteMsg(tid, mid){
  const w = ws(), t = w && w.threads[tid]; if (!t) return null;
  return t.messages.find(x => x.id === mid) || null;
}
/* 选区若与已有笔记重叠，就当成「编辑那条笔记」，避免同一段话叠好几条 */
function noteOverlap(m, start, len){
  return (m.notes || []).find(n => n.start < start + len && start < n.start + n.len) || null;
}

/* 把笔记对应的原文包成 <mark class="note">，点和解析高亮互不干扰 */
function applyNotes(root, notes){
  if (!notes || !notes.length) return;
  for (const n of notes){
    if (!n.quote) continue;
    const nodes = textNodes(root), full = nodes.map(x => x.data).join('');
    let start = n.start;
    if (full.substr(start, n.len) !== n.quote){ const idx = full.indexOf(n.quote); if (idx < 0) continue; start = idx; }
    const end = start + n.len; let pos = 0; const segs = [];
    for (const x of nodes){
      const s = pos, e = pos + x.data.length; pos = e;
      if (e <= start || s >= end) continue;
      segs.push([x, Math.max(start, s) - s, Math.min(end, e) - s]);
    }
    segs.forEach(([x, a, b]) => {
      const pe = x.parentElement;
      if (!pe || pe.closest('.katex') || pe.closest('mark.note')) return;
      let node = x;
      if (a > 0) node = node.splitText(a);
      if (b - a < node.data.length) node.splitText(b - a);
      const mk = document.createElement('mark');
      mk.className = 'note'; mk.dataset.note = n.id; mk.title = '点击查看 / 编辑这条笔记';
      node.parentNode.insertBefore(mk, node); mk.appendChild(node);
    });
  }
}

/* ---------- 编辑器 ---------- */
function noteOpen(ctx){
  const m = noteMsg(ctx.tid, ctx.mid); if (!m) return;
  const n = ctx.id ? (m.notes || []).find(x => x.id === ctx.id) : null;
  noteCtx = n ? {tid:ctx.tid, mid:ctx.mid, id:n.id} : ctx;
  $('#noteDlgTitle').textContent = n ? '✏️ 编辑笔记' : '📝 记笔记';
  $('#noteQuote').textContent = n ? n.quote : ctx.quote;
  $('#noteText').value = n ? n.text : '';
  $('#noteDel').style.display = n ? '' : 'none';
  $('#noteMeta').textContent = n
    ? `记于 ${fmtNoteTime(n.createdAt)}${n.updatedAt && n.updatedAt !== n.createdAt ? ' · 改于 ' + fmtNoteTime(n.updatedAt) : ''}`
    : '笔记会跟着这段回答一起保存，换电脑或浏览器时用「导出 / 导入」或本地文件夹同步。';
  hidePop();
  try { getSelection().removeAllRanges(); } catch {}
  noteDlg.showModal();
  setTimeout(() => { const ta = $('#noteText'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 40);
}
function noteFromSel(info){
  const m = noteMsg(info.tid, info.mid); if (!m) return;
  if (m.streaming){ toast('等这段回答生成完再记笔记'); return; }
  const ov = noteOverlap(m, info.start, info.rawTerm.length);
  if (ov) return noteOpen({tid:info.tid, mid:info.mid, id:ov.id});
  noteOpen({tid:info.tid, mid:info.mid, start:info.start, len:info.rawTerm.length, quote:info.rawTerm});
}
function noteCommit(tid, m){
  const w = ws();
  w.updatedAt = Date.now();
  rerenderMsg(w.threads[tid], m); save();
}
function noteSave(){
  const c = noteCtx; if (!c) return;
  const m = noteMsg(c.tid, c.mid); if (!m){ noteDlg.close(); return; }
  const text = $('#noteText').value.trim();
  if (!text){ toast('先写点内容再保存'); $('#noteText').focus(); return; }
  const now = Date.now();
  const n = c.id ? (m.notes || []).find(x => x.id === c.id) : null;
  if (n){ n.text = text; n.updatedAt = now; }
  else (m.notes = m.notes || []).push({id:uid(), start:c.start, len:c.len, quote:c.quote, text, createdAt:now, updatedAt:now});
  noteCommit(c.tid, m);
  noteDlg.close();
  toast(n ? '笔记已更新' : '笔记已保存');
}
function noteDelete(){
  const c = noteCtx; if (!c || !c.id) return;
  const m = noteMsg(c.tid, c.mid); if (!m) return;
  if (!confirm('删除这条笔记？')) return;
  m.notes = (m.notes || []).filter(x => x.id !== c.id);
  noteCommit(c.tid, m);
  noteDlg.close();
  toast('笔记已删除');
}
$('#noteSave').onclick = noteSave;
$('#noteDel').onclick = noteDelete;
$('#noteCancel').onclick = () => noteDlg.close();
noteDlg.addEventListener('close', () => { noteCtx = null; });
$('#noteText').addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter'){ e.preventDefault(); noteSave(); }
});

/* 点原文里的笔记高亮 → 打开这条笔记（捕获阶段，拦在「点高亮词跳解析」前面） */
stage.addEventListener('click', e => {
  const mk = e.target instanceof Element && e.target.closest('mark.note');
  if (!mk || String(getSelection()).trim()) return;
  const md = mk.closest('.md'); if (!md || !md.dataset.mid) return;
  e.preventDefault(); e.stopPropagation();
  noteOpen({tid:md.dataset.tid, mid:md.dataset.mid, id:mk.dataset.note});
}, true);

/* ---------- 全部笔记：列表、定位、导出 ---------- */
function allNotes(w){
  const out = [];
  const walk = (t, path) => {
    t.messages.forEach(m => (m.notes || []).forEach(n => out.push({t, m, n, path})));
    t.children.forEach(cid => { const c = w.threads[cid]; if (c) walk(c, [...path, c.term]); });
  };
  walk(w.threads[w.rootId], []);
  return out.sort((a, b) => (a.n.createdAt || 0) - (b.n.createdAt || 0));
}
const notePath = path => (path.length ? '主线 › ' + path.map(esc).join(' › ') : '主线');
function myNotesHtml(w){
  const list = allNotes(w);
  if (!list.length) return `<div class="mynotes-wrap"><div class="mynotes-empty">还没有笔记。<br>选中文章里的任意文字，点「📝 笔记」就能写下来，会自动保存在这里。</div></div>`;
  return `<div class="mynotes-wrap"><div class="mynotes-head">共 ${list.length} 条笔记 · 按记录时间排序</div>` + list.map(({t, m, n, path}) => `
    <article class="mynote" data-tid="${t.id}" data-mid="${m.id}" data-note="${n.id}">
      <div class="mynote-path"><span>${notePath(path)}</span><span class="mynote-time">${fmtNoteTime(n.createdAt)}</span></div>
      <blockquote>${esc(n.quote)}</blockquote>
      <div class="mynote-text">${esc(n.text).replace(/\n/g, '<br>')}</div>
      <div class="mynote-actions">
        <button type="button" class="btn small" data-act="jump">定位到原文</button>
        <button type="button" class="btn small" data-act="edit">编辑</button>
      </div>
    </article>`).join('') + '</div>';
}
function noteJump(tid, mid, nid){
  const w = ws(), t = w.threads[tid]; if (!t) return;
  closeMap();
  if (t.parentId){ makeActive(w, t); w.focus = depthOf(w, t); } else w.focus = 0;
  renderStage(); save();
  const find = () => {
    const card = cardCache.get(tid); if (!card) return null;
    return card.querySelector(`mark.note[data-note="${nid}"]`) || card.querySelector(`.md[data-mid="${mid}"]`);
  };
  [200, 600, 1100].forEach(ms => setTimeout(() => {
    const el = find(); if (!el) return;
    el.scrollIntoView({block:'center', behavior:'smooth'});
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }, ms));
}
const myNotesView = $('#myNotesView');
myNotesView.addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('[data-act]'); if (!b) return;
  const card = b.closest('.mynote'); if (!card) return;
  const {tid, mid, note} = card.dataset;
  if (b.dataset.act === 'edit') noteOpen({tid, mid, id:note});
  else noteJump(tid, mid, note);
});
