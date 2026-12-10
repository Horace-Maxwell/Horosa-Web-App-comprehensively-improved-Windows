// 典籍页的本机状态:看到哪(视图 / 门类 / 书 / 卷)、阅读设置(字号 / 正文层)、最近读过的书、摘句收藏。
// 三把存储键都登记在 storageKeyRegistry(备份 / 恢复 / 迁移随全站规矩)。古籍正文本身不存这里(只读库在后端)。
import { safeJsonParseFromStorage, safeJsonStringifyToStorage } from './safeStorage';
import { normalizeTypography } from './dianjiTypography';

export const DIANJI_STATE_KEY = 'horosa.dianji.state.v1';
export const DIANJI_RECENT_KEY = 'horosa.dianji.recent.v1';
export const DIANJI_MARKS_KEY = 'horosa.dianji.marks.v1';
export const DIANJI_RECENT_MAX = 12;
export const DIANJI_MARKS_MAX = 500;
export const DIANJI_VIEWS = ['shelf', 'reader', 'search', 'mine', 'marks', 'about'];
export const DIANJI_LAYERS = ['reading', 'base', 'both'];
export const DIANJI_SIDE_TABS = ['ent', 'marks', 'cite', 'find', 'about'];
// 阅读器版式修订号:2 = 工作台(目录 | 正文 | 右栏常驻,右栏五页)
export const DIANJI_READER_REV = 2;
// 字号四档(正文 px);行高随字号在样式里定
export const DIANJI_FONT_STEPS = [15, 17, 19, 22];
export const DIANJI_MARK_TEXT_MAX = 240;

const DEFAULTS = Object.freeze({ view: 'shelf', category: '', listMode: 'spines', bookId: '', chapter: 0, layer: 'reading', fontStep: 1, query: '', searchCategory: '', panelOpen: true,
	filterCompleteness: '', filterEra: '', filterProvider: '', showParaNo: true, showPages: true, sideTab: 'ent', zhupi: false, meipi: true, citeFormat: 'short', entities: true, sidePanel: true, paraActs: 'hover', paraHint: true });
export const DIANJI_CITE_FORMAT_KEYS = ['short', 'gbt', 'note'];
export const DIANJI_SHELF_SORTS = ['cat', 'title', 'author', 'comp', 'chars', 'vol'];

export function normalizeDianjiState(raw){
	const r = raw && typeof raw === 'object' ? raw : {};
	const pick = (v, list, d)=>(list.indexOf(v) >= 0 ? v : d);
	const int = (v, min, max, d)=>(Number.isInteger(v) && v >= min && v <= max ? v : d);
	return {
		view: pick(r.view, DIANJI_VIEWS, DEFAULTS.view),
		category: typeof r.category === 'string' ? r.category.slice(0, 20) : '',
		listMode: pick(r.listMode, ['spines', 'table'], DEFAULTS.listMode),
		bookId: typeof r.bookId === 'string' ? r.bookId.slice(0, 120) : '',
		// 正读着的是自己的藏书(资料 id):重开页面时回到这一本(此前只记内置书,读着自己的书重开会打开上一本内置书)
		mineBookId: typeof r.mineBookId === 'string' ? r.mineBookId.slice(0, 120) : '',
		chapter: int(r.chapter, 0, 99999, 0),
		layer: pick(r.layer, DIANJI_LAYERS, DEFAULTS.layer),
		fontStep: int(r.fontStep, 0, DIANJI_FONT_STEPS.length - 1, DEFAULTS.fontStep),
		query: typeof r.query === 'string' ? r.query.slice(0, 60) : '',
		searchCategory: typeof r.searchCategory === 'string' ? r.searchCategory.slice(0, 20) : '',
		panelOpen: r.panelOpen !== false,
		// 书架筛选(完整程度 / 时代 / 来源;空 = 不筛)。存的是键,库里没有这个键时页面按「没有符合的书」如实显示并给清空
		filterCompleteness: typeof r.filterCompleteness === 'string' ? r.filterCompleteness.slice(0, 40) : '',
		filterEra: typeof r.filterEra === 'string' ? r.filterEra.slice(0, 20) : '',
		filterProvider: typeof r.filterProvider === 'string' ? r.filterProvider.slice(0, 40) : '',
		// 书目表排序:书库次序(按门类分组)/ 书名 / 作者 / 完整程度 / 字数 / 卷数,顺倒两向
		shelfSort: pick(r.shelfSort, DIANJI_SHELF_SORTS, 'cat'),
		shelfSortDir: r.shelfSortDir === 'desc' ? 'desc' : 'asc',
		// 阅读器:页边段号 / 原书页码显示与否
		showParaNo: r.showParaNo !== false,
		showPages: r.showPages !== false,
		// 右栏停在哪一页、开着与否。换成工作台版式(readerRev 2)以前存下的「收起 / 停在本书」是那时的缺省、不是读者挑的:
		// 头一回按新版式打开时右栏开着、停在「实体」(读者挑过的「笔记 / 书内检索」照旧);之后读者再收起、换页都照记
		sideTab: Number(r.readerRev) >= DIANJI_READER_REV || (r.sideTab && r.sideTab !== 'about') ? pick(r.sideTab, DIANJI_SIDE_TABS, DEFAULTS.sideTab) : DEFAULTS.sideTab,
		zhupi: r.zhupi === true,   // 批注以朱笔旁批写在划线之后(否则只划线、点开看)
		meipi: r.meipi !== false,  // 竖排时批注写成天头眉批(朱字,虚线连到被批的字);关了照横排的样子
		citeFormat: pick(r.citeFormat, DIANJI_CITE_FORMAT_KEYS, DEFAULTS.citeFormat),
		entities: r.entities !== false,   // 正文里标出人名 / 书名 / 术语(虚线,点开看说明)
		sidePanel: Number(r.readerRev) >= DIANJI_READER_REV ? r.sidePanel === true : true,
		readerRev: Math.max(DIANJI_READER_REV, Number.isFinite(Number(r.readerRev)) ? Math.min(999, Math.floor(Number(r.readerRev))) : 0),   // 不降:更新的版本存下的修订号,旧版读写一遍也照留(免得升回去再迁一遍)
		paraActs: r.paraActs === 'always' ? 'always' : 'hover',   // 段旁「⋯」:悬停 / 聚焦时出现(缺省)或一直显示
		paraHint: r.paraHint !== false,   // 还没用过段旁「⋯」:读着的那一段常显它;用过一次就收
		// 排版(字体 / 字号 / 行距 / 字距 / 版心 / 底色 / 两端对齐 / 夹注加深):旧状态只有字号四档时按那一档的字号补
		...normalizeTypography(r, DIANJI_FONT_STEPS[int(r.fontStep, 0, DIANJI_FONT_STEPS.length - 1, DEFAULTS.fontStep)]),
	};
}
export function loadDianjiState(){ return normalizeDianjiState(safeJsonParseFromStorage(DIANJI_STATE_KEY)); }
export function saveDianjiState(patch){
	const next = normalizeDianjiState({ ...loadDianjiState(), ...(patch || {}) });
	safeJsonStringifyToStorage(DIANJI_STATE_KEY, next);
	return next;
}

// ── 最近读过(「继续读」):一本书一条,记读到第几卷、卷里第几段(影印本记第几页);新的在前 ──
// 重开同一卷落回那一段 / 那一页(主流电子书阅读器重开即回到上次读的地方);另记那一段的开头几十字,书库重建后段号变了按它找回
function normRecent(x){
	if(!x || typeof x !== 'object' || typeof x.book !== 'string' || !x.book){ return null; }
	const out = { book: x.book.slice(0, 120), mine: x.mine === true, title: `${x.title || ''}`.slice(0, 80), chapter: Number.isInteger(x.chapter) && x.chapter >= 0 ? x.chapter : 0,
		chapterTitle: `${x.chapterTitle || ''}`.slice(0, 80), ts: Number.isFinite(x.ts) ? x.ts : 0 };
	if(Number.isInteger(x.paragraph) && x.paragraph >= 0){ out.paragraph = x.paragraph; }
	if(Number.isInteger(x.scanPage) && x.scanPage >= 1){ out.scanPage = x.scanPage; }
	if(typeof x.frac === 'number' && x.frac > 0 && x.frac < 1){ out.frac = Math.round(x.frac * 100) / 100; }   // 那一段里读到哪儿(一段常有好几屏)
	if(typeof x.head === 'string' && x.head){ out.head = x.head.slice(0, 60); }   // 那一段的开头几十字:书库重建后段号变了按它找回
	return out;
}
// 这本书这一卷上次读到哪(没记 = null)
export function recentPositionOf(book, mine, chapter){
	const r = listDianjiRecent().find((x)=>x.book === book && x.mine === !!mine && x.chapter === chapter);
	return r ? { paragraph: Number.isInteger(r.paragraph) ? r.paragraph : null, scanPage: Number.isInteger(r.scanPage) ? r.scanPage : null, frac: typeof r.frac === 'number' ? r.frac : 0, head: r.head || '' } : null;
}
export function listDianjiRecent(){
	const raw = safeJsonParseFromStorage(DIANJI_RECENT_KEY);
	return (Array.isArray(raw) ? raw : []).map(normRecent).filter(Boolean).sort((a, b)=>b.ts - a.ts).slice(0, DIANJI_RECENT_MAX);
}
// 只给了卷(打开一卷时):同一卷原来记的段 / 页留着;换了卷就从头记
export function touchDianjiRecent(entry){
	const e = normRecent({ ...entry, ts: Date.now() });
	if(!e){ return listDianjiRecent(); }
	const prev = listDianjiRecent().find((x)=>x.book === e.book && x.mine === e.mine);
	if(prev && prev.chapter === e.chapter){
		if(e.paragraph === undefined && prev.paragraph !== undefined){ e.paragraph = prev.paragraph; if(e.frac === undefined && prev.frac !== undefined){ e.frac = prev.frac; } if(e.head === undefined && prev.head !== undefined){ e.head = prev.head; } }
		if(e.scanPage === undefined && prev.scanPage !== undefined){ e.scanPage = prev.scanPage; }
	}
	const next = [e].concat(listDianjiRecent().filter((x)=>!(x.book === e.book && x.mine === e.mine))).slice(0, DIANJI_RECENT_MAX);
	safeJsonStringifyToStorage(DIANJI_RECENT_KEY, next);
	return next;
}

// ── 摘句收藏:书 + 卷 + 段 定位一条;同一段再收 = 更新时间 ──
function normMark(x){
	if(!x || typeof x !== 'object' || typeof x.book !== 'string' || !x.book){ return null; }
	const n = (v)=>(Number.isInteger(v) && v >= 0 ? v : 0);
	return { book: x.book.slice(0, 120), mine: x.mine === true, chapter: n(x.chapter), paragraph: n(x.paragraph), title: `${x.title || ''}`.slice(0, 80), chapterTitle: `${x.chapterTitle || ''}`.slice(0, 80),
		text: `${x.text || ''}`.slice(0, DIANJI_MARK_TEXT_MAX), ts: Number.isFinite(x.ts) ? x.ts : 0 };
}
const sameMark = (a, b)=>a.book === b.book && a.mine === b.mine && a.chapter === b.chapter && a.paragraph === b.paragraph;
// 同书同卷同一句(原文相同)、收的时刻也相同 = 同一条摘句:书库重建后按原文挪过段号的那条,与恢复备份带回来的旧段号那条是同一句
// (挪段号不改收的时刻,备份里那份也是同一时刻)—— 恢复合并按含段号的身份认不出,读出时再按这一条去一次重(留最近收的那条);
// 之后任何一次写都按去过重的清单写回。同一卷里原文相同、分开收的两段(收的时刻不同)各是一条;没记时刻的旧条目分不清,不去重
const sameMarkText = (a, b)=>!!a.text && a.text === b.text && a.book === b.book && a.mine === b.mine && a.chapter === b.chapter && a.ts > 0 && a.ts === b.ts;
export function listDianjiMarks(){
	const raw = safeJsonParseFromStorage(DIANJI_MARKS_KEY);
	const list = (Array.isArray(raw) ? raw : []).map(normMark).filter(Boolean).sort((a, b)=>b.ts - a.ts);
	return list.filter((m, i)=>!list.slice(0, i).some((o)=>sameMark(o, m) || sameMarkText(o, m))).slice(0, DIANJI_MARKS_MAX);
}
export function isDianjiMarked(pos){ const p = normMark({ ...pos, ts: 0 }); return !!p && listDianjiMarks().some((m)=>sameMark(m, p)); }
// 明确的「收 / 移出」(不靠切换猜):on = true 收这一段(同一段已有就更新原文与时间)、false 移出;满了不挤掉旧的(full:true)。
// 回 { ok, marked, list, full }。撤销「移出」= setDianjiMark(原来那条, true):已经在就不动,满了如实报(此前用切换,撤反、满时谎报放回)
export function setDianjiMark(entry, on){
	const e = normMark({ ...entry, ts: Date.now() });
	const list = listDianjiMarks();
	if(!e){ return { ok: false, marked: false, list, full: false }; }
	const has = list.some((m)=>sameMark(m, e));
	if(!on){
		if(!has){ return { ok: true, marked: false, list, full: false }; }
		const next = list.filter((m)=>!sameMark(m, e));
		if(!safeJsonStringifyToStorage(DIANJI_MARKS_KEY, next)){ return { ok: false, marked: true, list, full: false }; }
		return { ok: true, marked: false, list: next, full: false };
	}
	if(!has && list.length >= DIANJI_MARKS_MAX){ return { ok: false, marked: false, list, full: true }; }
	const next = [e].concat(list.filter((m)=>!sameMark(m, e)));
	if(!safeJsonStringifyToStorage(DIANJI_MARKS_KEY, next)){ return { ok: false, marked: has, list, full: false }; }
	return { ok: true, marked: true, list: next, full: false };
}
// 书库重建后按原文找回到别段的整段收藏:把记的段号改成找回的那一段(之后同一段号上新收的不会与它撞身份)。
// moves = [{ from: 原条目, to: 新段号 }];新段号上已有别的收藏的不挪(两条各留原样)。回新清单(没变回原清单)
export function relocateDianjiMarks(moves){
	const list = listDianjiMarks();
	if(!Array.isArray(moves) || !moves.length){ return list; }
	let changed = false;
	const next = list.map((m)=>{
		const mv = moves.find((x)=>x && x.from && sameMark(x.from, m) && Number.isInteger(x.to) && x.to >= 0 && x.to !== m.paragraph);
		if(!mv){ return m; }
		const target = { ...m, paragraph: mv.to };
		if(list.some((o)=>o !== m && sameMark(o, target))){ return m; }
		changed = true;
		return target;
	});
	if(!changed){ return list; }
	return safeJsonStringifyToStorage(DIANJI_MARKS_KEY, next) ? next : list;
}
// (旧调用)切换:已收 → 取消;没收 → 加上
// 回 { ok, marked, list, full }:已收 → 取消;没收 → 加上;满了不挤掉旧的(full:true,由界面提示先清理)。
// 写不进本机存储(ok:false):list 仍是原样、marked 是原来的状态 —— 界面不能报「已收进」,刷新后也不会对不上
export function toggleDianjiMark(entry){
	const e = normMark({ ...entry, ts: Date.now() });
	const list = listDianjiMarks();
	if(!e){ return { ok: false, marked: false, list, full: false }; }
	if(list.some((m)=>sameMark(m, e))){
		const next = list.filter((m)=>!sameMark(m, e));
		if(!safeJsonStringifyToStorage(DIANJI_MARKS_KEY, next)){ return { ok: false, marked: true, list, full: false }; }
		return { ok: true, marked: false, list: next, full: false };
	}
	if(list.length >= DIANJI_MARKS_MAX){ return { ok: true, marked: false, list, full: true }; }
	const next = [e].concat(list);
	if(!safeJsonStringifyToStorage(DIANJI_MARKS_KEY, next)){ return { ok: false, marked: false, list, full: false }; }
	return { ok: true, marked: true, list: next, full: false };
}
