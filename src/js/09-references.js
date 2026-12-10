/* 层层 · 找资料：维基百科、OpenAlex 与搜索入口 */
/* ---------------- 找资料 (references) ---------------- */
const refPop = $('#refPop'), refBody = $('#refBody');
let refSeq = 0;
const enCache = new Map();
function hideRefs(){ refPop.classList.remove('show'); $('#refBtn').classList.remove('on'); refSeq++; }
function placeRefs(){
  if (innerWidth < 700){
    Object.assign(refPop.style, {left:'8px', right:'8px', width:'auto', top:'auto', bottom:'calc(8px + env(safe-area-inset-bottom))', maxHeight:'72vh'});
    return;
  }
  Object.assign(refPop.style, {right:'', width:'', bottom:'', maxHeight:''});
  const sp = selPop.getBoundingClientRect(), W = 400, M = 12;
  const w = Math.min(W, innerWidth - 24);
  let left = sp.right + 10, top = sp.top;
  if (left + w > innerWidth - M) left = sp.left - w - 10;
  if (left < M){ left = Math.max(M, Math.min(innerWidth - w - M, sp.left + sp.width / 2 - w / 2)); top = sp.bottom + 10; }
  const h = Math.min(560, innerHeight - 24);
  top = Math.max(M, Math.min(top, innerHeight - h - M));
  refPop.style.left = left + 'px'; refPop.style.top = top + 'px';
}
const hasCJK = s => /[㐀-鿿]/.test(s);
const enc = encodeURIComponent;
/* Web 技术关键词：选中这类词时把 MDN 放到最前面，学前端的人不用在一排入口里找 */
const WEB_KW = /^(?:js|javascript|ts|typescript|css|html|html5|dom|bom|api|http|https|url|uri|json|ajax|cors|cookie|cache|fetch|promise|async|await|event|array|object|function|class|closure|prototype|scope|hoist|module|import|export|node|nodejs|deno|npm|pnpm|vite|webpack|babel|react|vue|svelte|angular|svg|canvas|flex|grid|media|query|regexp|regex|string|number|boolean|map|set|stream|worker|websocket|storage|token|jwt|iframe|xhr|ssr|csr|hook|props|state|render|router|sass|less|tailwind|bootstrap|jquery|axios|spa|pwa|wasm)$/i;
const WEB_CJK = /(前端|后端|浏览器|网页|页面|网站|服务器|闭包|原型链|事件循环|跨域|选择器|异步|回调|作用域|响应式|组件|路由|虚拟\s*DOM|渲染|布局|冒泡|捕获|缓存|请求头|数组|字符串|对象|函数|变量|继承|模块化|打包|钩子|状态管理)/;
const WEB_WORDS = /(event|element|selector|fetch|promise|callback|closure|prototype|async|array|object|string|number|boolean|function|module|import|export|render|router|component|hook|props|state|dom|css|html|svg|ajax|xhr|json|http|url|uri|cookie|cache|storage|worker|stream|websocket|iterator|generator|regexp|regex|window|document|query|style|class|localstorage|sessionstorage|xmlhttprequest|requestanimation|settimeout|setinterval|intersection|mutation|observer|attribute|listener)/i;
function isWebTerm(term){
  const t = String(term || '').trim();
  if (WEB_CJK.test(t)) return true;                     // 中文的 Web 说法：闭包、事件循环、跨域
  if (!t || t.length > 40 || /\s/.test(t)) return false; // 句子或长短语不当成术语
  const id = t.replace(/\(\s*\)$/, '');                  // fetch() → fetch
  if (WEB_KW.test(id)) return true;
  if (!/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(id)) return false;
  if (WEB_WORDS.test(id)) return true;
  if (/^[a-z]/.test(id) && /[a-z][A-Z]/.test(id)) return true;   // addEventListener、localStorage
  return /^on[a-z]+$/i.test(id);                                 // onclick、onload
}
function quickLinks(term, en){
  const q = en || term;
  const list = [
    ['维基百科', `https://zh.wikipedia.org/w/index.php?search=${enc(term)}`],
    ['百度百科', `https://baike.baidu.com/search?word=${enc(term)}`],
    ['MDN 文档', `https://developer.mozilla.org/zh-CN/search?q=${enc(q)}`],
    ['Google 学术', `https://scholar.google.com/scholar?q=${enc(q)}`],
    ['百度学术', `https://xueshu.baidu.com/s?wd=${enc(term)}`],
    ['arXiv', `https://arxiv.org/search/?query=${enc(q)}&searchtype=all`],
    ['Bing', `https://www.bing.com/search?q=${enc(term)}`],
    ['B站视频', `https://search.bilibili.com/all?keyword=${enc(term)}`],
  ];
  if (isWebTerm(term)) list.unshift(list.splice(2, 1)[0]);      // MDN 提前到第一个
  return list.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${n}</a>`).join('');
}
function refSection(id, title, inner, note){ return `<div class="ref-sec" id="${id}"><h4>${title}</h4>${note || ''}<div class="ref-list">${inner}</div></div>`; }
function setSec(id, html){ const el = refBody.querySelector('#' + id + ' .ref-list'); if (el) el.innerHTML = html; }
function stripTags(h){ const d = document.createElement('div'); d.innerHTML = h || ''; return d.textContent; }
async function fetchJSON(url, ms = 9000){
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, {signal:c.signal}); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
async function wikiSearch(lang, q){
  const j = await fetchJSON(`https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${enc(q)}&srlimit=3&format=json&utf8=1&origin=*`);
  return (j.query?.search || []).map(x => ({
    title:x.title, snippet:stripTags(x.snippet),
    url:`https://${lang}.wikipedia.org/${lang === 'zh' ? 'zh-cn' : 'wiki'}/${enc(x.title.replace(/ /g, '_'))}`,
    meta:lang === 'zh' ? '维基百科（中文）' : 'Wikipedia (English)'
  }));
}
async function openAlexSearch(q){
  const j = await fetchJSON(`https://api.openalex.org/works?search=${enc(q)}&per-page=10&select=id,display_name,publication_year,cited_by_count,doi,primary_location,authorships`);
  return (j.results || []).filter(x => x.display_name)
    .sort((a, b) => (b.cited_by_count || 0) - (a.cited_by_count || 0)).slice(0, 5)
    .map(x => {
      const au = (x.authorships || []).map(a => a.author?.display_name).filter(Boolean);
      const venue = x.primary_location?.source?.display_name;
      return {
        title:stripTags(x.display_name),
        url:x.doi || x.primary_location?.landing_page_url || x.id,
        meta:[au.slice(0, 2).join(', ') + (au.length > 2 ? ' 等' : ''), x.publication_year, venue, `被引 ${(x.cited_by_count || 0).toLocaleString()} 次`].filter(Boolean).join(' · ')
      };
    });
}
function itemsHtml(items){
  if (!items.length) return '<div class="ref-state">没有找到相关结果</div>';
  return items.map(it => `<a class="ref-item" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">
    <div class="rt">${esc(it.title)}</div>${it.snippet ? `<div class="rs">${esc(it.snippet)}</div>` : ''}<div class="rm">${esc(it.meta)}</div></a>`).join('');
}
async function englishTerm(info){
  const term = info.term;
  if (!hasCJK(term)) return term;
  if (enCache.has(term)) return enCache.get(term);
  const conf = getConf();
  if (conf.P.type === 'demo' || !conf.key) return null;
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 12000);
  let out = '';
  try {
    for await (const d of streamChat('你是学术术语翻译器。只输出英文术语本身，不要解释、不要引号、不要句号。',
      [{role:'user', content:`把「${term}」翻译成学术界通用的英文名称。它出现在这段话里：${(info.context || '').slice(0, 200)}`}], ctrl.signal, conf)){
      if (d.content) out += d.content; if (out.length > 120) break;
    }
  } catch { return null; } finally { clearTimeout(t); }
  out = out.split('\n')[0].replace(/["“”'。.*`]/g, '').trim().slice(0, 80);
  if (!out || hasCJK(out)) return null;
  enCache.set(term, out); return out;
}
async function openRefs(info){
  const id = ++refSeq;
  $('#refBtn').classList.add('on');
  $('#refTitle').innerHTML = `「${esc(info.term)}」的相关资料<span class="en" id="refEn"></span>`;
  const loading = '<div class="ref-state">正在检索…</div>';
  const webHint = isWebTerm(info.term)
    ? '<div class="ref-state">Web 技术词：优先点上面的「MDN 文档」，百科和文献未必对得上。</div>' : '';
  refBody.innerHTML = refSection('rq', '快速搜索', `<div class="ref-chips">${quickLinks(info.term)}</div>`)
    + refSection('rw', '百科条目', loading, webHint) + refSection('rp', '学术文献 · 按被引次数排序', loading);
  refPop.classList.add('show'); placeRefs(); refBody.scrollTop = 0;
  const alive = () => id === refSeq;
  const fail = '<div class="ref-state">暂时无法访问（可能被网络限制），可以用上面的快速搜索。</div>';

  const zhP = hasCJK(info.term) ? wikiSearch('zh', info.term).catch(() => null) : Promise.resolve([]);
  const en = await englishTerm(info);
  if (!alive()) return;
  if (en && en !== info.term){
    $('#refEn').textContent = en;
    setSec('rq', `<div class="ref-chips">${quickLinks(info.term, en)}</div>`);
  }
  const enP = en ? wikiSearch('en', en).catch(() => null) : Promise.resolve([]);
  const paperQ = en || info.term;
  Promise.all([zhP, enP]).then(([zh, enw]) => {
    if (!alive()) return;
    if (zh === null && enw === null) return setSec('rw', fail);
    setSec('rw', itemsHtml([...(zh || []), ...(enw || [])].slice(0, 5)));
  });
  openAlexSearch(paperQ).then(items => {
    if (!alive()) return;
    let html = itemsHtml(items);
    if (!en && hasCJK(info.term)) html += '<div class="ref-state">提示：学术库以英文为主。填好模型 API Key 后会自动把术语译成英文再检索，结果更准。</div>';
    setSec('rp', html);
  }).catch(() => { if (alive()) setSec('rp', fail); });
}

