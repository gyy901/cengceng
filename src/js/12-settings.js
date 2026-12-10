/* 层层 · 设置弹窗、连接测试、数据导入导出与清空 */
/* ---------------- settings ---------------- */
const dlg = $('#settingsDlg');
let draft = null, draftPid = null;
function updateBadge(){
  const c = getConf();
  $('#modelBadge').textContent = c.P.type === 'demo' ? '当前：演示模式' : `当前：${c.P.name} · ${c.model}${c.key ? '' : '（未填 Key）'}`;
}
function openSettings(){
  draft = JSON.parse(JSON.stringify(settings.providers)); draftPid = settings.active;
  const sel = $('#sProvider'); sel.innerHTML = '';
  Object.entries(PROVIDERS).forEach(([k, P]) => { const o = document.createElement('option'); o.value = k; o.textContent = P.name; sel.appendChild(o); });
  sel.value = draftPid; loadProviderFields(draftPid);
  $('#sLevel').value = settings.level; $('#sTemp').value = settings.temperature; $('#sTempV').textContent = settings.temperature;
  ttsFillSettings();
  $('#sTestOut').textContent = ''; $('#sTestOut').className = '';
  dlg.showModal();
}
function loadProviderFields(pid){
  const P = PROVIDERS[pid], c = draft[pid] || {};
  $('#sKeyWrap').style.display = P.type === 'demo' ? 'none' : '';
  $('#sKey').value = c.key || ''; $('#sModel').value = c.model || P.models[0] || ''; $('#sBase').value = c.base || P.base;
  $('#sModels').innerHTML = P.models.map(m => `<option value="${m}">`).join('');
}
function stashProviderFields(){
  const P = PROVIDERS[draftPid];
  draft[draftPid] = {key:$('#sKey').value.trim(), model:$('#sModel').value.trim(), base:$('#sBase').value.trim() === P.base ? '' : $('#sBase').value.trim()};
}
$('#sProvider').onchange = e => { stashProviderFields(); draftPid = e.target.value; loadProviderFields(draftPid); $('#sTestOut').textContent = ''; };
$('#sTemp').oninput = e => $('#sTempV').textContent = e.target.value;
$('#sCancel').onclick = () => dlg.close();
$('#sSave').onclick = () => {
  stashProviderFields();
  settings.providers = draft; settings.active = draftPid; settings.level = $('#sLevel').value; settings.temperature = +$('#sTemp').value;
  ttsCollectSettings();
  saveSettings(); updateBadge(); ttsUI(); dlg.close(); toast('设置已保存');
  const w = ws(); const r = w.threads[w.rootId]; if (!r.messages.length) renderMsgs(r);
};
$('#sTest').onclick = async () => {
  stashProviderFields();
  const out = $('#sTestOut'); out.className = ''; out.textContent = '正在连接…';
  const conf = getConf(draftPid, draft);
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 30000);
  let got = '';
  try {
    for await (const d of streamChat('你是一个测试助手。', [{role:'user', content:'请只回复四个字：连接成功'}], ctrl.signal, conf)){ if (d.content) got += d.content; if (got.length > 40) { ctrl.abort(); break; } }
    out.className = 'ok'; out.textContent = '✓ 连接正常，模型回复：' + (got.trim() || '（空）');
  } catch(e){
    out.className = 'bad'; out.textContent = e.name === 'AbortError' ? (got ? '✓ 连接正常，模型回复：' + got : '✗ 连接超时') : '✗ ' + e.message;
    if (e.name === 'AbortError' && got) out.className = 'ok';
  }
  clearTimeout(timer);
};
$('#settingsBtn').onclick = openSettings;

$('#dExport').onclick = () => {
  const blob = new Blob([JSON.stringify({app:'cengceng', version:1, exportedAt:new Date().toISOString(), data:store}, null, 2)], {type:'application/json'});
  const a = document.createElement('a'), d = new Date();
  a.href = URL.createObjectURL(blob);
  a.download = `层层学习记录-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('#dImport').onclick = () => $('#dFile').click();
$('#dFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const j = JSON.parse(await file.text()), list = (j.data || j).workspaces;
    if (!Array.isArray(list)) throw new Error('格式不对');
    const have = new Set(store.workspaces.map(w => w.id)); let added = 0;
    list.forEach(w => { if (w && w.id && w.threads && w.rootId && !have.has(w.id)){ store.workspaces.push(w); added++; } });
    save(); renderWsList(); toast(`导入了 ${added} 个学习工作区`);
  } catch(err){ toast('导入失败：' + err.message); }
};
$('#dClear').onclick = () => {
  if (!confirm(fsState === 'on' ? '清空全部学习记录？本地文件夹里的数据和自动生成的笔记也会一起清空，无法撤销（API Key 设置会保留）。' : '清空这个浏览器里的全部学习记录？此操作无法撤销（API Key 设置会保留）。')) return;
  running.forEach(c => c.abort());
  store.deletedIds = [...(store.deletedIds || []), ...store.workspaces.map(w => w.id)].slice(-500);
  store.workspaces = []; store.currentId = null;
  newWorkspace(); resetStage(); renderStage({instant:true}); dlg.close(); toast('已清空');
};

