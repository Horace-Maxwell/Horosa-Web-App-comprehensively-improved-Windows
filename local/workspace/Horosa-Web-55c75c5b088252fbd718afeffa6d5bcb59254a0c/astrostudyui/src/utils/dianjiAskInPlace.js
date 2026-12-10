// 典籍笔记卡上「问 AI」就地答:只带这一处所在的那一段原文,用 AI 分析页当前选中的模型问一次(非流式),答案回到卡下面。
// 答里「」引的原文逐字核对:先比这一段,对不上再比这一卷各段(繁简写法不同的按传进来的 fold 折回简体再比);
// 核对只说「原文里有没有这几个字」,不替读者判断解释对不对。
// 要看命盘、要翻全库的问法(套到当前命盘 / 各书怎么说)仍走 AI 分析页 —— 这里没有那些上下文,不假装能答。
import { DIANJI_ASK_QUESTIONS } from './dianjiAsk';
import { requestShortCompletion } from './aiChat/shortCall';
import { resolveHeadlessProfile } from './aiChat/headlessProfile';
import { checkQuote } from './dianjiQuoteCheck';

// 就地能答的两种(与选中工具条「问 AI」同名同问法);其余两种要命盘 / 全库,只在 AI 分析页问
export const DIANJI_INPLACE_KEYS = Object.freeze(['explain', 'claim']);
const isInPlace = (item)=>DIANJI_INPLACE_KEYS.includes(item.key);
export const DIANJI_INPLACE_QUESTIONS = Object.freeze(DIANJI_ASK_QUESTIONS.filter(isInPlace));
export const DIANJI_ELSEWHERE_QUESTIONS = Object.freeze(DIANJI_ASK_QUESTIONS.filter((item)=>!isInPlace(item)));
export const DIANJI_INPLACE_FREE_MAX = 500;
export const DIANJI_INPLACE_TIMEOUT_MS = 90000;
export const DIANJI_INPLACE_OLLAMA_TIMEOUT_MS = 180000;   // 本机模型头一次加载慢(同服务出口对 Ollama 的缺省)

// 「」只留给照抄的原文 —— 答里凡是「」都要逐字核对;改写出来的命题、术语、强调用“”,不然正常的回答也被标成「原文里没找到」
export const DIANJI_INPLACE_SYSTEM = [
	'你在帮读者读一部中文古籍。只依据下面给出的这段原文作答,不引别的书,不编出处。',
	'「」只用来照抄原文:一字不改(中间可以用「…」省略);你自己的改写、命题、术语、强调一律用“”,不要用「」或『』。原文没说到的就直说原文没说。',
	'用简体中文,分段写,不超过 400 字;不用 Markdown 记号(不写 **、#、- 之类)。',
].join('\n');

// 这一次等多久:模型服务里自己设了超时的照它;本机模型(Ollama)缺省 180 秒;其余 90 秒
export function inPlaceTimeoutMs(profile){
	const own = Number(profile && profile.providerOptions ? profile.providerOptions.requestTimeoutMs : 0);
	if(own > 0){ return Math.min(Math.max(own, 1000), 600000); }   // 与服务出口同一钳制(1 秒 ~ 10 分钟)
	return profile && profile.providerType === 'ollama' ? DIANJI_INPLACE_OLLAMA_TIMEOUT_MS : DIANJI_INPLACE_TIMEOUT_MS;
}

// 问题文字:预设的按选中工具条同一问法(引的那几个字写进去);自己问的照写。
// 问法里原有的「」(如「如果 … 那么 …」)换成“”:就地答只认照抄原文的「」,别让问法先示范错的用法
export function inPlaceQuestion(key, exact, free){
	const q = DIANJI_INPLACE_QUESTIONS.find((x)=>x.key === key);
	const quote = `「${`${exact || ''}`.trim()}」`;
	if(q){ return q.text('\u0000').replace(/「([^「」]*)」/g, '“$1”').replace('\u0000', quote); }
	const t = `${free || ''}`.trim().slice(0, DIANJI_INPLACE_FREE_MAX);
	return t ? `关于${quote}:${t}` : '';
}

// 发给模型的那一条:出处 + 这一段原文 + 读者选的字 + 问题。label = 这一块怎么叫(「第 3 段」/「篇名」…;没给按 paraNo 写)
export function inPlaceUserText({ title, chapterTitle, paraNo, label, paragraph, exact, question }){
	const at = label || (paraNo ? `第 ${paraNo} 段` : '');
	const where = `《${title || ''}》${chapterTitle ? ` ${chapterTitle}` : ''}${at ? ` ${at}` : ''}`;
	return `原文(${where}):\n${`${paragraph || ''}`.trim()}\n\n读者选的是:「${`${exact || ''}`.trim()}」\n\n${question}`;
}

// 回答按段拆开给人看:模型偶尔还是会写 Markdown 记号(**粗体**、# 标题、- 列表、--- 分隔线),去掉记号、列表项换成「· 」,不让记号原样露在卡上。
// 换行先归一(\r\n);缩进的子列表项照样拆开去记号;分隔线(--- / * * * / ___)整行去掉
const RULE_LINE = /^([-*_])(?:\s*\1){2,}$/;
export function inPlaceAnswerParas(answer){
	return `${answer || ''}`.replace(/\r\n?/g, '\n').split(/\n{2,}|\n(?=\s*\S)/)
		.map((p)=>p.trim())
		.filter((p)=>p && !RULE_LINE.test(p))
		.map((p)=>p.replace(/^#{1,6}\s+/, '').replace(/^(?:[-*+]|\d{1,2}[.)])\s+/, (m)=>(/\d/.test(m) ? m : '· ')).replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/__([^_\n]+)__/g, '$1').trim())
		.filter(Boolean);
}

// 答里「」引的每一处:{ text, ok: true | false | null, para }。ok = null 是太短没核(两个字以下);
// para = 在这一卷第几块找到(块序;找不到 / 没给全卷是 -1);先比所在那一段,对不上再逐段找
export function inPlaceQuoteChecks(answer, { paragraph, para = -1, texts, fold } = {}){
	const out = [];
	const seen = {};
	const re = /「([^「」\n]{1,300})」/g;
	const s = `${answer || ''}`;
	let m;
	while((m = re.exec(s))){
		const text = m[1];
		if(seen[text]){ continue; }
		seen[text] = true;
		const here = checkQuote(text, paragraph || '', fold);
		if(here.ok === null){ out.push({ text, ok: null, para: -1 }); continue; }
		if(here.ok){ out.push({ text, ok: true, para }); continue; }
		let at = -1;
		(Array.isArray(texts) ? texts : []).some((t, i)=>{ if(i !== para && checkQuote(text, t || '', fold).ok){ at = i; return true; } return false; });
		out.push({ text, ok: at >= 0, para: at });
	}
	return out;
}

// 问一次。回 { ok, answer, model, error, checks };error:'no_model'(AI 分析里还没配模型)/ 'empty' / 其他(上游的原话)。
// d = 依赖(测试替换):resolve / request
export async function askInPlace({ title, chapterTitle, paraNo, label, paragraph, exact, question, para, texts, fold, signal }, d = {}){
	if(!question){ return { ok: false, answer: '', model: '', error: 'no_question', checks: [] }; }
	const resolve = d.resolve || resolveHeadlessProfile;
	const request = d.request || requestShortCompletion;
	let pm = null;
	try{ pm = await resolve(); }catch(e){ pm = null; }
	if(!pm || !pm.profile || !pm.model){ return { ok: false, answer: '', model: '', error: 'no_model', checks: [] }; }
	const timeoutMs = inPlaceTimeoutMs(pm.profile);
	const r = await request({ profile: pm.profile, model: pm.model, kind: 'dianji', system: DIANJI_INPLACE_SYSTEM, user: inPlaceUserText({ title, chapterTitle, paraNo, label, paragraph, exact, question }), timeoutMs, signal });
	const answer = r && r.ok ? `${r.content}`.trim() : '';
	if(!answer){
		// 网络层的中止只可能是等到了点(读者点「取消」/ 收起时这一次的结果界面上已经不收了):报成超时,不说「已取消」
		const err = (r && r.error) || 'empty';
		return { ok: false, answer: '', model: (r && r.model) || pm.model, error: /abort/i.test(`${err}`) ? 'timeout' : err, timeoutMs, checks: [] };
	}
	return { ok: true, answer, model: r.model || pm.model, error: null, checks: inPlaceQuoteChecks(answer, { paragraph, para, texts, fold }) };
}

// 失败时给人看的话(timeoutMs = 这一次等了多久)
export function inPlaceErrorText(code, timeoutMs){
	if(code === 'no_model'){ return '还没有可用的模型:先到「AI分析」的「设置」里配好模型服务;这里用的是 AI 分析左栏选中的那个模型'; }
	if(code === 'empty'){ return '模型没回内容,可以再问一次'; }
	if(code === 'aborted'){ return '已取消'; }
	if(code === 'timeout' || /abort/i.test(`${code || ''}`)){ return `等了 ${Math.round((Number(timeoutMs) || DIANJI_INPLACE_TIMEOUT_MS) / 1000)} 秒模型还没回:可以再问一次,或到「AI分析」左栏换一个快些的模型`; }
	if(code === 'gone'){ return '这一卷已经不在书里了(书库更新后卷目变了),没法带原文去问'; }
	if(code === 'chapter'){ return '没取到那一卷的正文(网络或本机服务没响应),稍后再问一次'; }
	if(code === 'lost'){ return '原处找不到这段原文了(书库更新后段落变了),没法只带这一段去问'; }
	return `没问成:${`${code || ''}`.slice(0, 160) || '网络或模型出错'}`;
}
