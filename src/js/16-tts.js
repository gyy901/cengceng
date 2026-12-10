/* 层层 · 自动朗读（TTS）：DeepSeek 语音 / 浏览器语音 / 自定义接口 */
/* ---------------- tts ---------------- */
const TTS_VOICES = {
  deepseek: [{id:'stella', name:'海星 · 女声'}, {id:'tide', name:'暗潮 · 男声'}],
};
const TTS_SAMPLE = '你好，我是层层。以后每段回答都可以这样读给你听。';
const ttsState = {session:0, playing:false, label:'', btn:null};
let ttsCur = null, ttsVoiceCache = [];

/* ---- 配置 ---- */
function ttsDeepSeekPath(base){
  const b = String(base || '').replace(/\/+$/, '');
  return /\/v1$/.test(b) ? b + '/tools/tts' : b + '/v1/tools/tts';
}
function ttsConf(override){
  const t = Object.assign({}, settings.tts, override || {});
  const engine = t.engine || 'deepseek';
  const fallback = t.fallback !== false;
  if (engine === 'browser') return {engine, voice:t.browserVoice || '', fallback:true};
  if (engine === 'custom') return {engine, fallback,
    key:(t.key || '').trim(), base:String(t.base || '').trim().replace(/\/+$/, ''),
    model:(t.model || '').trim() || 'tts-1', voice:(t.customVoice || '').trim() || 'alloy'};
  const d = (settings.providers && settings.providers.deepseek) || {};
  return {engine:'deepseek', fallback, voice:t.voice || 'stella',
    key:(d.key || '').trim(), base:String(d.base || '').trim().replace(/\/+$/, '') || 'https://api.deepseek.com'};
}

/* ---- 把 Markdown 变成适合朗读的纯文字 ---- */
function ttsClean(src){
  let s = String(src || '');
  s = s.replace(/```[\s\S]*?```/g, '\n')                       // 代码块不读
       .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')                  // 图片
       .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')                // 链接只读文字
       .replace(/\$\$[\s\S]+?\$\$/g, ' ')                      // 块级公式不读
       .replace(/\\\[[\s\S]+?\\\]/g, ' ')
       .replace(/\\\([\s\S]+?\\\)/g, ' ')
       .replace(/\$[^$\n]+\$/g, ' ');                          // 行内公式不读
  s = s.split('\n').map(line => {
    if (/^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(line)) return '';  // 表格分隔行
    return line.replace(/^\s{0,3}#{1,6}\s*/, '')
      .replace(/^\s*>\s?/, '')
      .replace(/^\s*([-*+]|\d+[.)])\s+/, '')
      .replace(/\|/g, ' ')
      .replace(/^\s*([-*_])\1{2,}\s*$/, '');
  }).join('\n');
  s = s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1')
       .replace(/[*_]{1,2}([^*_\n]+)[*_]{1,2}/g, '$1').replace(/~~([^~]+)~~/g, '$1')
       .replace(/`([^`]+)`/g, '$1');
  return s.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
}
/* 按句子切段：一段一句地合成，第一句能更快出声，也更不容易被超时打断 */
function ttsSplit(text, max = 240){
  const out = [], push = s => { const t = s.trim(); if (t) out.push(t); };
  let buf = '';
  for (const raw of (text.match(/[^。！？!?；;\n]+[。！？!?；;]?|\n+/g) || [])){
    const u = raw.trim(); if (!u) continue;
    if (u.length > max){                                       // 长句按标点软切
      if (buf){ push(buf); buf = ''; }
      let rest = u;
      while (rest.length > max){
        let cut = -1;
        for (const ch of ['，', '、', ',', '；', ';', '：', ':', ' ']){
          const k = rest.lastIndexOf(ch, max);
          if (k > cut) cut = k;
        }
        if (cut < max * .4) cut = max - 1;
        push(rest.slice(0, cut + 1)); rest = rest.slice(cut + 1);
      }
      buf = rest; continue;
    }
    if (buf && buf.length + u.length > max){ push(buf); buf = u; }
    else buf += u;
  }
  push(buf);
  return out;
}

/* ---- 系统语音 ---- */
function ttsVoices(){
  if (!('speechSynthesis' in window)) return [];
  const list = speechSynthesis.getVoices() || [];
  if (list.length) ttsVoiceCache = list;
  return ttsVoiceCache;
}
function ttsFindVoice(uri){
  const list = ttsVoices();
  if (uri){ const v = list.find(x => x.voiceURI === uri); if (v) return v; }
  return list.find(v => /^zh/i.test(v.lang) && v.localService) || list.find(v => /^zh/i.test(v.lang)) || null;
}
function ttsBrowserSpeak(text, s){
  return new Promise((resolve, reject) => {
    if (!('speechSynthesis' in window)) return reject(new Error('这个浏览器不支持语音朗读'));
    const u = new SpeechSynthesisUtterance(text);
    const v = ttsFindVoice(s.conf.voice);
    if (v){ u.voice = v; u.lang = v.lang; } else u.lang = 'zh-CN';
    let done = false;
    const end = err => {
      if (done) return; done = true;
      clearTimeout(timer); s.pendingReject = null;
      s.id !== ttsState.session ? resolve() : (err ? reject(err) : resolve());
    };
    const timer = setTimeout(() => end(null), Math.max(12000, text.length * 420));
    s.pendingReject = () => { try { speechSynthesis.cancel(); } catch {} end(null); };
    u.onend = () => end(null);
    u.onerror = ev => end(/interrupted|canceled/.test(ev.error || '') ? null : new Error('浏览器语音无法朗读'));
    try { speechSynthesis.speak(u); } catch(e){ end(e); }
  });
}

/* ---- 远端语音：DeepSeek / 自定义 OpenAI 兼容接口 ---- */
async function ttsFetchAudio(conf, text, signal){
  if (!conf.key) throw new Error(conf.engine === 'deepseek' ? '还没有填写 DeepSeek 的 API Key' : '还没有填写语音接口的 API Key');
  if (!conf.base) throw new Error('还没有填写语音接口地址');
  const url = conf.engine === 'deepseek' ? ttsDeepSeekPath(conf.base) : conf.base + '/audio/speech';
  const body = conf.engine === 'deepseek'
    ? {text, voice_id:conf.voice || 'stella', format:'wav', filter_markdown:true}
    : {model:conf.model || 'tts-1', input:text, voice:conf.voice || 'alloy', response_format:'mp3'};
  let res;
  try {
    res = await fetch(url, {method:'POST', signal,
      headers:{'content-type':'application/json', authorization:'Bearer ' + conf.key},
      body:JSON.stringify(body)});
  } catch(e){
    if (e.name === 'AbortError') throw e;
    throw new Error('连不上语音服务（网络或跨域限制）');
  }
  if (!res.ok){
    let txt = ''; try { txt = await res.text(); } catch {}
    let m = txt; try { const j = JSON.parse(txt); m = j.error?.message || j.message || txt; } catch {}
    const hint = {401:'（API Key 不正确或已失效）', 402:'（账户余额不足）', 403:'（没有权限）', 429:'（同时朗读的请求太多）', 503:'（语音服务繁忙）'}[res.status] || '';
    throw new Error(`语音接口返回 ${res.status}${hint}：${String(m).slice(0, 160)}`);
  }
  const type = (res.headers.get('content-type') || '').toLowerCase();
  if (type.includes('wav') || type.includes('wave') || type.includes('octet-stream')){
    // DeepSeek 返回的 WAV 头里 RIFF / data 长度是 0xFFFFFFFF（流式占位），
    // 浏览器会判定为无效音频，必须改写成真实长度才能播放
    const buf = ttsFixWav(await res.arrayBuffer());
    return URL.createObjectURL(new Blob([buf], {type:'audio/wav'}));
  }
  return URL.createObjectURL(await res.blob());
}
/* 把流式 WAV 的占位长度补成真实长度 */
function ttsFixWav(ab){
  const v = new DataView(ab);
  const tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o+1), v.getUint8(o+2), v.getUint8(o+3));
  if (ab.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return ab;
  v.setUint32(4, ab.byteLength - 8, true);
  let o = 12;
  while (o + 8 <= ab.byteLength){
    const id = tag(o), size = v.getUint32(o + 4, true);
    if (id === 'data'){ v.setUint32(o + 4, ab.byteLength - o - 8, true); break; }
    if (size === 0xFFFFFFFF || size <= 0) break;
    o += 8 + size + (size % 2);
  }
  return ab;
}
function ttsPlayUrl(url, s){
  return new Promise((resolve, reject) => {
    const a = new Audio(); a.preload = 'auto'; a.src = url;
    s.audio = a;
    let done = false;
    const end = err => {
      if (done) return; done = true;
      a.onended = a.onerror = null; s.pendingReject = null; s.audio = null;
      try { a.pause(); } catch {}
      URL.revokeObjectURL(url);
      s.id !== ttsState.session ? resolve() : (err ? reject(err) : resolve());
    };
    s.pendingReject = () => end(null);
    a.onended = () => end(null);
    a.onerror = () => end(new Error('音频无法播放'));
    a.play().catch(err => end(err.name === 'NotAllowedError'
      ? new Error('浏览器拦截了自动播放，点一下页面再试') : new Error('音频播放失败')));
  });
}

/* ---- 朗读主流程 ---- */
function ttsSpeak(text, opts = {}){
  const chunks = ttsSplit(ttsClean(text));
  if (!chunks.length) return false;
  ttsStop(true);
  const conf = ttsConf(opts.override);
  const s = {id: ++ttsState.session, chunks, conf, media:conf.engine !== 'browser',
    cache:new Map(), ctrl:new AbortController(), audio:null, pendingReject:null};
  if (s.media && !conf.key){
    if (conf.fallback === false){ ttsFail('还没有填写 API Key，请到设置里填写'); return false; }
    s.media = false;
    toast(conf.engine === 'deepseek' ? '还没有填写 DeepSeek 的 API Key，先用浏览器语音朗读' : '还没有填写语音接口的 API Key，先用浏览器语音朗读');
  }
  if (s.media && !conf.base){ s.media = false; toast('还没有填写语音接口地址，先用浏览器语音朗读'); }
  ttsCur = s;
  ttsState.playing = true; ttsState.label = opts.label || '正在朗读'; ttsState.btn = opts.btn || null;
  ttsUI();
  ttsRun(s).catch(e => { if (s.id === ttsState.session) ttsFail(e.message || '朗读出错'); });
  return true;
}
async function ttsRun(s){
  for (let i = 0; i < s.chunks.length; i++){
    if (s.id !== ttsState.session) return;
    if (s.media && i + 1 < s.chunks.length) ttsAudio(s, i + 1).catch(() => {});   // 预取下一句
    let ok = false;
    for (let tries = 0; tries < 2 && !ok; tries++){
      try {
        if (s.media){
          const url = await ttsAudio(s, i);
          if (s.id !== ttsState.session) return;
          await ttsPlayUrl(url, s);
        } else {
          await ttsBrowserSpeak(s.chunks[i], s);
        }
        ok = true;
      } catch(e){
        if (s.id !== ttsState.session || e?.name === 'AbortError') return;
        if (s.media && s.conf.fallback !== false){
          toast((e.message || '语音服务不可用') + '，已改用浏览器语音');
          s.media = false;                       // 后面的句子都用浏览器语音
        } else { ttsFail(e.message || '未知错误'); return; }
      }
    }
    if (!ok) return;
  }
  if (s.id === ttsState.session) ttsFinish();
}
function ttsAudio(s, i){
  if (!s.cache.has(i)) s.cache.set(i, ttsFetchAudio(s.conf, s.chunks[i], s.ctrl.signal));
  return s.cache.get(i);
}
function ttsStop(quiet){
  ttsState.session++;
  const s = ttsCur; ttsCur = null;
  if (s){
    try { s.ctrl.abort(); } catch {}
    if (s.audio){ try { s.audio.pause(); s.audio.src = ''; } catch {} s.audio = null; }
    const f = s.pendingReject; s.pendingReject = null;
    if (f){ try { f(); } catch {} }
  }
  if ('speechSynthesis' in window){ try { speechSynthesis.cancel(); } catch {} }
  ttsState.playing = false; ttsState.label = '';
  ttsUI();
  if (!quiet) toast('已停止朗读');
}
function ttsFinish(){
  ttsCur = null; ttsState.playing = false; ttsState.label = '';
  ttsUI();
}
function ttsFail(msg){
  ttsCur = null; ttsState.playing = false; ttsState.label = '';
  ttsUI(); toast('朗读失败：' + msg);
}

/* ---- 界面：顶栏开关、浮条、消息按钮 ---- */
function ttsUI(){
  const on = !!settings.autoRead, playing = ttsState.playing, btn = $('#ttsBtn');
  if (btn){
    btn.classList.toggle('on', on);
    btn.classList.toggle('speaking', playing);
    btn.querySelector('.ico').textContent = on ? '🔊' : '🔈';
    btn.title = playing
      ? (on ? '正在朗读，点击关闭自动朗读并停止' : '正在朗读…')
      : (on ? '自动朗读已开启：回答生成完会自动读（点击关闭）' : '自动朗读已关闭（点击开启）');
  }
  const bar = $('#ttsBar');
  if (bar){
    bar.classList.toggle('show', playing);
    if (playing) $('#ttsBarText').textContent = ttsState.label || '正在朗读';
  }
  if (ttsState.btn){
    if (playing){ ttsState.btn.classList.add('playing'); ttsState.btn.textContent = '⏹ 停止'; }
    else { ttsState.btn.classList.remove('playing'); ttsState.btn.textContent = '🔈 朗读'; ttsState.btn = null; }
  }
}
function ttsToggle(){
  settings.autoRead = !settings.autoRead; saveSettings();
  if (!settings.autoRead){ ttsStop(true); toast('自动朗读已关闭'); return; }
  ttsUI();
  const c = ttsConf();
  if (c.engine === 'deepseek' && !c.key) toast('自动朗读已开启。提示：还没有填 DeepSeek 的 API Key，会先用浏览器语音');
  else if (c.engine === 'custom' && !c.key) toast('自动朗读已开启。提示：语音接口还没配好，会先用浏览器语音');
  else toast('自动朗读已开启，回答生成完会读出来');
}
function ttsReadMessage(tid, mid, btn){
  const w = ws(), t = w && w.threads[tid];
  const m = t && t.messages.find(x => x.id === mid);
  if (!m || !m.content) return;
  if (ttsState.playing && ttsState.btn === btn){ ttsStop(); return; }   // 再点一次就是停
  if (!ttsSpeak(m.content, {label:'正在朗读这条回答', btn})) toast('这段回答里没有可以朗读的文字');
}
function ttsAutoRead(text){
  if (!settings.autoRead || !text) return;
  ttsSpeak(text, {label:'正在朗读回答'});
}
$('#ttsBtn').onclick = ttsToggle;
$('#ttsStop').onclick = () => ttsStop();
stage.addEventListener('click', e => {
  const b = e.target.closest('.msg-tts');
  if (b){ e.preventDefault(); ttsReadMessage(b.dataset.tid, b.dataset.mid, b); }
});

/* ---- 设置页里的 TTS 选项 ---- */
function ttsRefreshSettingsUI(){
  const engine = $('#sTtsEngine').value;
  $('#sTtsVoiceWrap').style.display = engine === 'custom' ? 'none' : '';
  $('#sTtsCustom').style.display = engine === 'custom' ? '' : 'none';
  $('#sTtsHint').textContent = {
    deepseek:'朗读用 DeepSeek 的语音合成（api.deepseek.com/v1/tools/tts），直接复用「模型服务商 · DeepSeek」里填的 API Key，不需要另外填。按字符计费。',
    browser:'用系统自带的语音，免费、离线、不消耗额度，音质取决于系统里装了哪些语音。',
    custom:'任何兼容 OpenAI /audio/speech 的语音接口都可以接。',
  }[engine] || '';
}
function ttsFillVoices(engine, t){
  const vs = $('#sTtsVoice'); vs.innerHTML = '';
  if (engine === 'browser'){
    const list = ttsVoices();
    if (!list.length) vs.innerHTML = '<option value="">（系统语音加载中…）</option>';
    list.forEach(v => {
      const o = document.createElement('option');
      o.value = v.voiceURI; o.textContent = `${v.name}${v.lang ? ' · ' + v.lang : ''}`;
      vs.appendChild(o);
    });
    vs.value = t.browserVoice || '';
    if (!vs.value && vs.options.length) vs.selectedIndex = 0;
  } else {
    TTS_VOICES.deepseek.forEach(v => {
      const o = document.createElement('option'); o.value = v.id; o.textContent = v.name;
      vs.appendChild(o);
    });
    vs.value = t.voice || 'stella';
  }
}
function ttsFillSettings(){
  const t = settings.tts;
  $('#sTtsEngine').value = t.engine || 'deepseek';
  ttsFillVoices(t.engine || 'deepseek', t);
  $('#sTtsAuto').checked = !!settings.autoRead;
  $('#sTtsBase').value = t.base || '';
  $('#sTtsModel').value = t.model || '';
  $('#sTtsKey').value = t.key || '';
  $('#sTtsCustVoice').value = t.customVoice || '';
  $('#sTtsFallback').checked = t.fallback !== false;
  ttsRefreshSettingsUI();
}
function ttsDraftConf(){
  const engine = $('#sTtsEngine').value;
  const o = {engine, base:$('#sTtsBase').value.trim(), model:$('#sTtsModel').value.trim(),
    key:$('#sTtsKey').value.trim(), customVoice:$('#sTtsCustVoice').value.trim(),
    fallback:$('#sTtsFallback').checked};
  if (engine === 'browser') o.browserVoice = $('#sTtsVoice').value;
  else if (engine === 'deepseek') o.voice = $('#sTtsVoice').value || 'stella';
  return o;
}
function ttsCollectSettings(){
  const d = ttsDraftConf(), t = settings.tts;
  t.engine = d.engine;
  if (d.engine === 'browser') t.browserVoice = d.browserVoice || '';
  else if (d.engine === 'deepseek') t.voice = d.voice || 'stella';
  t.base = d.base; t.model = d.model; t.key = d.key;
  t.customVoice = d.customVoice; t.fallback = d.fallback;
  const wasOn = !!settings.autoRead;
  settings.autoRead = $('#sTtsAuto').checked;
  if (wasOn && !settings.autoRead && ttsState.playing) ttsStop(true);
}
$('#sTtsEngine').onchange = () => {
  const engine = $('#sTtsEngine').value;
  ttsRefreshSettingsUI();
  ttsFillVoices(engine, settings.tts);              // 换引擎时刷新音色列表
};
$('#sTtsTest').onclick = () => {
  if (!ttsSpeak(TTS_SAMPLE, {override:ttsDraftConf(), label:'试听'})) toast('这段文本读不出来，换一段试试');
};
if ('speechSynthesis' in window){
  speechSynthesis.addEventListener('voiceschanged', () => {
    ttsVoices();
    if ($('#settingsDlg').open && $('#sTtsEngine').value === 'browser') ttsFillSettings();
  });
}
ttsUI();
