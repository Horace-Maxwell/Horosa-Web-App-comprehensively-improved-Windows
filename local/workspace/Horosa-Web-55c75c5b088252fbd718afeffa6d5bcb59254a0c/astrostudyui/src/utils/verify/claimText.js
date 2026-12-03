// 判据 / 命题写成人话:句子里的词块、结果页的白话、自动起的断语名,都从这里取(同一个判据在各处说法一致)。
//   techOptions = 技法下拉的 [{ value, label }](把技法键写成中文名);缺了就照写技法键
import { CASE_FIELDS, eventTypeLabel, sentenceNames, COND_NAME, RESULT_NAME, claimStatements } from './claimDraft';
import { myFieldLabel, EVENT_PREFIX } from './myCharts';

// 判据是哪一种:看盘面文字 / 生平事件 / 资料;「我的命盘」的人生事件写成字段(事件·类型 = yes),编辑框里仍归「生平事件」
export const predKind = (spec)=>(!spec ? 'none' : (spec.technique !== undefined ? 'technique' : (spec.event || (spec.field !== undefined && `${spec.field}`.indexOf(EVENT_PREFIX) === 0) ? 'event' : (spec.field !== undefined ? 'field' : 'other'))));
export const wordsOf = (spec)=>(Array.isArray(spec.contains) ? spec.contains : (spec.contains ? [spec.contains] : [])).filter(Boolean);

// 用户写的几个词 ↔ 判据里的正则:按字面找(转义正则符号);标签按整个标签比(标签之间用「、」拼着)
export const reEsc = (x)=>`${x}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function wordsToRegex(text, wholeTag){
	const ws = `${text || ''}`.split(/[\s,，、|]+/).map((w)=>w.trim()).filter(Boolean);
	if(!ws.length){ return ''; }
	const alt = ws.map(reEsc).join('|');
	return wholeTag ? `(^|、)(${alt})(、|$)` : alt;
}
export function wordsOfRegex(re){
	const r = `${re || ''}`.replace(/^\(\^\|、\)\(/, '').replace(/\)\(、\|\$\)$/, '');
	return r ? r.split('|').map((w)=>w.replace(/\\(.)/g, '$1')).join(' ') : '';
}

const techName = (key, techOptions)=>((techOptions || []).find((o)=>o.value === key) || {}).label || key;
const joinWords = (ws)=>`「${ws.join('」「')}」`;
const orWords = (text)=>`「${`${text}`.split(' ').filter(Boolean).join('」或「')}」`;

// 判据写成一个短语(词块上的字):{ text, empty, complex }
export function predPhrase(spec, techOptions){
	const k = predKind(spec);
	if(k === 'technique'){
		const w = wordsOf(spec);
		return { text: `${techName(spec.technique, techOptions)}${spec.section ? ` · 「${spec.section}」段` : ''}${w.length ? ` · 含${joinWords(w)}` : ''}`, empty: !w.length && !spec.regex && !spec.number };
	}
	if(k === 'event' && spec.field !== undefined){ const lb = `${spec.field}`.slice(EVENT_PREFIX.length); return { text: lb ? `人生事件里有「${lb}」` : '', empty: !lb }; }
	if(k === 'event'){ const ty = `${(spec.event && spec.event.type) || ''}`.trim(); return { text: ty ? `生平有「${eventTypeLabel(ty)}」` : '', empty: !ty }; }
	// 「我的命盘」的字段:命主实况(是非 / 数值)、标签、备注、人生事件记录
	if(k === 'field' && myFieldLabel(spec.field)){
		const lb = myFieldLabel(spec.field);
		if(spec.gte !== undefined){ return { text: `${lb} ≥ ${spec.gte}`, empty: false }; }
		if(spec.regex !== undefined){ const w = wordsOfRegex(spec.regex); return { text: spec.field === '标签' ? `标签是${orWords(w)}` : `${lb}里含${orWords(w)}`, empty: w.trim() === '' }; }
		const v = `${spec.eq === undefined ? '' : spec.eq}`;
		return { text: `${lb}是「${v === 'yes' ? '是' : (v === 'no' ? '否' : v)}」`, empty: v.trim() === '' };
	}
	if(k === 'field'){
		const f = CASE_FIELDS.find((x)=>x.value === spec.field) || { label: spec.field, op: '是' };
		if(spec.field === 'summary'){ const w = wordsOfRegex(spec.regex); return { text: w ? `简介里含${orWords(w)}` : '', empty: !w.trim() }; }
		const v = spec.eq !== undefined ? spec.eq : (spec.regex || '');
		const vl = f.options ? ((f.options.find((o)=>o.value === v) || {}).label || v) : v;
		return { text: `${f.label}${f.op || '是'}「${vl}」`, empty: `${v}`.trim() === '' };
	}
	if(k === 'none'){ return { text: '', empty: true }; }
	return { text: '复杂的判据(在命题文件里看)', empty: false, complex: true };
}

// 一条命题里「条件」「结果」各自的短语(结果页的白话用;判据名不是字符串 = 命题文件里直接写的判据,照内容写)
export function statementPhrases(claim, st, techOptions){
	const defs = (claim && claim.define) || {};
	const { cond, result } = sentenceNames(st);
	const one = (name, fallback)=>{
		if(name === null || name === undefined){ return ''; }
		const spec = typeof name === 'string' ? defs[name] : name;
		const ph = spec ? predPhrase(spec, techOptions) : { text: '', empty: true };
		return ph.empty || ph.complex ? (typeof name === 'string' ? `「${name}」` : fallback) : ph.text;
	};
	return { cond: one(cond, COND_NAME), result: one(result, RESULT_NAME) };
}
// 结果页每条命题的白话标签:{ [命题 id]: { cond, result } }
export function claimPhrases(claim, techOptions){
	const out = {};
	claimStatements(claim).forEach((st, i)=>{ out[st.id || `s${i + 1}`] = statementPhrases(claim, st, techOptions); });
	return out;
}

// 自动起的断语名:「条件 → 结果」(两边都写好才起;起不出来回空)
export function autoClaimTitle(claim, techOptions){
	const st = claimStatements(claim)[0];
	if(!st){ return ''; }
	const defs = (claim && claim.define) || {};
	const { cond, result } = sentenceNames(st);
	const ph = (name)=>(typeof name === 'string' && defs[name] ? predPhrase(defs[name], techOptions) : { empty: true });
	const a = ph(cond); const b = ph(result);
	if(st.kind === 'rate' && !cond){ return b.empty || b.complex ? '' : `${b.text} 占几成`.slice(0, 80); }
	if(a.empty || b.empty || a.complex || b.complex){ return ''; }
	return `${a.text} → ${b.text}`.slice(0, 80);
}

// 两版命题差在哪(写给人看):换了问法 / 条件 / 结果 / 样本 / 严格程度 / 对照比例 / 方向、排除了几例。
//   旧版留档与结论行的「改过什么」都用它;判不出就说「命题文件里改了别的」
const KIND_NAME = { association: '比较两组', implication: '是否全都', rate: '占几成' };
const ALPHA_NAME = { '0.05': '宽', '0.01': '标准', '0.001': '严' };
export function claimChangesText(prev, next, techOptions){
	if(!prev || !next){ return []; }
	const a = claimStatements(prev)[0] || {}; const b = claimStatements(next)[0] || {};
	const out = [];
	if(a.kind !== b.kind){ out.push(`问法 ${KIND_NAME[a.kind] || a.kind || '—'} → ${KIND_NAME[b.kind] || b.kind || '—'}`); }
	const pa = statementPhrases(prev, a, techOptions); const pb = statementPhrases(next, b, techOptions);
	if(pa.cond !== pb.cond){ out.push(`条件 ${pa.cond || '—'} → ${pb.cond || '—'}`); }
	if(pa.result !== pb.result){ out.push(`结果 ${pa.result || '—'} → ${pb.result || '—'}`); }
	if(JSON.stringify(prev.cases || null) !== JSON.stringify(next.cases || null)){ out.push('换了样本'); }
	if(`${a.alpha || '0.01'}` !== `${b.alpha || '0.01'}`){ out.push(`严格程度 ${ALPHA_NAME[`${a.alpha || '0.01'}`] || a.alpha} → ${ALPHA_NAME[`${b.alpha || '0.01'}`] || b.alpha}`); }
	if(`${a.p0 || ''}` !== `${b.p0 || ''}` && (a.p0 || b.p0)){ out.push(`对照比例 ${a.p0 || '—'} → ${b.p0 || '—'}`); }
	if(`${a.alternative || ''}` !== `${b.alternative || ''}`){ out.push('换了方向'); }
	const ex = (c)=>{ const d = c && c.define && c.define['排除的例']; return d && Array.isArray(d.in) ? d.in.length : 0; };
	if(ex(next) > ex(prev)){ out.push(`排除了 ${ex(next) - ex(prev)} 例`); }
	if(!out.length && JSON.stringify(prev) !== JSON.stringify(next)){ out.push('命题文件里改了别的'); }
	return out;
}
