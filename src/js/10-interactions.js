/* 层层 · 创建 / 跳转解析，以及滚轮、触摸、键盘导航 */
function createChild(info){
  const w = ws(), parent = w.threads[info.tid], msg = parent.messages.find(m => m.id === info.mid);
  const child = newThread(parent.id, {term:info.term, rawTerm:info.rawTerm, context:info.context});
  w.threads[child.id] = child; parent.children.push(child.id);
  (msg.marks = msg.marks || []).push({childId:child.id, start:info.start, len:info.rawTerm.length, term:info.rawTerm});
  makeActive(w, child);
  rerenderMsg(parent, msg); updateCardMeta(parent);
  w.focus = depthOf(w, child); w.updatedAt = Date.now();
  child.messages.push({id:uid(), role:'user', hidden:true, content:`「${child.term}」是什么意思？`});
  renderStage();
  scrollToCard(child.id, true);
  runAssistant(child);
  save();
}
function openChild(childId){
  const w = ws(), c = w.threads[childId]; if (!c) return;
  makeActive(w, c);
  w.focus = depthOf(w, c);
  renderStage(); scrollToCard(childId, true); save();
}

/* right-click on an already-explained term: open references straight away */
stage.addEventListener('contextmenu', e => {
  const mk = e.target.closest('mark.term');
  if (!mk || !mk.closest('.panel.focused')) return;
  const c = ws().threads[mk.dataset.child]; if (!c) return;
  e.preventDefault();
  getSelection().removeAllRanges();
  const short = c.term.length > 14 ? c.term.slice(0, 14) + '…' : c.term;
  pendingSel = {term:c.term, rawTerm:c.rawTerm || c.term, context:c.context || '', existing:c.id};
  selBtn.innerHTML = `↪ 查看「${esc(short)}」的解析`;
  selPopMode(pendingSel, false);
  const r = mk.getBoundingClientRect(); let top = r.top - 44, below = false;
  if (top < 60){ top = r.bottom + 10; below = true; }
  placeSelPop(r, top, below);
  openRefs(pendingSel);
});

/* clicks inside stage: marks + activating a card */
stage.addEventListener('click', e => {
  const mk = e.target.closest('mark.term');
  if (mk && !getSelection().toString() && mk.closest('.panel.focused')) openChild(mk.dataset.child);
});
stage.addEventListener('mousedown', e => {
  const card = e.target.closest('.card.child'); if (!card || !card.closest('.panel.focused')) return;
  const w = ws(), t = w.threads[card.dataset.tid]; if (!t) return;
  const p = w.threads[t.parentId];
  if (p.activeChildId !== t.id){ p.activeChildId = t.id; renderStage(); save(); }
});

stage.addEventListener('scroll', hidePop, true);

/* horizontal swipe / keys */
let wheelAcc = 0, wheelLock = 0;
stage.addEventListener('wheel', e => {
  if (Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.4) return;
  e.preventDefault();
  if (Date.now() < wheelLock) return;
  wheelAcc += e.deltaX;
  if (Math.abs(wheelAcc) > 90){ setFocus(ws().focus + (wheelAcc > 0 ? 1 : -1)); wheelAcc = 0; wheelLock = Date.now() + 650; }
}, {passive:false});
let tStart = null;
stage.addEventListener('touchstart', e => {
  if (e.touches.length !== 1) { tStart = null; return; }
  const t = e.touches[0], card = e.target.closest('.panel.focused .deck .card.child');
  let atTop = true, atBot = true, inActive = false;
  if (card && !card.classList.contains('peek')){
    const sc = card.querySelector('.card-body'); inActive = true;
    atTop = sc.scrollTop <= 0; atBot = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2;
  }
  tStart = {x:t.clientX, y:t.clientY, time:Date.now(), atTop, atBot, inDeck:!!e.target.closest('.panel.focused .deck'), inActive};
}, {passive:true});
stage.addEventListener('touchend', e => {
  if (!tStart) return;
  const t = e.changedTouches[0], dx = t.clientX - tStart.x, dy = t.clientY - tStart.y, dt = Date.now() - tStart.time, s0 = tStart;
  tStart = null;
  if (dt > 700 || String(getSelection()).trim()) return;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6){ setFocus(ws().focus + (dx < 0 ? 1 : -1)); return; }
  if (s0.inDeck && Math.abs(dy) > 70 && Math.abs(dy) > Math.abs(dx) * 1.6){
    if (dy > 0 && s0.atTop) switchDeck(ws().focus, -1);
    else if (dy < 0 && s0.atBot) switchDeck(ws().focus, 1);
  }
}, {passive:true});

let vAcc = 0, vLock = 0, vLast = 0;
stage.addEventListener('wheel', e => {
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  const deck = e.target.closest('.panel.focused .panel-body.deck'); if (!deck) return;
  const now = Date.now();
  if (now - vLast > 260) vAcc = 0;
  vLast = now;
  if (now < vLock){ e.preventDefault(); return; }
  const dir = e.deltaY > 0 ? 1 : -1;
  const card = e.target.closest('.card.child');
  const inActive = card && !card.classList.contains('peek');
  if (inActive){
    const sc = card.querySelector('.card-body');
    const atTop = sc.scrollTop <= 0, atBot = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2;
    if ((dir < 0 && !atTop) || (dir > 0 && !atBot)){ vAcc = 0; return; }   // let the card scroll normally
  }
  e.preventDefault();
  vAcc += e.deltaY;
  if (Math.abs(vAcc) > (inActive ? 200 : 50)){
    const ids = curLayers.L[ws().focus] || [], a = ids.indexOf(curLayers.actives[ws().focus]);
    vAcc = 0;
    if ((dir < 0 && a > 0) || (dir > 0 && a < ids.length - 1)){ switchDeck(ws().focus, dir); vLock = now + 750; }
  }
}, {passive:false});

document.addEventListener('keydown', e => {
  if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')){ e.preventDefault(); setFocus(ws().focus + (e.key === 'ArrowRight' ? 1 : -1)); }
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')){ e.preventDefault(); switchDeck(ws().focus, e.key === 'ArrowDown' ? 1 : -1); }
  if (e.key === 'Escape') hidePop();
});
$('#navPrev').onclick = () => setFocus(ws().focus - 1);
$('#navNext').onclick = () => setFocus(ws().focus + 1);

