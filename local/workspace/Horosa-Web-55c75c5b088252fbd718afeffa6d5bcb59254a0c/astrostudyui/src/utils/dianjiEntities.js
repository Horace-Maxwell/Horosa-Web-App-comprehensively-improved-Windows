// 典籍阅读器:人名 / 书名 / 术语标注(实体标注)。
// 做法同古籍数字化的实体标注(TEI P5 的 persName / title / term):正文里认得出的人名、书名、术语加一道虚线,点开看是谁 / 什么、本库出现几处、一键全库检索。
// 认什么(都是现成的、有出处的名录,不靠模型猜):
//   · 人名:玄学史人物库(人名 + 别名;字、本名 / 改名一类不取 —— 「子云」「子政」这类字在古文里多是「先生说」之类的常用词,实测误标满页);
//   · 书名:书库书目的书名(去掉括注;至少三个字,两字书名与常用词撞得多);正文里写明《…》的,书库里没有也标成书名;
//   · 术语:玄学史的术数词条与天象词条;
//   · 读者自己的词表(自己加的人名 / 书名 / 术语,带一句说明)。读者说「这里不要标」的词一律不标。
// 简繁:名录多是简体、古籍是繁体 —— 每个名字连同它的繁简异体一起认(由调用方传进异体函数)。
// 每一节(篇名之间)只标第一次出现的:满页虚线反而看不清正文。
// 读者词表存本机一把键 horosa.dianji.terms.v1(user-data,登记在 storageKeyRegistry:随备份,全量恢复按 id 并集、同一条保本机)。
import { readUserDataJson, safeJsonStringifyToStorage } from './safeStorage';

export const DIANJI_TERMS_KEY = 'horosa.dianji.terms.v1';
export const DIANJI_TERMS_MAX = 2000;
export const DIANJI_TERMS_EVENT = 'horosa:dianji-terms-changed';
export const DIANJI_ENTITY_KINDS = Object.freeze(['person', 'book', 'term']);
export const DIANJI_ENTITY_KIND_LABELS = Object.freeze({ person: '人名', book: '书名', term: '术语' });
export const DIANJI_TERM_NOTE_MAX = 300;
const WORD_MAX = 24;

const str = (v, max)=>`${v === undefined || v === null ? '' : v}`.slice(0, max);

// ── 读者词表(kind = person / book / term;mute = 这里不要标)──
export function normalizeUserTerm(x){
	if(!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id){ return null; }
	const word = str(x.word, WORD_MAX).trim();
	if(Array.from(word).length < 2){ return null; }
	const kind = DIANJI_ENTITY_KINDS.indexOf(x.kind) >= 0 || x.kind === 'mute' ? x.kind : 'term';
	return { id: x.id.slice(0, 64), word, kind, note: str(x.note, DIANJI_TERM_NOTE_MAX), updatedAt: Number.isFinite(x.updatedAt) ? x.updatedAt : Date.now() };
}
// 同一个词只认一条(新的在前):两台机器各加了同一个词、全量恢复合并后也不会两条都生效
export function listUserTerms(){
	const raw = readUserDataJson(DIANJI_TERMS_KEY, []);
	const seen = new Set();
	return (Array.isArray(raw) ? raw : []).map(normalizeUserTerm).filter(Boolean).sort((a, b)=>b.updatedAt - a.updatedAt)
		.filter((t)=>{ if(seen.has(t.word)){ return false; } seen.add(t.word); return true; }).slice(0, DIANJI_TERMS_MAX);
}
function emit(){ try{ window.dispatchEvent(new CustomEvent(DIANJI_TERMS_EVENT)); }catch(e){ /* 无窗口 */ } }
export function subscribeUserTerms(fn){
	if(typeof window === 'undefined'){ return ()=>{}; }
	const onStorage = (e)=>{ if(!e || e.key === DIANJI_TERMS_KEY || e.key === null){ fn(); } };
	window.addEventListener(DIANJI_TERMS_EVENT, fn);
	window.addEventListener('storage', onStorage);
	return ()=>{ window.removeEventListener(DIANJI_TERMS_EVENT, fn); window.removeEventListener('storage', onStorage); };
}
// 同一个词只留一条(新的盖旧的,同 id 保留):改说明、改种类、改成「不要标」都是改这一条
export function saveUserTerm(entry){
	const list = listUserTerms();
	const word = str(entry && entry.word, WORD_MAX).trim();
	const prev = list.find((x)=>(entry && entry.id && x.id === entry.id) || x.word === word);
	const n = normalizeUserTerm({ ...(prev || {}), ...(entry || {}), word, id: (prev && prev.id) || (entry && entry.id) || `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, updatedAt: Date.now() });
	if(!n){ return { ok: false, entry: null, list }; }
	if(!prev && list.length >= DIANJI_TERMS_MAX){ return { ok: false, entry: null, list, full: true }; }
	const out = [n].concat(list.filter((x)=>x.id !== n.id));
	const ok = safeJsonStringifyToStorage(DIANJI_TERMS_KEY, out) !== false;
	if(ok){ emit(); }
	return { ok, entry: ok ? n : null, list: ok ? out : list };
}
export function removeUserTerm(id){
	const list = listUserTerms();
	const out = list.filter((x)=>x.id !== id);
	if(out.length === list.length){ return { ok: true, list }; }
	const ok = safeJsonStringifyToStorage(DIANJI_TERMS_KEY, out) !== false;
	if(ok){ emit(); }
	return { ok, list: ok ? out : list };
}

// ── 名录 → 认字表 ──
// 玄学史人物的别名:分号隔开;字(字某某)与本名 / 原名 / 改名一类前缀的都不取(多是常用词,误标多)
const blankish = (v)=>(v === undefined || v === null || /^(none|null|undefined)$/i.test(`${v}`.trim()) ? '' : `${v}`);
export function figureAliases(alt){
	return blankish(alt).split(/[；;、,，]/).map((s)=>s.trim()).filter(Boolean).map((s)=>{
		if(/^(字|本名|原名|改名|后改名|後改名|初名|小名|乳名)/.test(s)){ return ''; }
		return s;
	}).filter((s)=>Array.from(s).length >= 2 && Array.from(s).length <= 8);
}
// 书目书名的「本名」:去括注((重修)、(附…)、(《…》輯錄本))
export function bookCoreTitle(title){
	return `${title || ''}`.replace(/[（(][^）)]*[）)]/g, '').replace(/[《》]/g, '').trim();
}

// 人物名录里与古籍常用词撞车的名字(逐个在本库实查过):一行(「一行字」)、神龜 / 靈龜(卜筮常用词)、天師(泛称)、臥龍(堪舆形势)、
// 王金(「火王金死」)、干吉 / 干君(简繁转换后成「幹吉」)、周宣(多是「周宣王」)—— 不自动标;读者要标可自己加进词表
export const PERSON_COMMON_WORDS = Object.freeze(['一行', '神龟', '灵龟', '天师', '卧龙', '王金', '干吉', '干君', '周宣']);

// 读者说「不要标」的词(连同繁简异体)
export function mutedWords(user = [], variantsOf = (w)=>[w]){
	const muted = new Set();
	user.filter((u)=>u.kind === 'mute').forEach((u)=>variantsOf(u.word).concat(u.word).forEach((v)=>muted.add(v)));
	return muted;
}

// 收齐全部「认法」:[{ surface, kind, id, label, sub, note, bookId, user }];variantsOf(词) → 这个词的繁简异体(含它自己)
export function entitySurfaces({ figures = [], terms = [], books = [], user = [], variantsOf = (w)=>[w] } = {}){
	const muted = mutedWords(user, variantsOf);
	const out = [];
	const seen = new Set();
	const add = (word, ent)=>{
		const vs = Array.from(new Set([word].concat(variantsOf(word) || [])));
		vs.forEach((v)=>{
			if(!v || Array.from(v).length < 2 || muted.has(v) || seen.has(v)){ return; }
			seen.add(v);
			out.push({ ...ent, surface: v });
		});
	};
	// 读者自己加的排最前(同一个词以读者的为准)
	user.filter((u)=>u.kind !== 'mute').forEach((u)=>add(u.word, { kind: u.kind, id: `u:${u.id}`, label: u.word, sub: '我的词表', note: u.note, user: u.id }));
	figures.forEach((f)=>{
		if(!f || !f.name){ return; }
		const ent = { kind: 'person', id: `p:${f.slug || f.name}`, label: f.name, sub: [f.dynasty, '玄学史人物'].filter(Boolean).join(' · '), note: f.one_liner || '' };
		[f.name].concat(figureAliases(f.alt_names)).filter((w)=>PERSON_COMMON_WORDS.indexOf(w) < 0).forEach((w)=>add(w, ent));
	});
	books.forEach((b)=>{
		const core = bookCoreTitle(b && b.title);
		if(Array.from(core).length < 3){ return; }
		add(core, { kind: 'book', id: `b:${b.id}`, label: b.title, sub: [b.dynasty, b.author].filter(Boolean).join(' · ') || '书库藏书', note: '', bookId: b.id });
	});
	terms.forEach((t)=>{
		if(!t || !t.name){ return; }
		const ent = { kind: 'term', id: `t:${t.slug || t.name}`, label: t.name, sub: t.group || '术语', note: t.note || '' };
		add(t.name, ent);
		blankish(t.alt).split(/[；;、,，/]/).map((s)=>s.trim()).filter((s)=>Array.from(s).length >= 2).forEach((a)=>add(a, ent));
	});
	return out;
}

// 认字表 → 按首字分桶、桶内长的在前(最长匹配)
export function buildEntityMatcher(surfaces, muted){
	const byHead = new Map();
	(surfaces || []).forEach((s)=>{
		const h = s.surface[0];
		if(!byHead.has(h)){ byHead.set(h, []); }
		byHead.get(h).push(s);
	});
	byHead.forEach((list)=>list.sort((a, b)=>b.surface.length - a.surface.length));
	return { byHead, size: (surfaces || []).length, muted: muted || new Set() };
}

// 一段原文里认出的实体:从左到右、同一处取最长的,彼此不重叠。另认《…》里的书名(书库里没有的也标;读者说不要标的不标)。
// bounds = 正文与夹注的分界字位(见 blocks.inlineBounds):一处实体不许跨过分界
export function findEntities(text, matcher, books, bounds){
	const s = `${text || ''}`;
	const out = [];
	if(!s){ return out; }
	// 先认书名号:整段《…》算一处(含书名号,点开看书名)
	const taken = new Uint8Array(s.length);
	const re = /《([^《》\n]{1,30})》/g;
	let m;
	const crosses = (a, b)=>(bounds || []).some((x)=>x > a && x < b);
	const muted = matcher && matcher.muted ? matcher.muted : new Set();
	while((m = re.exec(s))){
		const inner = m[1].split(/[·・]/)[0].trim();
		if(muted.has(inner) || muted.has(m[1]) || crosses(m.index, m.index + m[0].length)){ continue; }
		const hit = (books || []).find((b)=>bookCoreTitle(b.title) === bookCoreTitle(inner) || b.title === inner);
		out.push({ start: m.index, end: m.index + m[0].length, ent: hit ? { kind: 'book', id: `b:${hit.id}`, label: hit.title, sub: [hit.dynasty, hit.author].filter(Boolean).join(' · ') || '书库藏书', note: '', bookId: hit.id, surface: inner } : { kind: 'book', id: `bx:${inner}`, label: inner, sub: '书库里没有这本', note: '', surface: inner } });
		for(let i = m.index; i < m.index + m[0].length; i += 1){ taken[i] = 1; }
	}
	if(matcher && matcher.size){
		for(let i = 0; i < s.length; i += 1){
			if(taken[i]){ continue; }
			const list = matcher.byHead.get(s[i]);
			if(!list){ continue; }
			const hit = list.find((x)=>{
				if(s.startsWith(x.surface, i) && !crosses(i, i + x.surface.length)){
					for(let k = i; k < i + x.surface.length; k += 1){ if(taken[k]){ return false; } }
					return true;
				}
				return false;
			});
			if(hit){
				out.push({ start: i, end: i + hit.surface.length, ent: hit });
				for(let k = i; k < i + hit.surface.length; k += 1){ taken[k] = 1; }
				i += hit.surface.length - 1;
			}
		}
	}
	return out.sort((a, b)=>a.start - b.start);
}

// 一卷:每段认出的实体,每一节(两个篇名之间)同一个实体只标第一次。texts = 各段原文;heads = 各段是不是篇名;bounds = 各段的正文 / 夹注分界
export function chapterEntities(texts, heads, matcher, books, bounds){
	const seen = new Set();
	return (texts || []).map((t, i)=>{
		if(heads && heads[i]){ seen.clear(); return []; }
		return findEntities(t, matcher, books, bounds ? bounds[i] : null).filter((x)=>{
			const k = x.ent.id;
			if(seen.has(k)){ return false; }
			seen.add(k);
			return true;
		});
	});
}
