/* 层层 · 卡片创建、来源上下文、删除与元信息 */
/* ---------------- cards ---------------- */
function cardEl(t){
  let el = cardCache.get(t.id); if (el) return el;
  const isChild = !!t.parentId;
  el = document.createElement('article');
  el.className = 'card ' + (isChild ? 'child' : 'root'); el.dataset.tid = t.id;
  el.innerHTML = (isChild ? `<div class="card-head"><span class="card-term"></span><span class="card-meta"></span><button class="card-del" title="移除这个解析">×</button></div>` : '')
    + `<div class="card-body">${isChild ? '<div class="card-src"></div>' : ''}<div class="msgs"></div>
       <div class="composer"><div class="cbox"><textarea rows="1" placeholder="${isChild ? '对这个概念继续追问…' : '想弄懂什么？比如：量子力学是什么？'}"></textarea><button class="send">发送</button></div></div></div>`;
  if (isChild){
    el.querySelector('.card-term').textContent = t.term;
    el.querySelector('.card-term').title = '双击或右键重命名';
    el.querySelector('.card-src').innerHTML = srcHtml(t);
    el.querySelector('.card-del').addEventListener('click', e => { e.stopPropagation(); askDelete(t.id); });
  }
  const ta = el.querySelector('textarea');
  ta.addEventListener('input', () => autosize(ta));
  ta.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229){ e.preventDefault(); send(t.id); }
  });
  el.querySelector('.send').addEventListener('click', () => { const c = running.get(t.id); c ? c.abort() : send(t.id); });
  cardCache.set(t.id, el);
  if (isChild) el.dataset.lazy = '1'; else renderMsgs(t);   // child cards render when they come into view
  updateComposer(t);
  return el;
}
function srcHtml(t){
  const ctx = (t.context || '').replace(/\s+/g, ' '), term = (t.rawTerm || t.term).replace(/\s+/g, ' ');
  const idx = ctx.indexOf(term);
  if (idx < 0) return `<span class="src-label">原文</span>${esc(ctx.slice(0, 140))}${ctx.length > 140 ? '…' : ''}`;
  const a = Math.max(0, idx - 60), b = Math.min(ctx.length, idx + term.length + 60);
  return `<span class="src-label">原文</span>${a > 0 ? '…' : ''}${esc(ctx.slice(a, idx))}<b>${esc(term)}</b>${esc(ctx.slice(idx + term.length, b))}${b < ctx.length ? '…' : ''}`;
}
function autosize(ta){ ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 200) + 'px'; }
function updateComposer(t){
  const el = cardCache.get(t.id); if (!el) return;
  const b = el.querySelector('.send'), r = running.has(t.id);
  b.textContent = r ? '停止' : '发送'; b.classList.toggle('stop', r);
  updateCardMeta(t);
}
function updateCardMeta(t){
  const el = cardCache.get(t.id); if (!el || !t.parentId) return;
  const meta = el.querySelector('.card-meta');
  if (running.has(t.id)) meta.innerHTML = '<span class="busy">解析中…</span>';
  else meta.textContent = t.children.length ? `${t.children.length} 个子概念 ›` : '';
}
function askDelete(tid){
  const w = ws(), t = w.threads[tid];
  const n = countDesc(w, t);
  if (!confirm(`移除「${t.term}」这个解析${n ? `，以及它下面的 ${n} 个子解析` : ''}？`)) return;
  const kill = id => { const x = w.threads[id]; if (!x) return; x.children.forEach(kill); running.get(id)?.abort(); cardCache.get(id)?.remove(); cardCache.delete(id); delete w.threads[id]; };
  const p = w.threads[t.parentId];
  p.children = p.children.filter(c => c !== tid);
  if (p.activeChildId === tid) p.activeChildId = p.children[p.children.length - 1] || null;
  p.messages.forEach(m => { if (m.marks) m.marks = m.marks.filter(k => k.childId !== tid); });
  kill(tid);
  w.updatedAt = Date.now();
  renderMsgs(p); updateCardMeta(p);
  renderStage(); save();
}
function countDesc(w, t){ return t.children.reduce((s, c) => s + 1 + countDesc(w, w.threads[c]), 0); }

