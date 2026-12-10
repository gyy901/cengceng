/* 层层 · 工作区与概念树的数据结构操作 */
/* ---------------- model ---------------- */
function newThread(parentId, extra={}){ return Object.assign({id:uid(), parentId, messages:[], children:[], activeChildId:null, collapsed:false, createdAt:Date.now()}, extra); }
function newWorkspace(){
  const cur = ws();
  if (cur && !cur.threads[cur.rootId].messages.length) return cur; // reuse empty one
  const root = newThread(null);
  const w = {id:uid(), title:'新的学习', createdAt:Date.now(), updatedAt:Date.now(), rootId:root.id, threads:{[root.id]:root}, focus:0};
  store.workspaces.unshift(w); store.currentId = w.id; save();
  return w;
}
function ws(){ return store.workspaces.find(w => w.id === store.currentId); }
function layerInfo(w){
  const L = [[w.rootId]], actives = [w.rootId];
  let t = w.threads[w.rootId], guard = 0;
  while (t && t.children.length && guard++ < 60){
    L.push([...t.children]);
    if (!t.children.includes(t.activeChildId)) t.activeChildId = t.children[t.children.length - 1];
    actives.push(t.activeChildId);
    t = w.threads[t.activeChildId];
  }
  return {L, actives};
}
function depthOf(w, t){ let d = 0; while (t.parentId){ t = w.threads[t.parentId]; d++; } return d; }
function makeActive(w, t){ while (t.parentId){ const p = w.threads[t.parentId]; p.activeChildId = t.id; t = p; } }
function rootTopic(w){ const r = w.threads[w.rootId]; return (r.messages.find(m => m.role === 'user')?.content || w.title || '').slice(0, 120); }

