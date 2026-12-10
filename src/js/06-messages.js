/* 层层 · 消息分页渲染、流式更新、欢迎页 */
/* ---------------- messages ---------------- */
const PAGE = 40, shownCount = new Map();       // thread id -> how many recent messages are rendered
function renderMsgs(t){
  const el = cardCache.get(t.id); if (!el) return;
  el.dataset.lazy = '';
  const box = el.querySelector('.msgs'); box.innerHTML = '';
  const vis = t.messages.filter(m => !m.hidden);
  if (!t.parentId && !vis.length){ box.appendChild(welcomeEl(t)); return; }
  const n = Math.min(vis.length, shownCount.get(t.id) || PAGE);
  if (vis.length > n){
    const more = document.createElement('button');
    more.className = 'load-more'; more.dataset.tid = t.id;
    more.textContent = `↑ 加载更早的 ${Math.min(PAGE, vis.length - n)} 条（共 ${vis.length} 条）`;
    more.onclick = () => loadEarlier(t);
    box.appendChild(more);
  }
  vis.slice(vis.length - n).forEach(m => box.appendChild(msgEl(t, m)));
}
function loadEarlier(t){
  const el = cardCache.get(t.id); if (!el) return;
  const sc = scrollerOf(el), h0 = sc.scrollHeight, top0 = sc.scrollTop;
  shownCount.set(t.id, (shownCount.get(t.id) || PAGE) + PAGE);
  renderMsgs(t);
  sc.scrollTop = top0 + (sc.scrollHeight - h0);          // keep the reader's place
}
function ensureCard(el){
  if (el.dataset.lazy !== '1') return;
  const t = ws()?.threads[el.dataset.tid]; if (t) renderMsgs(t);
}
let lazyBusy = false;
stage.addEventListener('scroll', e => {
  const sc = e.target; if (!(sc instanceof Element) || sc.scrollTop > 80 || lazyBusy) return;
  const btn = sc.querySelector('.load-more'); if (!btn || scrollerOf(btn.closest('.card')) !== sc) return;
  const t = ws()?.threads[btn.dataset.tid]; if (!t) return;
  lazyBusy = true; requestAnimationFrame(() => { loadEarlier(t); lazyBusy = false; });
}, true);
function msgEl(t, m){
  const d = document.createElement('div');
  d.className = 'msg ' + m.role; d.dataset.mid = m.id;
  if (m.role === 'assistant'){
    const th = document.createElement('details'); th.className = 'think';
    th.innerHTML = '<summary>思考过程</summary><div class="think-body"></div>';
    d.appendChild(th);
  }
  const md = document.createElement('div'); md.className = 'md'; md.dataset.tid = t.id; md.dataset.mid = m.id;
  d.appendChild(md);
  if (m.role === 'assistant'){
    const tools = document.createElement('div'); tools.className = 'msg-tools';
    tools.innerHTML = `<button type="button" class="msg-tts" data-tid="${t.id}" data-mid="${m.id}" title="朗读这条回答">🔈 朗读</button>`;
    d.appendChild(tools);
  }
  fillMsg(d, m);
  return d;
}
function fillMsg(d, m){
  const md = d.querySelector('.md');
  if (m.role === 'user') md.innerHTML = esc(m.content).replace(/\n/g, '<br>');
  else {
    md.innerHTML = (m.streaming && !m.content) ? '<span class="dots"><i></i><i></i><i></i></span>' : renderMd(m.content);
    const th = d.querySelector('.think');
    if (m.reasoning){ th.style.display = ''; th.querySelector('.think-body').textContent = m.reasoning; if (m.streaming && !m.content) th.open = true; }
    else th.style.display = 'none';
    const tools = d.querySelector('.msg-tools');
    if (tools) tools.style.display = (m.streaming || m.error || !m.content) ? 'none' : '';
  }
  if (!m.streaming){ applyMarks(md, m.marks); applyNotes(md, m.notes); }
  d.classList.toggle('error', !!m.error);
}
function rerenderMsg(t, m){
  const card = cardCache.get(t.id); if (!card) return;
  const d = card.querySelector(`.msg[data-mid="${m.id}"]`);
  d ? fillMsg(d, m) : renderMsgs(t);
}
const pendingUpd = new Set();
function scheduleMsgUpdate(t, m){
  if (pendingUpd.has(m.id)) return; pendingUpd.add(m.id);
  requestAnimationFrame(() => {
    pendingUpd.delete(m.id);
    const card = cardCache.get(t.id); if (!card) return;
    const sc = scrollerOf(card);
    const follow = sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 160;
    rerenderMsg(t, m);
    if (follow) sc.scrollTop = sc.scrollHeight;
  });
}
function scrollerOf(card){ return card.classList.contains('root') ? card.closest('.panel-body') : card.querySelector('.card-body'); }
function scrollToCard(tid, flash){
  setTimeout(() => {
    const card = cardCache.get(tid); if (!card) return;
    if (flash){ card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash'); }
  }, 120);
}

function welcomeEl(){
  const d = document.createElement('div'); d.className = 'welcome';
  const P = PROVIDERS[settings.active], cfg = settings.providers[settings.active] || {};
  const needKey = P.type !== 'demo' && !(cfg.key || '').trim();
  d.innerHTML = `<h1>今天想弄懂什么？</h1>
    <p>先问一个问题。回答里遇到看不懂的词，<b>选中它（手机上长按），点「解析」</b>，右边会展开新的一层专门讲这个词；讲解里还有不懂的，就继续选、继续往右剥。</p>
    <div class="how"><div><b>① 提问</b>在主线里问你的大问题</div><div><b>② 选词解析</b>不懂的词选中 → 解析</div><div><b>③ 层层深入</b>点左右两侧的层来回切换</div></div>
    <div class="examples"></div>
    ${FS_OK && fsState !== 'on' ? `<div class="fs-hint">💾 想把学习记录存在电脑上？<button data-act="folder">选择保存文件夹</button>${location.protocol === 'file:' ? '，选下载包里自带的「学习记录」文件夹就行。' : '。'}</div>` : ''}
    ${needKey ? `<div class="keywarn">还没有填写 ${esc(P.name)} 的 API Key。<button data-act="settings">去设置</button>，或者 <button data-act="demo">先用演示模式体验</button>。</div>` : ''}`;
  ['量子力学到底是什么？', '用通俗的话讲讲区块链的原理', '神经网络是怎么"学习"的？', '通货膨胀为什么会发生？'].forEach(q => {
    const b = document.createElement('button'); b.textContent = q;
    b.onclick = () => send(ws().rootId, q);
    d.querySelector('.examples').appendChild(b);
  });
  d.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    if (b.dataset.act === 'settings') openSettings();
    else if (b.dataset.act === 'folder') pickFolder();
    else { settings.active = 'demo'; saveSettings(); updateBadge(); renderMsgs(ws().threads[ws().rootId]); toast('已切换到演示模式'); }
  });
  return d;
}

