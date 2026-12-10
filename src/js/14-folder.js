/* 层层 · 本地文件夹存储（File System Access API） */
/* ---------------- 本地文件夹存储（File System Access API，电脑版 Chrome / Edge） ---------------- */
const FS_OK = typeof window.showDirectoryPicker === 'function';
const DATA_FILE = 'cengceng-data.json', INDEX_FILE = 'cengceng-index.json', DATA_DIR = 'data', NOTES_DIR = '学习笔记', RECORDS_DIR = '学习记录';
const fsStamp = new Map();                      // workspace id -> updatedAt already in the folder
let fsDataIds = new Set(), fsLegacy = false;
let dirHandle = null, fsState = 'off';          // off | need-permission | on
let fsTimer = null, fsWriting = false, fsAgain = false;
const notesStamp = new Map();                   // workspace id -> updatedAt already written


async function writeText(dir, name, text){
  const fh = await dir.getFileHandle(name, {create:true});
  const wr = await fh.createWritable(); await wr.write(text); await wr.close();
}
async function readJSON(dir, name){
  try { const fh = await dir.getFileHandle(name); return JSON.parse(await (await fh.getFile()).text()); }
  catch { return null; }
}
/* merge folder data into the browser copy: newer workspace wins, deletions are remembered */
function mergeData(remote){
  if (!remote || !Array.isArray(remote.workspaces)) return false;
  const dead = new Set([...(store.deletedIds || []), ...(remote.deletedIds || [])]);
  store.deletedIds = [...dead].slice(-500);
  let changed = false;
  const before = store.workspaces.length;
  store.workspaces = store.workspaces.filter(w => !dead.has(w.id));
  if (store.workspaces.length !== before) changed = true;
  remote.workspaces.forEach(rw => {
    if (!rw || !rw.id || !rw.threads || dead.has(rw.id)) return;
    const i = store.workspaces.findIndex(w => w.id === rw.id);
    if (i < 0){ store.workspaces.push(rw); changed = true; }
    else if ((rw.updatedAt || 0) > (store.workspaces[i].updatedAt || 0)){ store.workspaces[i] = rw; changed = true; }
  });
  // drop the empty "新的学习" placeholder if the folder brought real work
  if (changed){
    const empties = store.workspaces.filter(w => !w.threads[w.rootId]?.messages.length);
    if (store.workspaces.length > empties.length && empties.length) store.workspaces = store.workspaces.filter(w => !empties.includes(w));
    if (!store.workspaces.length) newWorkspace();
    if (!ws()) store.currentId = [...store.workspaces].sort((a, b) => b.updatedAt - a.updatedAt)[0].id;
  }
  return changed;
}
async function useFolder(h, fresh){
  dirHandle = h; fsStamp.clear(); notesStamp.clear(); fsDataIds = new Set(); fsNoteFiles = {};
  let changed = false, count = 0;
  const idx = await readJSON(h, INDEX_FILE);
  if (idx && Array.isArray(idx.workspaces)){
    // read the small index first, then only the workspaces that are newer than ours
    const dead = new Set([...(store.deletedIds || []), ...(idx.deletedIds || [])]);
    const dd = await h.getDirectoryHandle(DATA_DIR, {create:true});
    const adopted = [];
    for (const e of idx.workspaces){
      if (!e || !e.id || dead.has(e.id)) continue;
      const local = store.workspaces.find(w => w.id === e.id);
      if (local && (local.updatedAt || 0) >= (e.updatedAt || 0)){ if (local.updatedAt === e.updatedAt) fsStamp.set(e.id, e.updatedAt); continue; }
      const w = await readJSON(dd, e.id + '.json');
      if (w && w.threads){ cleanStreaming([w]); adopted.push(w); fsStamp.set(w.id, w.updatedAt); }
    }
    count = idx.workspaces.length;
    changed = mergeData({workspaces:adopted, deletedIds:idx.deletedIds || []});
    fsNoteFiles = idx.noteFiles || {}; fsDataIds = new Set(idx.workspaces.map(e => e.id));
  } else {
    const legacy = await readJSON(h, DATA_FILE), data = legacy && (legacy.data || legacy);
    if (data){ cleanStreaming(data.workspaces || []); changed = mergeData(data); count = data.workspaces?.length || 0; fsNoteFiles = data.noteFiles || {}; fsLegacy = true; }
  }
  fsState = 'on';
  if (changed){ save(); resetStage(); renderStage({instant:true}); }
  updateFsUI();
  await writeFolderNow();
  if (fresh) toast(count ? `已连接「${h.name}」，读取并合并了 ${count} 个工作区` : `已连接「${h.name}」，之后会自动保存到这里`);
}
let fsNoteFiles = {};                            // workspace id -> markdown file name
async function writeFolderNow(){
  if (fsState !== 'on' || !dirHandle) return;
  if (fsWriting){ fsAgain = true; return; }
  fsWriting = true;
  try {
    const live = store.workspaces.filter(w => w.threads[w.rootId]?.messages.length);
    // data: one JSON file per workspace, only rewritten when it changed
    const dd = await dirHandle.getDirectoryHandle(DATA_DIR, {create:true});
    for (const w of live){
      if (w.id !== store.currentId && fsStamp.get(w.id) === w.updatedAt) continue;
      await writeText(dd, w.id + '.json', JSON.stringify(w));
      fsStamp.set(w.id, w.updatedAt);
    }
    const liveIds = new Set(live.map(w => w.id));
    for (const id of fsDataIds) if (!liveIds.has(id)){ try { await dd.removeEntry(id + '.json'); } catch {} }
    fsDataIds = liveIds;
    // notes: one Markdown file per workspace that has content
    const nd = await dirHandle.getDirectoryHandle(NOTES_DIR, {create:true});
    const keep = {};
    for (const w of live){
      const name = `${safeName(w.title)}-${w.id.slice(0, 4)}.md`;
      keep[w.id] = name;
      if (fsNoteFiles[w.id] === name && notesStamp.get(w.id) === w.updatedAt) continue;
      await writeText(nd, name, notesMarkdown(w));
      notesStamp.set(w.id, w.updatedAt);
    }
    for (const [id, name] of Object.entries(fsNoteFiles)){
      if (keep[id] !== name){ try { await nd.removeEntry(name); } catch {} }
    }
    fsNoteFiles = keep;
    await writeText(dirHandle, INDEX_FILE, JSON.stringify({app:'cengceng', version:2, savedAt:new Date().toISOString(),
      deletedIds:store.deletedIds || [], noteFiles:fsNoteFiles,
      workspaces:live.map(w => ({id:w.id, title:w.title, updatedAt:w.updatedAt}))}, null, 1));
    if (fsLegacy){ try { await dirHandle.removeEntry(DATA_FILE); } catch {} fsLegacy = false; }
  } catch(e){
    if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')){ fsState = 'need-permission'; updateFsUI(); }
    else { console.warn('folder save failed', e); toast('保存到本地文件夹失败：' + (e.message || e)); }
  } finally {
    fsWriting = false;
    if (fsAgain){ fsAgain = false; scheduleFolderWrite(); }
  }
}
function scheduleFolderWrite(){
  if (fsState !== 'on') return;
  clearTimeout(fsTimer); fsTimer = setTimeout(writeFolderNow, 1200);
}
async function pickFolder(){
  if (!FS_OK){ toast('当前浏览器不支持，请用电脑上的 Chrome 或 Edge'); return; }
  try {
    const h = await preferRecordsDir(await window.showDirectoryPicker({id:'cengceng', mode:'readwrite'}));
    await kvSet('dir', h);
    await useFolder(h, true);
  } catch(e){ if (e.name !== 'AbortError') toast('无法使用这个文件夹：' + (e.message || e)); }
}
/* if the user picked the app folder itself, save into its 学习记录 sub-folder */
async function preferRecordsDir(h){
  if (h.name === RECORDS_DIR) return h;
  let isApp = false;
  for (const n of ['index.html', '层层学习助理.html']){ try { await h.getFileHandle(n); isApp = true; break; } catch {} }
  if (!isApp){ try { await h.getDirectoryHandle(RECORDS_DIR); isApp = true; } catch {} }
  return isApp ? await h.getDirectoryHandle(RECORDS_DIR, {create:true}) : h;
}
async function reconnectFolder(){
  if (!dirHandle) return pickFolder();
  try {
    const p = await dirHandle.requestPermission({mode:'readwrite'});
    if (p === 'granted') await useFolder(dirHandle, true);
    else toast('没有获得文件夹权限，记录暂时只存在浏览器里');
  } catch(e){ toast('重新连接失败：' + (e.message || e)); }
}
async function disconnectFolder(){
  if (!confirm('断开本地文件夹？文件夹里已经保存的内容不会被删除，之后的记录只存在浏览器里。')) return;
  await kvSet('dir', undefined); dirHandle = null; fsState = 'off'; updateFsUI(); toast('已断开本地文件夹');
}
function updateFsUI(){
  const st = $('#fsStatus'), name = dirHandle?.name || '';
  if (!FS_OK){ st.style.display = 'none'; }
  else {
    st.style.display = '';
    st.className = fsState === 'on' ? 'on' : fsState === 'need-permission' ? 'warn' : '';
    st.innerHTML = fsState === 'on' ? `📁 <span>自动保存到「${esc(name)}」</span>`
      : fsState === 'need-permission' ? `⚠️ <span>点这里重新连接「${esc(name)}」</span>`
      : `📁 <span>保存到本地文件夹…</span>`;
    st.title = fsState === 'on' ? '学习记录正自动保存到本地文件夹（点击可在设置里更换）' : '';
  }
  // settings dialog row
  $('#fsRowText').textContent = !FS_OK ? '本地文件夹：当前浏览器不支持'
    : fsState === 'on' ? `已连接「${name}」` : fsState === 'need-permission' ? `「${name}」需要重新授权` : '保存到本地文件夹';
  $('#fsPick').style.display = FS_OK ? '' : 'none';
  $('#fsPick').textContent = fsState === 'need-permission' ? '重新授权' : fsState === 'on' ? '更换' : '选择文件夹';
  $('#fsOff').style.display = fsState === 'off' ? 'none' : '';
  $('#fsRowHint').textContent = !FS_OK
    ? '需要电脑上的 Chrome 或 Edge。现在学习记录保存在浏览器里，可以用下方「导出」备份。'
    : fsState === 'on' ? `对话会自动保存到这个文件夹（完整数据在 data 里，「${NOTES_DIR}」里是每个工作区的 Markdown 笔记）。换电脑或浏览器时选同一个文件夹即可接着用。API Key 不会写进文件夹。`
    : '选择下载包里自带的「学习记录」文件夹（选整个「层层」文件夹也行，会自动存进「学习记录」），之后的对话会自动保存进去，并为每个工作区生成 Markdown 笔记。';
  document.querySelectorAll('.fs-hint').forEach(e => e.style.display = (!FS_OK || fsState === 'on') ? 'none' : '');
  $('#dataRowText').textContent = fsState === 'on' ? '浏览器里也保留一份缓存' : '学习记录保存在这个浏览器里';
}
$('#fsPick').onclick = () => fsState === 'need-permission' ? reconnectFolder() : pickFolder();
$('#fsOff').onclick = disconnectFolder;
$('#fsStatus').onclick = () => fsState === 'need-permission' ? reconnectFolder() : openSettings();
async function initFolder(){
  updateFsUI();
  if (!FS_OK) return;
  const h = await kvGet('dir'); if (!h) return;
  dirHandle = h;
  try {
    const p = await h.queryPermission({mode:'readwrite'});
    if (p === 'granted') await useFolder(h, false);
    else { fsState = 'need-permission'; updateFsUI(); }
  } catch { fsState = 'need-permission'; updateFsUI(); }
}

