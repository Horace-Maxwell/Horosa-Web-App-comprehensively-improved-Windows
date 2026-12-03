// 书上选了几个字点「问 AI」:先把这一处存成引文挂进 AI 分析的参考,再把问题预填进 AI 分析的输入框(不替用户发出)。
// AI 分析页还没打开过时先记下,打开后取用;已打开时发事件当场填。
let pending = null;
export const DIANJI_ASK_EVENT = 'horosa:dianji-ask';
export const DIANJI_ASK_QUESTIONS = Object.freeze([
	{ key: 'explain', label: '这句怎么理解', text: (q)=>`请解释这段原文的意思与术语:${q}` },
	{ key: 'chart', label: '套到当前命盘', text: (q)=>`这段原文的说法套到当前挂载的命盘上,成立吗?请逐条对照盘面说明:${q}` },
	{ key: 'compare', label: '各书怎么说', text: (q)=>`古籍里还有哪些地方讲到这一点?请列一张证据表(出处 | 原文 | 立场:支持 / 附条件 / 反对),原文照抄并标编号:${q}` },
	{ key: 'claim', label: '转成可验证的命题', text: (q)=>`把这段原文的断语改写成可以在一批命例上检验的命题:写清「如果 … 那么 …」的判据各看哪个技法的哪一段、结果看什么资料;并说明哪些部分没法机械判定:${q}` },
]);
export function takePendingDianjiAsk(){ const p = pending; pending = null; return p; }
export function requestDianjiAsk(prompt, navigate){
	pending = { prompt: `${prompt || ''}` };
	try{ window.dispatchEvent(new CustomEvent(DIANJI_ASK_EVENT, { detail: pending })); }catch(e){ /* 没有窗口:只记 pending */ }
	if(typeof navigate === 'function'){ navigate('aianalysis'); }
}
