/* 层层 · 主题重命名：侧栏条目与文档显示区双击 / 右键改名 */
/* ---------------- 目标识别 ---------------- */
/* 返回 {kind:'ws'|'thread', id, name, el}，所有可改名的位置共用同一套逻辑 */
function findRenameTarget(el){
  if (!(el instanceof Element)) return null;
  const item = el.closest('#wsList .ws-item');
  if (item && !el.closest('.del')){
    const w = store.workspaces.find(x => x.id === item.dataset.id);
    if (w) return {kind:'ws', id:w.id, name:w.title || '未命名', el:item};
  }
  if (el.closest('#ctxMenu')) return ctxTarget;

  const mapTitle = el.closest('#mapTitle');
  if (mapTitle || el.closest('.notes-paper h1')){
    const w = ws(); if (w) return {kind:'ws', id:w.id, name:w.title || '未命名', el:mapTitle || el};
  }

  const panelTitle = el.closest('.panel-head .panel-title');
  if (panelTitle){
    const p = panelTitle.closest('.panel'), i = +(p?.dataset.layer ?? -1), w = ws();
    if (w && i >= 0){
      const ids = curLayers.L[i] || [];
      if (i === 0) return {kind:'ws', id:w.id, name:w.title || '未命名', el:panelTitle};
      const parent = w.threads[w.threads[ids[0]]?.parentId];
      if (parent) return {kind:'thread', id:parent.id, name:parent.term, el:panelTitle};
    }
  }

  const crumb = el.closest('#crumbs .crumb');
  if (crumb){
    const idx = [...crumbs.children].filter(x => x.classList.contains('crumb')).indexOf(crumb);
    const w = ws(); if (!w || idx < 0) return null;
    if (idx === 0) return {kind:'ws', id:w.id, name:w.title || '未命名', el:crumb};
    const id = curLayers.actives[idx], t = id && w.threads[id];
    if (t) return {kind:'thread', id:t.id, name:t.term, el:crumb};
  }

  const term = el.closest('.card.child .card-term');
  if (term){
    const id = term.closest('.card')?.dataset.tid, t = id && ws()?.threads[id];
    if (t) return {kind:'thread', id:t.id, name:t.term, el:term};
  }
  return null;
}

/* ---------------- 右键菜单 ---------------- */
const ctxMenu = $('#ctxMenu'), ctxRename = $('#ctxRename');
let ctxTarget = null;
function hideCtxMenu(){ ctxMenu.classList.remove('show'); ctxTarget = null; }
function showCtxMenu(x, y, target){
  ctxTarget = target;
  ctxRename.textContent = target.kind === 'ws' ? '✏️ 重命名这个学习主题' : '✏️ 重命名这个概念主题';
  ctxMenu.classList.add('show');
  const r = ctxMenu.getBoundingClientRect();
  ctxMenu.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  ctxMenu.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
}
document.addEventListener('contextmenu', e => {
  if (e.target.closest('#ctxMenu')){ e.preventDefault(); return; }
  const t = findRenameTarget(e.target);
  if (!t) return;
  e.preventDefault();
  hidePop();
  showCtxMenu(e.clientX, e.clientY, t);
});
ctxRename.addEventListener('click', () => {
  const t = ctxTarget; hideCtxMenu();
  if (t) openRename(t);
});
document.addEventListener('pointerdown', e => { if (!e.target.closest('#ctxMenu')) hideCtxMenu(); }, true);
document.addEventListener('scroll', hideCtxMenu, true);
addEventListener('resize', hideCtxMenu);

/* ---------------- 重命名弹窗 ---------------- */
const renameDlg = $('#renameDlg'), renameInput = $('#renameInput');
let renameTarget = null;
function openRename(t){
  if (!t) return;
  hideCtxMenu(); hidePop();
  getSelection().removeAllRanges();
  renameTarget = t;
  $('#renameDlgTitle').textContent = t.kind === 'ws' ? '✏️ 重命名学习主题' : '✏️ 重命名概念主题';
  $('#renameOld').textContent = t.name;
  renameInput.maxLength = t.kind === 'ws' ? 80 : 60;
  renameInput.value = t.name;
  renameDlg.showModal();
  requestAnimationFrame(() => { renameInput.focus(); renameInput.select(); });
}
function saveRename(){
  if (!renameTarget || !renameDlg.open) return;
  const name = renameInput.value.replace(/\s+/g, ' ').trim();
  if (!name){ toast('名称不能为空'); renameInput.focus(); return; }
  if (name === renameTarget.name){ renameDlg.close(); return; }
  const w = ws(); if (!w){ renameDlg.close(); return; }
  if (renameTarget.kind === 'ws'){
    const x = store.workspaces.find(v => v.id === renameTarget.id);
    if (!x){ renameDlg.close(); return; }
    x.title = name;
    x.titleLocked = true;                    // 手动改过之后，第一条提问不再自动覆盖标题
    x.updatedAt = Date.now();
  } else {
    const t = w.threads[renameTarget.id];
    if (!t){ renameDlg.close(); return; }
    t.term = name; w.updatedAt = Date.now();
  }
  renameDlg.close();
  save();
  refreshTitles();
  toast(`已重命名为「${name}」`);
}
function refreshTitles(){
  renderWsList(); renderCrumbs();
  panels.forEach((p, i) => fillPanel(p, i, curLayers.L[i]));
  const w = ws();
  if (w) Object.values(w.threads).forEach(t => {
    const el = cardCache.get(t.id);
    if (el && t.parentId && el.querySelector('.card-term')) el.querySelector('.card-term').textContent = t.term;
  });
  if (mapOverlay.classList.contains('show')) openMap();
}
$('#renameForm').addEventListener('submit', e => { e.preventDefault(); saveRename(); });
$('#renameCancel').addEventListener('click', () => renameDlg.close());
$('#renameSave').addEventListener('click', saveRename);
renameDlg.addEventListener('close', () => { renameTarget = null; });

/* ---------------- 双击改名 ---------------- */
document.addEventListener('dblclick', e => {
  const t = findRenameTarget(e.target);
  if (!t) return;
  e.preventDefault(); e.stopPropagation();
  openRename(t);
});
