/* 层层 · 学习地图：思维导图、学习笔记与各类导出 */
/* ---------------- 学习地图：思维导图 + 学习笔记 + 导出 ---------------- */
const mapOverlay = $('#mapOverlay'), mapView = $('#mapView'), notesView = $('#notesView');
let mapZoom = 1, mapSize = {w:0, h:0};
const DEPTH_COLORS = ['#2d6a5a', '#3b7ea6', '#b0723a', '#8a5aa8', '#b5452f', '#5a7d2d'];
const safeName = s => (s || '学习').replace(/[\\/:*?"<>|\n\r]/g, '').trim().slice(0, 40) || '学习';

function plainText(src){
  return (src || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\$\$([\s\S]+?)\$\$/g, '[公式]').replace(/\\\[([\s\S]+?)\\\]/g, '[公式]')
    .replace(/\\\(([\s\S]+?)\\\)/g, '$1').replace(/\$([^$\n]+)\$/g, '$1')
    .replace(/`([^`]+)`/g, '$1').replace(/\*\*|__|\*|~~/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
}
/* one-line summary of an explanation, no extra AI call */
function summarize(src, term){
  const lines = plainText(src).split('\n').map(l => l.replace(/^\s*(#{1,6}|>|[-+]|\d+[.、)])\s*/, '').trim())
    .filter(l => l && !/^[（(].*[）)]$/.test(l) && l.length > 4);
  let t = lines[0] || '';
  if (term && t.startsWith(term)) t = t.slice(term.length).replace(/^[\s，,：:是（(）)]*/, '');
  t = t.replace(/^.{0,14}?(一句话|大白话|简单来说|简单说|通俗地说|通俗说|说白了)[^：:，。]{0,8}[：:]\s*/, '')
       .replace(/^[^：:，。]{1,10}[：:]\s*/, '');           // drop labels like「一句话说清楚：」
  const cut = t.search(/[。！？!?]/);
  if (cut > 8 && cut < 70) t = t.slice(0, cut + 1);
  return t.length > 70 ? t.slice(0, 68) + '…' : t;
}
function buildTree(w){
  const mk = (t, depth) => {
    const ans = t.messages.find(m => m.role === 'assistant' && !m.error && m.content);
    return {id:t.id, depth, t,
      title: depth === 0 ? (rootTopic(w) || w.title) : t.term,
      summary: depth === 0 ? '' : summarize(ans?.content || '', t.term),
      children: t.children.map(c => w.threads[c]).filter(Boolean).map(c => mk(c, depth + 1))};
  };
  return mk(w.threads[w.rootId], 0);
}

const measureCtx = document.createElement('canvas').getContext('2d');
const FONT = '-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
function wrapText(text, px, weight, maxW, maxLines){
  measureCtx.font = `${weight} ${px}px ${FONT}`;
  const out = []; let line = '';
  for (const ch of text){
    if (measureCtx.measureText(line + ch).width > maxW){
      out.push(line); line = ch;
      if (out.length === maxLines){ break; }
    } else line += ch;
  }
  if (out.length < maxLines && line) out.push(line);
  else if (out.length === maxLines && (line || text.length > out.join('').length)){
    let last = out[maxLines - 1];
    while (last && measureCtx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
    out[maxLines - 1] = last + '…';
  }
  return out;
}

function mapSvg(w){
  const tree = buildTree(w);
  const RW = 250, NW = 230, GX = 70, GY = 16, PAD = 36;
  // node heights from wrapped text
  const prep = n => {
    if (n.depth === 0){ n.lines = wrapText(n.title, 16, 700, RW - 32, 3); n.h = 42 + n.lines.length * 22; }
    else { n.tl = wrapText(n.title, 14.5, 700, NW - 30, 1); n.sl = n.summary ? wrapText(n.summary, 12, 400, NW - 30, 2) : []; n.h = 40 + n.sl.length * 17; }
    n.w = n.depth === 0 ? RW : NW;
    n.children.forEach(prep);
  };
  prep(tree);
  let cursor = PAD;
  const place = n => {
    n.x = PAD + (n.depth === 0 ? 0 : RW + GX + (n.depth - 1) * (NW + GX));
    if (!n.children.length){ n.y = cursor; cursor += n.h + GY; }
    else {
      n.children.forEach(place);
      const a = n.children[0], b = n.children[n.children.length - 1];
      n.y = Math.max(PAD, (a.y + a.h / 2 + b.y + b.h / 2) / 2 - n.h / 2);
      if (n.y + n.h + GY > cursor) cursor = n.y + n.h + GY;
    }
  };
  place(tree);
  let maxX = 0, maxY = 0, count = 0;
  const all = []; const walk = n => { all.push(n); count++; maxX = Math.max(maxX, n.x + n.w); maxY = Math.max(maxY, n.y + n.h); n.children.forEach(walk); }; walk(tree);
  const W = maxX + PAD, H = Math.max(maxY + PAD, 200);
  let edges = '', nodes = '';
  all.forEach(n => n.children.forEach(c => {
    const x1 = n.x + n.w, y1 = n.y + n.h / 2, x2 = c.x, y2 = c.y + c.h / 2, mx = (x1 + x2) / 2;
    edges += `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${DEPTH_COLORS[c.depth % DEPTH_COLORS.length]}" stroke-opacity=".55" stroke-width="2"/>`;
  }));
  all.forEach(n => {
    const col = DEPTH_COLORS[n.depth % DEPTH_COLORS.length];
    if (n.depth === 0){
      nodes += `<g class="node" data-id="${n.id}"><rect class="box" x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="14" fill="${col}" stroke="${col}"/>`
        + n.lines.map((l, i) => `<text x="${n.x + 16}" y="${n.y + 30 + i * 22}" font-size="16" font-weight="700" fill="#fff">${esc(l)}</text>`).join('')
        + `<text x="${n.x + 16}" y="${n.y + n.h - 14}" font-size="11.5" fill="#fff" fill-opacity=".75">主线 · ${count - 1} 个概念</text></g>`;
    } else {
      nodes += `<g class="node" data-id="${n.id}"><rect class="box" x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="12" fill="#fff" stroke="${col}" stroke-opacity=".7" stroke-width="1.5"/>`
        + `<rect x="${n.x}" y="${n.y + 10}" width="4" height="${n.h - 20}" rx="2" fill="${col}"/>`
        + `<text x="${n.x + 16}" y="${n.y + 25}" font-size="14.5" font-weight="700" fill="#1e2226">${esc(n.tl[0] || '')}</text>`
        + n.sl.map((l, i) => `<text x="${n.x + 16}" y="${n.y + 46 + i * 17}" font-size="12" fill="#6c7077">${esc(l)}</text>`).join('')
        + `</g>`;
    }
  });
  mapSize = {w:W, h:H};
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}'>${edges}${nodes}</svg>`;
}
function applyZoom(){
  const svg = mapView.querySelector('svg'); if (!svg) return;
  svg.setAttribute('width', mapSize.w * mapZoom); svg.setAttribute('height', mapSize.h * mapZoom);
}
function fitZoom(){
  const z = Math.min((mapView.clientWidth - 20) / mapSize.w, (mapView.clientHeight - 20) / mapSize.h, 1);
  mapZoom = Math.max(.3, z); applyZoom();
}

function notesHtml(w){
  const root = w.threads[w.rootId], tree = buildTree(w);
  const flat = []; const walk = (n, path) => { if (n.depth) flat.push({n, path}); n.children.forEach(c => walk(c, n.depth ? [...path, n.title] : path)); }; walk(tree, []);
  const toc = n => n.children.length ? `<ul>${n.children.map(c => `<li><a href="#note-${c.id}">${esc(c.title)}</a>${toc(c)}</li>`).join('')}</ul>` : '';
  const conv = (t, skipFirst) => t.messages.filter(m => !m.hidden && !m.error && m.content).map(m =>
    m.role === 'user' ? `<div class="notes-q">问：${esc(m.content)}</div>` : `<div class="md">${renderMd(m.content)}</div>`).join('');
  const d = new Date(w.updatedAt || Date.now());
  let h = `<div class="notes-paper"><h1>${esc(w.title)}</h1>
    <div class="notes-meta">层层 · 学习笔记 · ${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · ${flat.length} 个概念</div>`;
  if (flat.length) h += `<div class="notes-toc"><b>概念地图</b>${toc(tree)}</div>`;
  h += `<div class="notes-sec"><h2>主线</h2>${conv(root)}</div>`;
  const sec = (n, path) => {
    const t = n.t, col = DEPTH_COLORS[n.depth % DEPTH_COLORS.length], p = [...path, n.title];
    return `<section class="nsec" id="note-${n.id}" style="--c:${col}">
      <div class="nsec-head"><span class="nbadge">第 ${n.depth} 层</span><h3>${esc(n.title)}</h3></div>
      <div class="notes-path">主线 › ${p.map(esc).join(' › ')}</div>
      ${t.context ? `<div class="notes-src">${srcHtml(t).replace('<span class="src-label">原文</span>', '原文：')}</div>` : ''}
      <div class="nbody">${conv(t)}</div>
      ${n.children.length ? `<div class="nsub">${n.children.map(c => sec(c, p)).join('')}</div>` : ''}
    </section>`;
  };
  if (tree.children.length) h += `<div class="notes-part">概念解析</div>` + tree.children.map(c => sec(c, [])).join('');
  const mine = allNotes(w);
  if (mine.length) h += `<div class="notes-part">我的笔记</div>` + mine.map(({n, path}) => `
      <div class="notes-mynote">
        <div class="notes-path">${notePath(path)} · ${fmtNoteTime(n.createdAt)}</div>
        <div class="notes-src">${esc(n.quote)}</div>
        <div class="mynote-text">${esc(n.text).replace(/\n/g, '<br>')}</div>
      </div>`).join('');
  return h + '</div>';
}
function notesMarkdown(w){
  const root = w.threads[w.rootId], tree = buildTree(w);
  const conv = t => t.messages.filter(m => !m.hidden && !m.error && m.content)
    .map(m => m.role === 'user' ? `**问：** ${m.content}` : m.content.replace(/^#{1,6}\s+(.+)$/gm, '**$1**')).join('\n\n');
  let md = `# ${w.title}\n\n> 层层 · 学习笔记 · ${new Date(w.updatedAt || Date.now()).toLocaleDateString('zh-CN')}\n\n## 主线\n\n${conv(root)}\n\n`;
  const walk = (n, path) => n.children.forEach(c => {
    const lv = '#'.repeat(Math.min(c.depth + 2, 6));
    md += `${lv} ${c.title}\n\n*主线 › ${[...path, c.title].join(' › ')}*\n\n`;
    if (c.t.context) md += `> 原文：${c.t.context.replace(/\s+/g, ' ')}\n\n`;
    md += conv(c.t) + '\n\n';
    walk(c, [...path, c.title]);
  });
  walk(tree, []);
  const mine = allNotes(w);
  if (mine.length){
    md += `## 我的笔记\n\n`;
    mine.forEach(({n, path}) => {
      md += `> ${n.quote.replace(/\s*\n\s*/g, ' ')}\n\n${n.text}\n\n*${path.length ? '主线 › ' + path.join(' › ') : '主线'} · ${fmtNoteTime(n.createdAt)}*\n\n`;
    });
  }
  return md.replace(/\n{3,}/g, '\n\n');
}

function openMap(){
  const w = ws(); if (!w) return;
  if (!w.threads[w.rootId].messages.length){ toast('先在主线里问一个问题吧'); return; }
  hidePop();
  $('#mapTitle').textContent = '🗺 ' + w.title;
  $('#mapTitle').title = '双击或右键重命名';
  mapView.innerHTML = mapSvg(w);
  notesView.innerHTML = notesHtml(w);
  $('#myNotesView').innerHTML = myNotesHtml(w);
  mapOverlay.classList.add('show');
  requestAnimationFrame(fitZoom);
}
function closeMap(){ mapOverlay.classList.remove('show'); }
function setMapTab(tab){
  mapOverlay.querySelectorAll('.map-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#mapBody').classList.toggle('notes', tab === 'notes');
  $('#mapBody').classList.toggle('mynotes', tab === 'mynotes');
}
function download(name, blob){
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('#mapBtn').onclick = openMap;
$('#mapClose').onclick = closeMap;
mapOverlay.querySelectorAll('.map-tabs button').forEach(b => b.onclick = () => setMapTab(b.dataset.tab));
$('#zIn').onclick = () => { mapZoom = Math.min(2.5, mapZoom * 1.2); applyZoom(); };
$('#zOut').onclick = () => { mapZoom = Math.max(.25, mapZoom / 1.2); applyZoom(); };
$('#zFit').onclick = fitZoom;
mapView.addEventListener('click', e => {
  if (mapView.dataset.moved === '1') return;
  const g = e.target.closest('.node'); if (!g) return;
  const w = ws(), t = w.threads[g.dataset.id]; closeMap();
  if (!t || !t.parentId) setFocus(0); else openChild(t.id);
});
/* drag to pan (mouse); touch uses native scrolling */
let pan = null;
mapView.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  pan = {x:e.clientX, y:e.clientY, sl:mapView.scrollLeft, st:mapView.scrollTop}; mapView.dataset.moved = '0';
});
addEventListener('pointermove', e => {
  if (!pan) return;
  const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
  if (Math.abs(dx) + Math.abs(dy) > 4){ mapView.dataset.moved = '1'; mapView.classList.add('drag'); }
  mapView.scrollLeft = pan.sl - dx; mapView.scrollTop = pan.st - dy;
});
addEventListener('pointerup', () => { if (pan){ pan = null; mapView.classList.remove('drag'); setTimeout(() => mapView.dataset.moved = '0', 0); } });
mapView.addEventListener('wheel', e => {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault(); mapZoom = Math.max(.25, Math.min(2.5, mapZoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1))); applyZoom();
}, {passive:false});

$('#exMd').onclick = () => {
  const w = ws(); download(`${safeName(w.title)}-学习笔记.md`, new Blob([notesMarkdown(w)], {type:'text/markdown;charset=utf-8'}));
  toast('已导出 Markdown，可导入 Obsidian / Notion / XMind');
};
$('#exPng').onclick = () => {
  const w = ws(), svgText = mapSvg(w), scale = 2;
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = mapSize.w * scale; c.height = mapSize.h * scale;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#f7f5f0'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob(b => { if (b){ download(`${safeName(w.title)}-学习地图.png`, b); toast('导图图片已导出'); } else toast('导出失败'); }, 'image/png');
  };
  img.onerror = () => toast('导出图片失败，可以截图保存');
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
};
function loadScript(srcs){
  return new Promise((res, rej) => {
    const next = i => {
      if (i >= srcs.length) return rej(new Error('load failed'));
      const sc = document.createElement('script'); sc.src = srcs[i];
      sc.onload = res; sc.onerror = () => { sc.remove(); next(i + 1); };
      document.head.appendChild(sc);
    };
    next(0);
  });
}
$('#exImg').onclick = async () => {
  const w = ws(), btn = $('#exImg');
  setMapTab('notes');
  btn.disabled = true; btn.textContent = '生成中…';
  try {
    if (!window.html2canvas) await loadScript(['lib/html2canvas.min.js', 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js']);
    const paper = notesView.querySelector('.notes-paper');
    const area = paper.offsetWidth * paper.offsetHeight;
    const scale = Math.min(2, Math.sqrt(15e6 / area));          // stay under mobile canvas limits
    if (scale < .55){ toast('笔记太长了，长图会看不清，建议导出 Markdown 或 PDF'); return; }
    const canvas = await html2canvas(paper, {scale, backgroundColor:'#ffffff', useCORS:true, logging:false});
    canvas.toBlob(b => { if (b){ download(`${safeName(w.title)}-学习笔记.png`, b); toast('笔记长图已导出'); } else toast('导出失败'); }, 'image/png');
  } catch(e){ toast('生成长图失败：' + (e.message || e)); }
  finally { btn.disabled = false; btn.textContent = '⬇ 笔记长图'; }
};
$('#exPdf').onclick = () => {
  if (/MicroMessenger|QQ\//i.test(navigator.userAgent)){ toast('微信 / QQ 里不支持打印，请用「笔记长图」，或在浏览器中打开'); return; }
  setMapTab('notes');
  document.body.classList.add('print-notes');
  setTimeout(() => window.print(), 60);
};
addEventListener('afterprint', () => document.body.classList.remove('print-notes'));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && mapOverlay.classList.contains('show')) closeMap(); });

