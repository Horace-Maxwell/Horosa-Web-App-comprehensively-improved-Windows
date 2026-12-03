// 典籍批注:读者在书上划的线、写的批注、贴的标签,以及从 AI 分析存回来的解释。
//
// 存哪:本机存储一把键 `horosa.dianji.notes.v1`(user-data,登记在 storageKeyRegistry:随备份走、全量恢复按条目并集、同一条保本机)。
// AI 解释的全文不在这里(可能很长):存进 AI 资料库(IndexedDB,随 AI 工作区备份),这里只记资料 id、提问与开头一段,
// 本机存储不会被长文撑满。
//
// 定位(锚点):一条批注记「书 + 卷 + 段号 + 段内起止字位 + 原文 + 前后各十几个字」。字位按「这一段去掉夹注记号后的原文」数
// (与 reader/blocks.js 的 sourceText 同一口径)。以后改进分段规则、段号变了,按原文与前后文重新找回原处(resolveAnchor),
// 找不回的标「原处找不到了」、照样列出来,不悄悄丢。做法同 W3C Web Annotation 数据模型的 TextQuoteSelector + TextPositionSelector。
import { readUserDataJson, safeJsonStringifyToStorage } from './safeStorage';

export const DIANJI_NOTES_KEY = 'horosa.dianji.notes.v1';
export const DIANJI_NOTES_MAX = 3000;
export const DIANJI_NOTE_TEXT_MAX = 2000;
export const DIANJI_NOTE_EXACT_MAX = 400;
export const DIANJI_NOTE_CONTEXT = 16;
export const DIANJI_NOTE_TAGS_MAX = 8;
export const DIANJI_NOTE_TAG_MAX = 20;
export const DIANJI_NOTE_AI_EXCERPT_MAX = 300;
export const DIANJI_NOTE_COLORS = Object.freeze(['yellow', 'red', 'blue', 'green']);
export const DIANJI_NOTE_COLOR_LABELS = Object.freeze({ yellow: '黄', red: '红', blue: '蓝', green: '绿' });

const str = (v, max)=>`${v === undefined || v === null ? '' : v}`.slice(0, max);
const nat = (v)=>(Number.isInteger(v) && v >= 0 ? v : 0);

function normAnchor(a){
	if(!a || typeof a !== 'object'){ return null; }
	const start = nat(a.start);
	const end = Math.max(start, nat(a.end));
	const exact = str(a.exact, DIANJI_NOTE_EXACT_MAX);
	if(!exact && end === start){ return null; }
	return { para: nat(a.para), start, end, exact, prefix: str(a.prefix, DIANJI_NOTE_CONTEXT * 2), suffix: str(a.suffix, DIANJI_NOTE_CONTEXT * 2) };
}

export function normalizeTags(tags){
	const out = [];
	(Array.isArray(tags) ? tags : `${tags || ''}`.split(/[\s,,、;;#]+/)).forEach((t)=>{
		const x = str(`${t || ''}`.replace(/^#+/, '').trim(), DIANJI_NOTE_TAG_MAX);
		if(x && out.indexOf(x) < 0 && out.length < DIANJI_NOTE_TAGS_MAX){ out.push(x); }
	});
	return out;
}

function normAi(x){
	if(!x || typeof x !== 'object' || typeof x.materialId !== 'string' || !x.materialId){ return undefined; }
	return { materialId: x.materialId.slice(0, 80), question: str(x.question, 300), excerpt: str(x.excerpt, DIANJI_NOTE_AI_EXCERPT_MAX), at: Number.isFinite(x.at) ? x.at : 0 };
}

// 一条批注的规范形状;认不出的返回 null(读的时候丢掉,不让坏条目进界面)
export function normalizeNote(x){
	if(!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id || typeof x.book !== 'string' || !x.book){ return null; }
	const anchor = normAnchor(x.anchor);
	const color = DIANJI_NOTE_COLORS.indexOf(x.color) >= 0 ? x.color : null;
	const note = str(x.note, DIANJI_NOTE_TEXT_MAX);
	const ai = normAi(x.ai);
	if(!anchor && !note && !ai){ return null; }
	const now = Date.now();
	const out = {
		id: x.id.slice(0, 64), book: x.book.slice(0, 120), mine: x.mine === true, chapter: nat(x.chapter),
		title: str(x.title, 120), chapterTitle: str(x.chapterTitle, 80), page: str(x.page, 24),
		anchor, color, note, tags: normalizeTags(x.tags),
		paraNo: nat(x.paraNo),   // 记下时页边的段号(引用说「第几段」用这个号);0 = 不知道(旧数据),界面就不写段号
		createdAt: Number.isFinite(x.createdAt) ? x.createdAt : now, updatedAt: Number.isFinite(x.updatedAt) ? x.updatedAt : now,
	};
	if(ai){ out.ai = ai; }
	return out;
}

export function newNoteId(){
	const r = Math.random().toString(36).slice(2, 10);
	return `n${Date.now().toString(36)}${r}`;
}

// 全部批注(新改的在前)
export function listDianjiNotes(){
	const raw = readUserDataJson(DIANJI_NOTES_KEY, []);
	return (Array.isArray(raw) ? raw : []).map(normalizeNote).filter(Boolean).sort((a, b)=>b.updatedAt - a.updatedAt).slice(0, DIANJI_NOTES_MAX);
}

// 某本书(某一卷)的批注
export function notesOf(list, { book, mine, chapter } = {}){
	return (list || []).filter((n)=>n.book === book && n.mine === !!mine && (chapter === undefined || chapter === null || n.chapter === chapter));
}

// 批注变了(本窗口任何一处改的)→ 广播,阅读器 / 笔记本 / 资料栏各自重读;别的窗口改的走 storage 事件(见 subscribeDianjiNotes)
export const DIANJI_NOTES_EVENT = 'horosa:dianji-notes-changed';
function emit(){ try{ window.dispatchEvent(new CustomEvent(DIANJI_NOTES_EVENT)); }catch(e){ /* 无窗口 */ } }
export function subscribeDianjiNotes(fn){
	if(typeof window === 'undefined'){ return ()=>{}; }
	const onStorage = (e)=>{ if(!e || e.key === DIANJI_NOTES_KEY || e.key === null){ fn(); } };
	window.addEventListener(DIANJI_NOTES_EVENT, fn);
	window.addEventListener('storage', onStorage);
	return ()=>{ window.removeEventListener(DIANJI_NOTES_EVENT, fn); window.removeEventListener('storage', onStorage); };
}

function write(list){ const ok = safeJsonStringifyToStorage(DIANJI_NOTES_KEY, list); if(ok !== false){ emit(); } return ok; }

// 新建或改一条(同 id = 改);回 { ok, note, list, full }。满了不挤掉旧的(full:true,由界面提示先整理)
export function saveDianjiNote(entry){
	const list = listDianjiNotes();
	const prev = entry && entry.id ? list.find((n)=>n.id === entry.id) : null;
	// 新建时沿用带进来的创建时间(撤销删除 = 原样放回,不改成现在)
	const created = prev ? prev.createdAt : (entry && Number.isFinite(entry.createdAt) ? entry.createdAt : Date.now());
	const n = normalizeNote({ ...(prev || {}), ...(entry || {}), id: (entry && entry.id) || newNoteId(), createdAt: created, updatedAt: Date.now() });
	if(!n){ return { ok: false, note: null, list, full: false }; }
	if(!prev && list.length >= DIANJI_NOTES_MAX){ return { ok: false, note: null, list, full: true }; }
	const next = [n].concat(list.filter((x)=>x.id !== n.id));
	const ok = write(next) !== false;
	return { ok, note: ok ? n : null, list: ok ? next : list, full: false };
}

// 删一条;回 { ok, list }
export function removeDianjiNote(id){
	const list = listDianjiNotes();
	const next = list.filter((x)=>x.id !== id);
	if(next.length === list.length){ return { ok: true, list }; }
	const ok = write(next) !== false;
	return { ok, list: ok ? next : list };
}

// 笔记的计数(全站同一口径):划线(只划了色没写字的)、批注(写了字的,含存回的 AI 解释)、整段收藏;合称「笔记」
export function notesCountParts(notes, marks){
	const list = Array.isArray(notes) ? notes : [];
	const withText = list.filter((n)=>(n.note && `${n.note}`.trim()) || n.ai).length;
	return { highlights: list.length - withText, annotated: withText, marks: Array.isArray(marks) ? marks.length : 0, total: list.length + (Array.isArray(marks) ? marks.length : 0) };
}
export function notesCountText(notes, marks){
	const c = notesCountParts(notes, marks);
	return [`划线 ${c.highlights}`, `批注 ${c.annotated}`, `整段收藏 ${c.marks}`].join(' · ');
}

// 全部标签(按用到的次数多少排)
export function noteTagCounts(list){
	const c = {};
	(list || []).forEach((n)=>n.tags.forEach((t)=>{ c[t] = (c[t] || 0) + 1; }));
	return Object.keys(c).sort((a, b)=>c[b] - c[a] || (a < b ? -1 : 1)).map((t)=>({ tag: t, count: c[t] }));
}

// 从一段原文与起止字位造锚点(原文 = 这一段去掉夹注记号后的文字,见 blocks.sourceText)
export function makeAnchor(text, para, start, end){
	const s = `${text || ''}`;
	const a = Math.max(0, Math.min(s.length, start));
	// 原文最多记 DIANJI_NOTE_EXACT_MAX 字:选得更长时连同终点一起收短(否则记下的原文与字位对不上,一保存就判成「挪了位置」)
	const b = Math.max(a, Math.min(s.length, end, a + DIANJI_NOTE_EXACT_MAX));
	return { para, start: a, end: b, exact: s.slice(a, b), prefix: s.slice(Math.max(0, a - DIANJI_NOTE_CONTEXT), a), suffix: s.slice(b, b + DIANJI_NOTE_CONTEXT) };
}

// 前后文吻合几个字(从贴近原文的一侧数)
function ctxScore(text, at, len, prefix, suffix){
	let s = 0;
	for(let k = 1; k <= prefix.length && at - k >= 0 && text[at - k] === prefix[prefix.length - k]; k += 1){ s += 1; }
	for(let k = 0; k < suffix.length && at + len + k < text.length && text[at + len + k] === suffix[k]; k += 1){ s += 1; }
	return s;
}

// 在一卷里找回锚点:texts = 各段原文(与 blocks 一一对应)。
// 回 { para, start, end, status }:status = 'exact'(段号与字位都对)· 'moved'(按原文与前后文在别处找到)· 'lost'(找不到)
export function resolveAnchor(anchor, texts){
	const a = normAnchor(anchor);
	const list = Array.isArray(texts) ? texts : [];
	if(!a){ return { para: 0, start: 0, end: 0, status: 'lost' }; }
	const t0 = list[a.para];
	if(typeof t0 === 'string' && t0.slice(a.start, a.end) === a.exact){ return { para: a.para, start: a.start, end: a.end, status: 'exact' }; }
	if(!a.exact){ return { para: a.para, start: a.start, end: a.end, status: 'lost' }; }
	// 先在原段、再由近及远在别的段里找原文;同一段里多处出现按前后文吻合度挑
	const order = [a.para];
	for(let d = 1; d < list.length; d += 1){ if(a.para - d >= 0){ order.push(a.para - d); } if(a.para + d < list.length){ order.push(a.para + d); } }
	let best = null;
	for(let oi = 0; oi < order.length; oi += 1){
		const p = order[oi];
		const t = list[p];
		if(typeof t !== 'string'){ continue; }
		let at = t.indexOf(a.exact);
		while(at >= 0){
			const ctx = ctxScore(t, at, a.exact.length, a.prefix, a.suffix);
			const sc = ctx * 100 - Math.abs(p - a.para) - (p === a.para ? Math.abs(at - a.start) / 1000 : 0);
			if(!best || sc > best.sc){ best = { para: p, start: at, end: at + a.exact.length, sc, ctx }; }
			at = t.indexOf(a.exact, at + 1);
		}
		// 找到了且前后文完全吻合:不必再往远处找
		if(best && best.sc >= (a.prefix.length + a.suffix.length) * 100 - Math.abs(best.para - a.para)){ break; }
	}
	// 找回要有把握(W3C Web Annotation Data Model §4.2.4 Text Quote Selector:prefix / suffix 就是用来消歧的),宁可报「找不到」交给读者:
	//   · 还在原段、只是字位挪了(重新标点 / 校字):原文 ≥ 4 字即可;更短的前后文至少吻合一半
	//   · 跑到别的段:原文 ≥ 16 字(这么长的一句别处碰巧一模一样几乎不会),否则前后文要吻合 ≥ 四分之一且 ≥ 4 字
	//     —— 四个字的常见词(「甲乙丙丁」「天地玄黄」)在一卷里出现好几次,只凭原文会挂到不相干的那一段
	const len = Array.from(a.exact).length;
	const ctxAll = a.prefix.length + a.suffix.length;
	let sure = false;
	if(best && best.para === a.para){ sure = len >= 4 || best.ctx >= Math.ceil(ctxAll / 2); }
	else if(best){
		const need = ctxAll ? Math.min(ctxAll, Math.max(4, Math.ceil(ctxAll / 4))) : 0;
		sure = len >= 16 || (need > 0 ? best.ctx >= need : len >= 8);
	}
	return sure ? { para: best.para, start: best.start, end: best.end, status: 'moved' } : { para: a.para, start: a.start, end: a.end, status: 'lost' };
}

// 出处一行(与引用格式同一口径的简短写法):《书名》卷名 · 叶码
export function noteSourceLine(n){
	return [`《${n.title || n.book}》`, n.chapterTitle || '', n.page ? `叶${n.page.replace(/^\d+-/, '')}` : ''].filter(Boolean).join(' ');
}

// 导出 Markdown:按书、卷分组;原文作引用块,批注、标签、AI 解释开头随后
export function notesToMarkdown(list, { title = '典籍笔记', marks = [] } = {}){
	const lines = [`# ${title}`, ''];
	const groups = {};
	const order = [];
	const keyOf = (b, m, c)=>`${m ? 'm' : 'b'}:${b}:${c}`;
	(list || []).forEach((n)=>{ const k = keyOf(n.book, n.mine, n.chapter); if(!groups[k]){ groups[k] = { head: `${`《${n.title || n.book}》`} ${n.chapterTitle || ''}`.trim(), notes: [], marks: [] }; order.push(k); } groups[k].notes.push(n); });
	(marks || []).forEach((m)=>{ const k = keyOf(m.book, m.mine, m.chapter); if(!groups[k]){ groups[k] = { head: `《${m.title || m.book}》 ${m.chapterTitle || ''}`.trim(), notes: [], marks: [] }; order.push(k); } groups[k].marks.push(m); });
	order.forEach((k)=>{
		const g = groups[k];
		lines.push(`## ${g.head}`, '');
		g.notes.slice().sort((a, b)=>((a.anchor ? a.anchor.para : 0) - (b.anchor ? b.anchor.para : 0))).forEach((n)=>{
			if(n.anchor && n.anchor.exact){ lines.push(`> ${n.anchor.exact.replace(/\n/g, ' ')}`); }
			if(n.note){ lines.push('', n.note); }
			if(n.ai && n.ai.excerpt){ lines.push('', `AI 解释${n.ai.question ? `(问:${n.ai.question})` : ''}:${n.ai.excerpt}${n.ai.excerpt.length >= DIANJI_NOTE_AI_EXCERPT_MAX ? '…' : ''}`); }
			const meta = [n.tags.length ? n.tags.map((t)=>`#${t}`).join(' ') : '', n.page ? `叶${n.page.replace(/^\d+-/, '')}` : '', n.paraNo ? `第 ${n.paraNo} 段` : ''].filter(Boolean).join(' · ');
			if(meta){ lines.push('', `<sub>${meta}</sub>`); }
			lines.push('');
		});
		g.marks.forEach((m)=>{ lines.push(`> ${`${m.text || ''}`.replace(/\n/g, ' ')}`, '', '<sub>整段收藏</sub>', ''); });
	});
	return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}
