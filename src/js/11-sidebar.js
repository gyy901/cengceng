/* 层层 · 工作区列表、切换、新建与侧栏开合 */
/* ---------------- sidebar ---------------- */
function fmtTime(ts){
  const d = new Date(ts), n = new Date();
  if (d.toDateString() === n.toDateString()) return d.toTimeString().slice(0, 5);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}
let wsListLimit = 60;
function renderWsList(){
  const box = $('#wsList'); box.innerHTML = '';
  const list = [...store.workspaces].sort((a, b) => b.updatedAt - a.updatedAt);
  const curIdx = list.findIndex(w => w.id === store.currentId);
  if (curIdx >= wsListLimit) wsListLimit = curIdx + 1;
  list.slice(0, wsListLimit).forEach(w => {
    const n = Object.keys(w.threads).length - 1;
    const it = document.createElement('div');
    it.className = 'ws-item' + (w.id === store.currentId ? ' on' : '');
    it.dataset.id = w.id;
    it.title = '双击或右键重命名';
    it.innerHTML = `<div class="t"><div class="t1"></div><div class="t2">${fmtTime(w.updatedAt)}${n ? ` · ${n} 个解析` : ''}</div></div><button class="del" title="删除">×</button>`;
    it.querySelector('.t1').textContent = w.title;
    it.onclick = () => switchWs(w.id);
    it.querySelector('.del').onclick = e => { e.stopPropagation(); deleteWs(w.id); };
    box.appendChild(it);
  });
  if (list.length > wsListLimit){
    const more = document.createElement('button'); more.className = 'ws-more';
    more.textContent = `显示更多（还有 ${list.length - wsListLimit} 个）`;
    more.onclick = () => { wsListLimit += 60; renderWsList(); };
    box.appendChild(more);
  }
}
function switchWs(id){
  if (isPhone()) app.classList.add('sb-collapsed');
  if (store.currentId === id) return;
  store.currentId = id; save(); resetStage(); renderStage({instant:true});
}
function resetStage(){ hidePop(); stage.innerHTML = ''; panels = []; cardCache.clear(); }
function deleteWs(id){
  const w = store.workspaces.find(x => x.id === id);
  if (!confirm(`删除「${w.title}」整个学习工作区？里面的所有解析都会被删除。`)) return;
  Object.keys(w.threads).forEach(tid => running.get(tid)?.abort());
  store.workspaces = store.workspaces.filter(x => x.id !== id);
  store.deletedIds = [...(store.deletedIds || []), id].slice(-500);
  if (store.currentId === id){
    store.currentId = store.workspaces[0]?.id || null;
    if (!store.currentId) newWorkspace();
    resetStage(); renderStage({instant:true});
  } else renderWsList();
  save();
}
$('#newBtn').onclick = () => {
  if (isPhone()) app.classList.add('sb-collapsed');
  const before = store.currentId; const w = newWorkspace();
  if (w.id !== before){ resetStage(); renderStage({instant:true}); }
  setTimeout(() => cardEl(w.threads[w.rootId]).querySelector('textarea').focus(), 50);
};
function setSidebar(c){ app.classList.toggle('sb-collapsed', c); if (!isPhone()){ store.sidebarCollapsed = c; save(); } }
$('#sbCollapse').onclick = () => setSidebar(true);
$('#scrim').onclick = () => setSidebar(true);
const isPhone = () => innerWidth < 700;
$('#sbOpen').onclick = () => setSidebar(false);
$('#sidebar').addEventListener('transitionend', layout);

