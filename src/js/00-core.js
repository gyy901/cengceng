/* 层层 · DOM 快捷方式、ID 生成、转义、服务商与解释风格常量 */
const $ = (s, el = document) => el.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const PROVIDERS = {
  deepseek:  {name:'DeepSeek', type:'openai', base:'https://api.deepseek.com', models:['deepseek-chat','deepseek-reasoner']},
  qwen:      {name:'通义千问（阿里云百炼）', type:'openai', base:'https://dashscope.aliyuncs.com/compatible-mode/v1', models:['qwen-plus','qwen-max','qwen-turbo']},
  moonshot:  {name:'Kimi（月之暗面）', type:'openai', base:'https://api.moonshot.cn/v1', models:['kimi-latest','moonshot-v1-8k']},
  zhipu:     {name:'智谱 GLM', type:'openai', base:'https://open.bigmodel.cn/api/paas/v4', models:['glm-4-plus','glm-4-flash']},
  openai:    {name:'OpenAI', type:'openai', base:'https://api.openai.com/v1', models:['gpt-4.1','gpt-4.1-mini','gpt-4o-mini']},
  anthropic: {name:'Anthropic Claude', type:'anthropic', base:'https://api.anthropic.com', models:['claude-sonnet-5-5','claude-haiku-5-5','claude-opus-5-5']},
  gemini:    {name:'Google Gemini', type:'openai', base:'https://generativelanguage.googleapis.com/v1beta/openai', models:['gemini-2.5-flash','gemini-2.5-pro']},
  custom:    {name:'自定义（OpenAI 兼容接口）', type:'openai', base:'', models:[]},
  demo:      {name:'演示模式（不用 Key，体验交互）', type:'demo', base:'', models:['demo']},
};
const LEVELS = {
  simple:'零基础——假设读者是中学生，完全用大白话和生活类比，不出现公式，除非用户主动要求',
  normal:'入门——通俗易懂，但保证准确',
  deep:'进阶——先通俗解释，再补充更严谨的定义、公式或边界条件',
};

