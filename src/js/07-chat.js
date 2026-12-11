/* 层层 · 发送消息、系统提示词、流式接口与演示模式 */
/* ---------------- sending ---------------- */
function send(tid, override){
  const w = ws(), t = w.threads[tid];
  if (!t || running.has(tid)) return;
  const card = cardCache.get(tid), ta = card.querySelector('textarea');
  const text = (override ?? ta.value).trim(); if (!text) return;
  ttsStop(true);                                          // 新问题打断正在朗读的回答
  ta.value = ''; autosize(ta);
  t.messages.push({id:uid(), role:'user', content:text, marks:[]});
  if (!t.parentId && w.title === '新的学习' && !w.titleLocked){ w.title = text.replace(/\s+/g, ' ').slice(0, 30); renderCrumbs(); fillPanel(panels[0], 0, [w.rootId]); }
  if (t.parentId){ const was = curLayers.actives.includes(tid); makeActive(w, t); if (!was) renderStage(); }
  w.updatedAt = Date.now();
  runAssistant(t);
}

async function runAssistant(t){
  const w = ws(), wsId = w.id;
  const msg = {id:uid(), role:'assistant', content:'', reasoning:'', marks:[], streaming:true};
  const history = t.messages.filter(m => !m.error && m.content).map(m => ({role:m.role, content:m.content}));
  t.messages.push(msg);
  const ctrl = new AbortController(); running.set(t.id, ctrl);
  renderMsgs(t); updateComposer(t);
  const card = cardCache.get(t.id);
  if (card){ const sc = scrollerOf(card); if (sc) requestAnimationFrame(() => { sc.scrollTop = sc.scrollHeight; }); }
  const system = t.parentId ? explainSystem(w, t) : rootSystem();
  try {
    for await (const d of streamChat(system, history, ctrl.signal, getConf())){
      if (d.content) msg.content += d.content;
      if (d.reasoning) msg.reasoning += d.reasoning;
      scheduleMsgUpdate(t, msg);
    }
  } catch(e){
    if (e.name === 'AbortError') msg.content += msg.content ? '\n\n*（已停止）*' : '*（已停止）*';
    else { msg.error = true; msg.content = (msg.content ? msg.content + '\n\n' : '') + '⚠️ ' + e.message; }
  }
  msg.streaming = false; running.delete(t.id);
  if (store.currentId === wsId){ rerenderMsg(t, msg); updateComposer(t); }
  if (settings.autoRead && !msg.error && msg.content && store.currentId === wsId) ttsAutoRead(msg.content);
  const ww = store.workspaces.find(x => x.id === wsId); if (ww) ww.updatedAt = Date.now();
  save(); renderWsList();
}

function rootSystem(){
  return `你是「层层」学习助理里的主讲老师，帮助用户系统地学习一个主题。
- 回答结构清晰，善用小标题和列表；
- 准确、完整。需要专业术语时可以正常使用——用户随时可以选中不懂的词，交给另一位助手单独讲解；
- 数学公式用 LaTeX：行内用 $...$，独立成行用 $$...$$；
- 默认用中文回答，除非用户用其他语言提问。
读者水平：${LEVELS[settings.level] || LEVELS.normal}。`;
}
function explainSystem(w, t){
  const chain = []; let x = t;
  while (x.parentId){ chain.unshift(x.term); x = w.threads[x.parentId]; }
  return `你是「层层」学习助理中的「概念解析员」。
用户正在学习：「${rootTopic(w)}」。
为了弄懂它，用户一路追问的概念链是：主线 → ${chain.join(' → ')}。
现在用户卡在了「${t.term}」这个词上，它出现在这段话里：
"""
${t.context || ''}
"""
请帮用户真正弄懂「${t.term}」：
1. 先用一两句大白话说清楚它是什么；
2. 给一个生活化的类比或小例子；
3. 说明它在上面那段话里是什么意思、为什么出现在那里；
4. 尽量不引入新的专业术语，实在要用，就在括号里用一句话顺带解释；
5. 精炼（一般 300 字以内），用 Markdown，数学公式用 $...$ 或 $$...$$。
之后用户可能继续追问，请始终围绕这个概念回答，不要跑题。
读者水平：${LEVELS[settings.level] || LEVELS.normal}。`;
}

/* ---------------- LLM ---------------- */
function getConf(pid = settings.active, provs = settings.providers){
  const P = PROVIDERS[pid] || PROVIDERS.deepseek, c = provs[pid] || {};
  return {pid, P, key:(c.key || '').trim(), base:((c.base || P.base || '').trim()).replace(/\/+$/, ''), model:(c.model || P.models[0] || '').trim(), temperature:settings.temperature};
}
async function* streamChat(system, messages, signal, conf){
  const {P, key, base, model, temperature} = conf;
  if (P.type === 'demo'){ yield* demoStream(system, messages, signal); return; }
  if (!key) throw new Error(`还没有填写 ${P.name} 的 API Key，请点左下角「设置」。`);
  if (!base) throw new Error('请在设置里填写接口地址（Base URL）。');
  if (!model) throw new Error('请在设置里填写模型名称。');
  let res;
  try {
    if (P.type === 'anthropic'){
      res = await fetch(base + '/v1/messages', {method:'POST', signal, headers:{'content-type':'application/json', 'x-api-key':key, 'anthropic-version':'2023-06-01', 'anthropic-dangerous-direct-browser-access':'true'},
        body:JSON.stringify({model, max_tokens:4096, system, messages, stream:true, temperature:Math.min(1, temperature)})});
    } else {
      res = await fetch(base + '/chat/completions', {method:'POST', signal, headers:{'content-type':'application/json', 'authorization':'Bearer ' + key},
        body:JSON.stringify({model, messages:[{role:'system', content:system}, ...messages], stream:true, temperature})});
    }
  } catch(e){
    if (e.name === 'AbortError') throw e;
    throw new Error('网络请求失败。请检查网络；如果网络正常，可能是该服务商不允许浏览器直接调用（跨域限制），可以换一家试试。');
  }
  if (!res.ok){
    let txt = ''; try { txt = await res.text(); } catch {}
    let m = txt; try { const j = JSON.parse(txt); m = j.error?.message || j.message || txt; } catch {}
    const hint = {401:'（API Key 不正确或已失效）', 402:'（账户余额不足）', 403:'（没有权限）', 404:'（接口地址或模型名不对）', 429:'（请求太频繁或额度用完）'}[res.status] || '';
    throw new Error(`接口返回 ${res.status}${hint}：${String(m).slice(0, 300)}`);
  }
  const reader = res.body.getReader(), dec = new TextDecoder(); let buf = '';
  while (true){
    const {done, value} = await reader.read(); if (done) break;
    buf += dec.decode(value, {stream:true});
    let i;
    while ((i = buf.indexOf('\n')) >= 0){
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim(); if (data === '[DONE]') return;
      let j; try { j = JSON.parse(data); } catch { continue; }
      if (P.type === 'anthropic'){
        if (j.type === 'content_block_delta'){ if (j.delta?.text) yield {content:j.delta.text}; if (j.delta?.thinking) yield {reasoning:j.delta.thinking}; }
        else if (j.type === 'error') throw new Error(j.error?.message || '接口错误');
      } else {
        if (j.error) throw new Error(j.error.message || '接口错误');
        const d = j.choices?.[0]?.delta || {};
        if (d.reasoning_content) yield {reasoning:d.reasoning_content};
        if (d.content) yield {content:d.content};
      }
    }
  }
}

const DEMO_ROOT = String.raw`*（演示模式：这是一段固定的示例回答，用来体验「选词解析」。在设置里填好 API Key 就能真正对话。）*

## 量子力学是什么？

**量子力学**是研究微观粒子（比如电子、光子）运动规律的物理理论。和我们熟悉的经典力学很不一样，在量子世界里：

1. **叠加态**：粒子在被测量之前，可以同时处于多种状态的组合。
2. **波粒二象性**：粒子既表现出粒子的性质，也表现出波的性质。
3. **不确定性原理**：无法同时精确知道粒子的位置和动量，即 $\Delta x \cdot \Delta p \ge \frac{\hbar}{2}$。

描述粒子状态的核心工具是**波函数** $\psi$，它随时间的变化遵循**薛定谔方程**：

$$ i\hbar \frac{\partial}{\partial t}\psi = \hat{H}\psi $$

其中 $\hat{H}$ 叫**哈密顿算符**，代表系统的总能量。所有可能的波函数一起构成一个叫**希尔伯特空间**的数学空间。

> 试试看：用鼠标选中上面任何一个看不懂的词，比如「哈密顿算符」，然后点「解析」。`;
async function* demoStream(system, messages, signal){
  const isExplain = system.includes('概念解析员');
  const last = messages[messages.length - 1]?.content || '';
  let text;
  if (isExplain){
    const term = (system.match(/卡在了「([\s\S]+?)」这个词/) || [])[1] || '这个词';
    text = messages.length > 1
      ? `*（演示模式）* 你追问的是：「${last}」。接入真实模型后，这里会围绕「${term}」继续回答你。`
      : `*（演示模式的占位解释）*\n\n**${term}**，用一句大白话说：接入真实的大模型后，这里会用通俗的语言告诉你「${term}」到底是什么。\n\n### 打个比方\n想象你在剥洋葱：每遇到一个不懂的词，就往里剥一层。现在你就在「${term}」这一层。\n\n### 在原文里\n它出现在左边那一层的回答中。点左侧的面板可以回去；也可以继续在这里**选中词语**往下一层解析，比如：**能量**、**算符**、**向量空间**。`;
  } else {
    text = messages.length > 1 ? `*（演示模式）* 收到：「${last}」。在设置里填好 API Key 后就能真正对话。` : DEMO_ROOT;
  }
  for (let i = 0; i < text.length; i += 3){
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    await new Promise(r => setTimeout(r, 12));
    yield {content:text.slice(i, i + 3)};
  }
}

