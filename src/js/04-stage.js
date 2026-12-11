/* 层层 · 横向层舞台、面板布局、面包屑 */
/* ---------------- DOM refs ---------------- */
const stage = $('#stage'), crumbs = $('#crumbs'), app = $('#app');
let panels = [];             // panel elements by layer index
const cardCache = new Map(); // threadId -> card element
let curLayers = {L:[], actives:[]};
const running = new Map();   // threadId -> AbortController

/* ---------------- stage rendering ---------------- */
function renderStage(opts = {}){
  const w = ws(); if (!w) return;
  curLayers = layerInfo(w);
  const L = curLayers.L;
  if (w.focus > L.length - 1) w.focus = L.length - 1;
  if (w.focus < 0) w.focus = 0;
  const fresh = [];
  while (panels.length < L.length){
    const p = makePanel(panels.length);
    if (!opts.instant){
      p.classList.add('notrans');
      p.style.transform = `translateX(${stage.clientWidth + 60}px) scale(.9)`;
      p.style.opacity = 0;
      fresh.push(p);
    }
    stage.appendChild(p); panels.push(p);
  }
  while (panels.length > L.length){
    const p = panels.pop();
    p.style.opacity = 0; p.style.pointerEvents = 'none';
    p.style.transform += ' translateX(60px)';
    setTimeout(() => p.remove(), 500);
  }
  L.forEach((ids, i) => fillPanel(panels[i], i, ids));
  if (fresh.length){ void stage.offsetWidth; fresh.forEach(p => p.classList.remove('notrans')); }
  layout();
  if (opts.instant){ const rc = cardCache.get(w.rootId), sc = rc && scrollerOf(rc); if (sc) requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; }); }
  renderCrumbs(); renderWsList();
}

function makePanel(i){
  const p = document.createElement('section');
  p.className = 'panel'; p.dataset.layer = i;
  p.innerHTML = `<div class="panel-head"><span class="layer-tag"></span><span class="panel-title"></span><span class="deck-nav"><button class="dn-up" title="上一个解析 (Alt+↑)">▲</button><span class="dn-c"></span><button class="dn-down" title="下一个解析 (Alt+↓)">▼</button></span></div>
    <div class="panel-body"></div><div class="veil"><span></span></div>`;
  p.querySelector('.veil').addEventListener('click', () => setFocus(+p.dataset.layer));
  p.querySelector('.dn-up').addEventListener('click', () => switchDeck(+p.dataset.layer, -1));
  p.querySelector('.dn-down').addEventListener('click', () => switchDeck(+p.dataset.layer, 1));
  return p;
}

function fillPanel(p, i, ids){
  const w = ws();
  const tag = p.querySelector('.layer-tag'), title = p.querySelector('.panel-title');
  if (i === 0){ tag.textContent = '主线'; title.textContent = w.title; title.title = '双击或右键重命名学习主题'; }
  else {
    const parent = w.threads[w.threads[ids[0]].parentId];
    tag.textContent = `第 ${i} 层`;
    title.textContent = parent.parentId ? `「${parent.term}」里的概念` : '主线里的概念';
    title.title = '双击或右键重命名这个概念主题';
  }
  const body = p.querySelector('.panel-body');
  const want = ids.map(id => cardEl(w.threads[id]));
  const have = [...body.children];
  if (have.length !== want.length || have.some((el, k) => el !== want[k])){
    have.forEach(el => { if (!want.includes(el)) el.remove(); });
    want.forEach((el, k) => { if (body.children[k] !== el) body.insertBefore(el, body.children[k] || null); });
  }
  const activeId = curLayers.actives[i];
  want.forEach(el => { el.classList.toggle('active', i > 0 && el.dataset.tid === activeId); updateCardMeta(w.threads[el.dataset.tid]); });
  if (i > 0){
    body.classList.add('deck');
    const a = ids.indexOf(activeId);
    p.querySelector('.deck-nav').style.visibility = ids.length > 1 ? '' : 'hidden';
    p.querySelector('.dn-c').textContent = `${a + 1} / ${ids.length}`;
    p.querySelector('.dn-up').disabled = a <= 0;
    p.querySelector('.dn-down').disabled = a >= ids.length - 1;
    layoutDeck(p);
  }
}

/* Cards of one layer, stacked vertically like pages: the active one sits in the
   centre at full size, the others fold into page edges above and below it. */
function layoutDeck(p){
  const body = p.querySelector('.panel-body');
  if (!body.classList.contains('deck')) return;
  const cards = [...body.children], n = cards.length; if (!n) return;
  let a = cards.findIndex(c => c.classList.contains('active')); if (a < 0) a = n - 1;
  const H = body.clientHeight, HEAD = 48, PEEK = 9, GAP = 6;
  const A = a, B = n - 1 - a;
  const topR = A ? 6 + (Math.min(A, 3) - 1) * PEEK + HEAD + GAP : 12;
  const botR = B ? 6 + (Math.min(B, 3) - 1) * PEEK + HEAD + GAP : 14;
  const cardH = Math.max(180, H - topR - botR);
  cards.forEach((c, idx) => {
    const d = idx - a, k = Math.abs(d), kk = Math.min(k, 3);
    let y, z;
    if (d === 0){ y = topR; z = 60; }
    else if (d < 0){ y = 6 + (Math.min(A, 3) - kk) * PEEK; z = 50 - k; }
    else { y = topR + cardH + GAP + (kk >= 2 ? HEAD : 0) + (kk >= 3 ? PEEK : 0); z = 50 + k; }
    const s = 1 - kk * 0.025;
    if (!c.dataset.placed){
      c.classList.add('notrans');
      c.style.transform = `translateY(${H + 30}px)`; c.style.height = cardH + 'px';
      void c.offsetWidth; c.classList.remove('notrans'); c.dataset.placed = 1;
    }
    c.style.transform = `translateY(${y}px) scale(${s})`;
    c.style.height = cardH + 'px';
    c.style.zIndex = z;
    c.style.opacity = k > 3 ? 0 : 1;
    c.style.pointerEvents = k > 3 ? 'none' : '';
    c.classList.toggle('peek', d !== 0);
    if (k <= 1) ensureCard(c);
  });
}
function switchDeck(layer, delta){
  const w = ws(), ids = curLayers.L[layer]; if (!ids || layer === 0) return;
  const i = ids.indexOf(curLayers.actives[layer]) + delta;
  if (i < 0 || i >= ids.length) return;
  const t = w.threads[ids[i]];
  w.threads[t.parentId].activeChildId = t.id;
  hidePop(); renderStage(); save();
}

function layout(){
  const w = ws(); if (!w) return;
  const W = stage.clientWidth, f = w.focus, single = panels.length === 1, mobile = W < 700;
  const fw = mobile ? (single ? W - 16 : W - 30) : single ? Math.min(900, W - 48) : (W < 820 ? W - 76 : Math.min(860, Math.max(540, W * 0.58)));
  const fx = mobile ? (single ? 8 : 15) : (W - fw) / 2;
  const xl1 = mobile ? 5 : Math.min(24, fx - 44), xr1 = mobile ? W - 11 : Math.min(fx + fw + 22, W - 60);
  panels.forEach((p, i) => {
    const d = i - f; let x, s, o, z;
    if (d === 0)       { x = fx; s = 1; o = 1; z = 100; }
    else if (d === -1) { x = xl1; s = .9; o = 1; z = 90; }
    else if (d === -2) { x = xl1 - 18; s = .82; o = 1; z = 80; }
    else if (d < -2)   { x = xl1 - 40; s = .75; o = 0; z = 70 + d; }
    else if (d === 1)  { x = xr1; s = .9; o = 1; z = 90; }
    else if (d === 2)  { x = Math.max(xr1 + 40, W - 20); s = .82; o = 1; z = 91; }
    else               { x = W + 40; s = .75; o = 0; z = 60 - d; }
    if (mobile && Math.abs(d) >= 2) o = 0;
    p.style.width = fw + 'px';
    p.style.transform = `translateX(${x}px) scale(${s})`;
    p.style.opacity = o; p.style.zIndex = z;
    p.style.setProperty('--veil', Math.abs(d) >= 2 ? .72 : .42);
    p.style.pointerEvents = o === 0 ? 'none' : '';
    p.classList.toggle('focused', d === 0);
    p.classList.toggle('left', d < 0); p.classList.toggle('right', d > 0);
    p.querySelector('.veil span').textContent = d < 0 ? '← 回到这一层' : '进入这一层 →';
  });
  panels.forEach(layoutDeck);
  $('#navPrev').disabled = f <= 0; $('#navNext').disabled = f >= panels.length - 1;
  $('#navPrev').style.opacity = f <= 0 ? .3 : 1; $('#navNext').style.opacity = f >= panels.length - 1 ? .3 : 1;
}

function setFocus(i){
  const w = ws(); if (!w) return;
  i = Math.max(0, Math.min(panels.length - 1, i));
  if (w.focus === i) return;
  w.focus = i; hidePop(); layout(); renderCrumbs(); save();
}

function renderCrumbs(){
  const w = ws(); crumbs.innerHTML = '';
  curLayers.actives.forEach((id, i) => {
    if (i > 0){ const s = document.createElement('span'); s.className = 'crumb-sep'; s.textContent = '›'; crumbs.appendChild(s); }
    const b = document.createElement('button');
    b.className = 'crumb' + (i === w.focus ? ' on' : '');
    b.textContent = i === 0 ? (w.title || '主线') : w.threads[id].term;
    b.title = b.textContent + ' · 双击或右键重命名';
    b.onclick = () => setFocus(i);
    crumbs.appendChild(b);
  });
  const on = crumbs.querySelector('.on'); if (on) on.scrollIntoView({block:'nearest', inline:'nearest'});
}

