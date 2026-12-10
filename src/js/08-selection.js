/* 层层 · 选词气泡：解析入口与触屏长按选词 */
/* ---------------- selection → 解析 ---------------- */
const selPop = $('#selPop'), selBtn = $('#selBtn');
let lastPointer = 'mouse';
document.addEventListener('pointerdown', e => { lastPointer = e.pointerType || 'mouse'; }, true);
/* touch: text is selected by long-press, which fires no mouseup, so follow the selection itself */
let selTimer;
document.addEventListener('selectionchange', () => {
  if (lastPointer !== 'touch') return;
  clearTimeout(selTimer);
  selTimer = setTimeout(() => {
    const info = getSelInfo();
    if (!info){ if (!refPop.classList.contains('show')) hidePop(); return; }
    if (info.term.length > NOTE_MAX) return;
    showPop(info);
  }, 350);
});
let pendingSel = null;
function fragText(f){ return f.textContent; }
function getSelInfo(){
  const sel = getSelection(); if (!sel.rangeCount || sel.isCollapsed) return null;
  const r = sel.getRangeAt(0);
  const sEl = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
  const md = sEl && sEl.closest('.md'); if (!md || !md.contains(r.endContainer)) return null;
  const panel = md.closest('.panel'); if (!panel || +panel.dataset.layer !== ws().focus) return null;
  const pre = document.createRange(); pre.setStart(md, 0); pre.setEnd(r.startContainer, r.startOffset);
  const off = fragText(pre.cloneContents()).length;
  const raw = fragText(r.cloneContents());
  const lead = raw.length - raw.trimStart().length, term = raw.trim();
  if (!term) return null;
  const block = sEl.closest('p,li,td,th,h1,h2,h3,h4,h5,blockquote,pre') || md;
  let ctx = (md.contains(block) ? block : md).textContent.trim();
  if (ctx.length < 30 && block.parentElement && md.contains(block.parentElement)) ctx = block.parentElement.textContent.trim();
  if (ctx.length > 600){ const k = Math.max(0, ctx.indexOf(term) - 250); ctx = ctx.slice(k, k + 600); }
  return {md, tid:md.dataset.tid, mid:md.dataset.mid, start:off + lead, rawTerm:term, term:term.replace(/\s+/g, ' '), context:ctx, rect:r.getBoundingClientRect()};
}
function showPop(info){
  pendingSel = info;
  const w = ws(), t = w.threads[info.tid], m = t.messages.find(x => x.id === info.mid);
  const ex = (m.marks || []).find(k => k.term === info.rawTerm && w.threads[k.childId]);
  const short = info.term.length > 14 ? info.term.slice(0, 14) + '…' : info.term;
  selBtn.innerHTML = ex ? `↪ 查看「${esc(short)}」的解析` : `🔍 解析「${esc(short)}」`;
  pendingSel.existing = ex?.childId;
  pendingSel.noteHit = !!(m && !m.streaming && noteOverlap(m, info.start, info.rawTerm.length));
  selPopMode(pendingSel, info.term.length > 60);
  const r = info.rect; let top = r.top - 44, below = false;
  if (top < 60 || lastPointer === 'touch'){ top = r.bottom + (lastPointer === 'touch' ? 14 : 10); below = true; }
  placeSelPop(r, top, below);
}
/* 选得太长（>60 字）时只留「笔记」；不是从文章里选出来的（比如右击高亮词）时不显示「笔记」 */
function selPopMode(info, long){
  selPop.classList.toggle('note-only', !!long);
  selPop.classList.toggle('no-note', !info.mid);
  $('#noteBtn').textContent = info.noteHit ? '✏️ 编辑笔记' : '📝 笔记';
}
function placeSelPop(r, top, below){
  selPop.style.top = top + 'px';
  selPop.classList.toggle('below', below);
  selPop.classList.remove('show'); void selPop.offsetWidth; selPop.classList.add('show');
  const half = selPop.offsetWidth / 2, cx = r.left + r.width / 2;
  const x = Math.max(half + 8, Math.min(innerWidth - half - 8, cx));
  selPop.style.left = x + 'px';
  selPop.style.setProperty('--arrow', (cx - x) + 'px');
}
function hidePop(){ selPop.classList.remove('show'); pendingSel = null; hideRefs(); }
document.addEventListener('mouseup', e => {
  if (e.button === 2 || e.ctrlKey) return;   // right-click is handled by contextmenu
  if (e.target instanceof Element && e.target.closest('#selPop,#refPop')) return;
  setTimeout(() => {
    const info = getSelInfo();
    if (!info) return hidePop();
    if (info.term.length > NOTE_MAX){ hidePop(); toast('选得太长了，挑一小段（600 字以内）来记笔记'); return; }
    showPop(info);
  }, 10);
});
document.addEventListener('mousedown', e => { if (!(e.target instanceof Element && e.target.closest('#selPop,#refPop'))) hidePop(); });
selPop.addEventListener('mousedown', e => e.preventDefault());
$('#refBtn').addEventListener('click', () => { if (pendingSel) openRefs(pendingSel); });
$('#noteBtn').addEventListener('click', () => { const info = pendingSel; if (info && info.mid) noteFromSel(info); });
$('#refClose').addEventListener('click', hidePop);
selBtn.addEventListener('click', () => {
  const info = pendingSel; if (!info) return;
  hidePop(); getSelection().removeAllRanges();
  info.existing ? openChild(info.existing) : createChild(info);
});

