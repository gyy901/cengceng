/* 层层 · IndexedDB / localStorage 持久化与保存调度 */
/* ---------------- storage ---------------- */
/* Workspaces live in IndexedDB, one record each (no 5 MB localStorage cap, and only
   changed workspaces are rewritten). Small UI state stays in localStorage.          */
const LS_DATA = 'cengceng.data.v1', LS_META = 'cengceng.meta.v2', LS_SET = 'cengceng.settings.v1';
function readLS(k){ try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
let store = Object.assign({currentId:null, sidebarCollapsed:false, deletedIds:[]}, readLS(LS_META) || {}, {workspaces:[]});
let settings = Object.assign({active:'deepseek', providers:{}, level:'normal', temperature:0.7, autoRead:false, tts:{}}, readLS(LS_SET) || {});
settings.tts = Object.assign({engine:'deepseek', voice:'stella', browserVoice:'', base:'', key:'', model:'', customVoice:'', fallback:true}, settings.tts || {});
let saveTimer, useLS = false;
const idbStamp = new Map();                      // workspace id -> updatedAt already in IndexedDB
let _db;
function idb(){
  if (_db) return _db;
  _db = new Promise((res, rej) => {
    const r = indexedDB.open('cengceng', 2);
    r.onupgradeneeded = () => { const db = r.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('ws')) db.createObjectStore('ws', {keyPath:'id'}); };
    r.onsuccess = () => res(r.result); r.onerror = () => { _db = null; rej(r.error); };
  });
  return _db;
}
async function wsAll(){ try { const db = await idb(); return await new Promise((res, rej) => { const q = db.transaction('ws').objectStore('ws').getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error); }); } catch { return null; } }
async function wsPut(list){
  if (!list.length) return true;
  try { const db = await idb(); await new Promise((res, rej) => { const tx = db.transaction('ws', 'readwrite'), st = tx.objectStore('ws'); list.forEach(w => st.put(w)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); return true; }
  catch(e){ if (fsState !== 'on') toast('保存失败：' + (e.message || e)); return false; }
}
async function wsDel(id){ try { const db = await idb(); await new Promise(res => { const tx = db.transaction('ws', 'readwrite'); tx.objectStore('ws').delete(id); tx.oncomplete = res; tx.onerror = res; }); } catch {} }
async function kvGet(k){ try { const db = await idb(); return await new Promise(res => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); } catch { return null; } }
async function kvSet(k, v){ try { const db = await idb(); await new Promise(res => { const tx = db.transaction('kv', 'readwrite'); const st = tx.objectStore('kv'); v === undefined ? st.delete(k) : st.put(v, k); tx.oncomplete = res; tx.onerror = res; }); } catch {} }

function save(){ clearTimeout(saveTimer); saveTimer = setTimeout(flushSave, 300); }
async function flushSave(){
  const {workspaces, ...meta} = store;
  try { localStorage.setItem(LS_META, JSON.stringify(meta)); } catch {}
  if (useLS){
    try { localStorage.setItem(LS_DATA, JSON.stringify(store)); } catch(e){ if (fsState !== 'on') toast('保存失败：浏览器空间不够了，建议连接本地文件夹或导出备份'); }
  } else {
    const dirty = workspaces.filter(w => w.id === store.currentId || idbStamp.get(w.id) !== w.updatedAt);
    if (await wsPut(dirty)) dirty.forEach(w => idbStamp.set(w.id, w.updatedAt));
    const live = new Set(workspaces.map(w => w.id));
    for (const id of [...idbStamp.keys()]) if (!live.has(id)){ await wsDel(id); idbStamp.delete(id); }
  }
  scheduleFolderWrite();
}
function saveSettings(){ try { localStorage.setItem(LS_SET, JSON.stringify(settings)); } catch {} }
function cleanStreaming(list){
  list.forEach(w => Object.values(w.threads || {}).forEach(t => t.messages.forEach(m => {
    if (m.streaming){ m.streaming = false; if (!m.content) m.content = '*（上次没有生成完）*'; }
  })));
}

