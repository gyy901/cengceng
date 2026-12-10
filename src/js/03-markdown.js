/* 层层 · Markdown / LaTeX 渲染与高亮标记应用 */
/* ---------------- markdown ---------------- */
function renderMd(src){
  if (!src) return '';
  const codes = [], maths = [];
  let s = src.replace(/```[\s\S]*?(?:```|$)|`[^`\n]+`/g, m => { codes.push(m); return `%%C${codes.length-1}%%`; });
  const put = (tex, disp) => { maths.push([tex, disp]); return `%%M${maths.length-1}%%`; };
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => put(t, true))
       .replace(/\\\[([\s\S]+?)\\\]/g, (_, t) => put(t, true))
       .replace(/\\\(([\s\S]+?)\\\)/g, (_, t) => put(t, false))
       .replace(/(^|[^\\$])\$(?!\s)([^\n$]+?)(?<!\s)\$(?!\d)/g, (_, p, t) => p + put(t, false));
  s = s.replace(/%%C(\d+)%%/g, (_, i) => codes[+i]);
  let html;
  if (window.marked){ html = marked.parse(s, {gfm:true, breaks:true}); if (window.DOMPurify) html = DOMPurify.sanitize(html); }
  else html = fallbackMd(s);
  return html.replace(/%%M(\d+)%%/g, (_, i) => {
    const [t, d] = maths[+i];
    if (window.katex){ try { return katex.renderToString(t, {displayMode:d, throwOnError:false, output:'html'}); } catch {} }
    return esc(d ? `$$${t}$$` : `$${t}$`);
  });
}
function fallbackMd(s){
  return s.split(/\n{2,}/).map(b => {
    let h = esc(b).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
    const m = b.match(/^(#{1,4})\s/); if (m) return `<h${m[1].length+1}>${h.replace(/^#+\s/, '')}</h${m[1].length+1}>`;
    return `<p>${h}</p>`;
  }).join('');
}

/* ---------------- marks (highlighted terms) ---------------- */
function textNodes(root){
  const out = [], tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n; while ((n = tw.nextNode())) out.push(n);
  return out;
}
function applyMarks(root, marks){
  if (!marks || !marks.length) return;
  for (const m of marks){
    const nodes = textNodes(root), full = nodes.map(n => n.data).join('');
    let start = m.start;
    if (full.substr(start, m.len) !== m.term){ const idx = full.indexOf(m.term); if (idx < 0) continue; start = idx; }
    const end = start + m.len; let pos = 0; const segs = [];
    for (const n of nodes){
      const s = pos, e = pos + n.data.length; pos = e;
      if (e <= start || s >= end) continue;
      segs.push([n, Math.max(start, s) - s, Math.min(end, e) - s]);
    }
    segs.forEach(([n, a, b]) => {
      if (n.parentElement.closest('.katex')) return;
      let node = n;
      if (a > 0) node = node.splitText(a);
      if (b - a < node.data.length) node.splitText(b - a);
      const mk = document.createElement('mark');
      mk.className = 'term'; mk.dataset.child = m.childId; mk.title = '点击查看解析 · 右击找资料';
      node.parentNode.insertBefore(mk, node); mk.appendChild(node);
    });
  }
}

