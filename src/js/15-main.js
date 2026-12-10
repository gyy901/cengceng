/* 层层 · 提示、尺寸监听与启动流程 */
/* ---------------- misc ---------------- */
let toastTimer;
function toast(s){ const t = $('#toast'); t.textContent = s; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400); }
new ResizeObserver(() => { layout(); hidePop(); }).observe(stage);
addEventListener('resize', () => { if (refPop.classList.contains('show')) placeRefs(); });

/* ---------------- boot ---------------- */
async function boot(){
  let list = await wsAll();
  const old = readLS(LS_DATA);
  if (list === null){                                   // no IndexedDB: fall back to localStorage
    useLS = true; list = old?.workspaces || [];
    if (old && !store.currentId) store.currentId = old.currentId;
  } else {
    list.forEach(w => idbStamp.set(w.id, w.updatedAt));
    if (old && Array.isArray(old.workspaces) && old.workspaces.length){   // one-time move out of localStorage
      const have = new Set(list.map(w => w.id)), moved = old.workspaces.filter(w => !have.has(w.id));
      if (await wsPut(moved)){ moved.forEach(w => idbStamp.set(w.id, w.updatedAt)); list.push(...moved); try { localStorage.removeItem(LS_DATA); } catch {} }
      if (!store.currentId) store.currentId = old.currentId;
      if (readLS(LS_META) === null) store.sidebarCollapsed = !!old.sidebarCollapsed;
    }
  }
  cleanStreaming(list);
  store.workspaces = list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!ws()){ if (store.workspaces.length) store.currentId = store.workspaces[0].id; else newWorkspace(); }
  app.classList.toggle('sb-collapsed', !!store.sidebarCollapsed || innerWidth < 700);
  updateBadge();
  renderStage({instant:true});
  initFolder();
}
boot();
