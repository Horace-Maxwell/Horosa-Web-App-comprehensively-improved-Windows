// 典籍检索页的「关系图谱」(纯函数,不取数、不碰界面):
//   · 从命中段原文里数「同一段里一起出现」的人名 / 书名 / 术语 —— 用阅读器标注同一套认字表(findEntities),不靠模型猜;
//   · 连线上的字 = 原文里把检索词与它写进同一个小句的最短说法(逗号句号之间,至多 CLAUSE_MAX 个字;没有就不写);
//   · 「出自的书」= 检索结果里段数最多的几本(分面里现成的数),线越粗这本书里越多;
//   · 摆法:检索词居中,同段词排在上方一圈(最常一起出现的在正上,往两边依次排开;角度上相邻的一里一外),出自的书在下方排一横排;
//     节点名先试写在节点下面,压到别的节点或别的名字就改写到上面 / 右边 / 左边,还放不下就再截短;
//     太长的名字截断加「…」(全名在读屏名与卡里);线上的字先试连线中点,再沿线往两头、往线的两侧挪着试,压到东西就不写(卡里照样有)。
import { findEntities } from './dianjiEntities';
import { containsNeutral, equalsNeutral } from './scriptNeutralMatch';

export const GRAPH_ENTITY_MAX = 10;
export const GRAPH_SOURCE_MAX = 4;
export const GRAPH_CLAUSE_MAX = 10;
// 小句之间的分界:标点、括号、引号、空白、夹注记号(书名号不算 —— 「《某書》云羊刃」整句留着)
const CLAUSE_SPLIT = /[，。；：！？、,.;:!?\n「」『』“”‘’（）()【】〔〕\s　⦅⦆]+/;

const arr = (s)=>Array.from(`${s || ''}`);

// 与检索词是不是同一个词(或互相包含,如检索「天乙」认出「天乙貴人」):不当成另一个节点。简繁互认(书库正文是繁体,检索词可能是简体)
export function sameAsQuery(word, queries){
	const w = `${word || ''}`;
	return !!w && (queries || []).some((x)=>x && (equalsNeutral(w, x) || containsNeutral(w, x) || containsNeutral(x, w)));
}

// 一段里同时写到 a(检索词的任一写法)与 b 的最短小句;超过 max 个字或没有 → ''
export function sharedClause(text, queries, b, max = GRAPH_CLAUSE_MAX){
	let best = '';
	`${text || ''}`.split(CLAUSE_SPLIT).forEach((c)=>{
		// b 是从这一段原文里认出来的字面,原样比;检索词各写法简繁互认
		if(!c || c.indexOf(b) < 0 || !(queries || []).some((x)=>x && containsNeutral(c, x))){ return; }
		if(arr(c).length <= max && (!best || arr(c).length < arr(best).length)){ best = c; }
	});
	return best;
}

// 命中段原文 → 同段词节点(按同段段数多少排,至多 max 个)。
// paraTexts = [{ bookId, chapter, chapterTitle, paragraph, no, kind, head, text }];
// queries = 不当节点的词(检索词与它的各种写法,连同「同段还要有」的词);clauseQueries = 线上那句话要写到的中心词(只是检索词的各写法 ——
// 「同段还要有」的词不算中心,否则「羊刃重重,飛刃逢七殺」会把「飛刃逢七殺」当成羊刃与七殺的关系)
export function cooccurringEntities(paraTexts, { matcher, books, queries, clauseQueries, max = GRAPH_ENTITY_MAX } = {}){
	const centerWords = clauseQueries || queries;
	const by = new Map();
	(paraTexts || []).forEach((p)=>{
		const text = `${(p && p.text) || ''}`;
		if(!text){ return; }
		const seen = new Set();
		findEntities(text, matcher, books).forEach(({ ent })=>{
			const word = ent.surface || ent.label;
			if(!word || seen.has(ent.id) || sameAsQuery(word, queries) || sameAsQuery(ent.label, queries)){ return; }
			seen.add(ent.id);
			let n = by.get(ent.id);
			if(!n){ n = { id: ent.id, ent, kind: ent.kind, words: new Map(), paras: 0, books: new Set(), at: null, clause: '', clauseAt: null }; by.set(ent.id, n); }
			n.paras += 1;
			n.books.add(p.bookId);
			n.words.set(word, (n.words.get(word) || 0) + 1);
			const at = { bookId: p.bookId, chapter: p.chapter, chapterTitle: p.chapterTitle || '', paragraph: p.paragraph, no: Number.isInteger(p.no) ? p.no : null, kind: p.kind || '', head: p.head || '' };
			if(!n.at){ n.at = at; }
			const c = sharedClause(text, centerWords, word);
			if(c && (!n.clause || arr(c).length < arr(n.clause).length)){ n.clause = c; n.clauseAt = at; }
		});
	});
	const all = Array.from(by.values()).map((n)=>{
		const word = Array.from(n.words.entries()).sort((a, b)=>b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'))[0][0];
		return { id: n.id, ent: { ...n.ent, surface: word }, kind: n.kind, word, paras: n.paras, bookCount: n.books.size, at: n.at, clause: n.clause, clauseAt: n.clauseAt };
	}).sort((a, b)=>b.paras - a.paras || b.bookCount - a.bookCount || a.word.localeCompare(b.word, 'zh-Hans-CN'));
	// 只同段过一次的多是碰巧:够四个「两段以上」的就不要它们
	const solid = all.filter((n)=>n.paras >= 2);
	return (solid.length >= 4 ? solid : all).slice(0, max);
}

// 出自的书:分面里段数最多的几本
export function sourceBooks(bookFacet, max = GRAPH_SOURCE_MAX){
	return (bookFacet || []).slice(0, max).map((b)=>({ id: `src:${b.id}`, kind: 'source', bookId: b.id, word: b.title, paras: b.count }));
}

const overlap = (a, b)=>a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inCanvas = (b, w, h)=>b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h;
// 线上字沿线试放的位置(0 = 中心,1 = 节点),由中点往两头
export const LABEL_TS = [0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68];
// 线上字的大致宽度:汉字按一个字号、其余按半个
export const labelWidth = (s, fs)=>arr(s).reduce((w, c)=>w + (c.charCodeAt(0) < 256 ? fs * 0.6 : fs), 0) + 8;

// 节点上写几个字:同段词至多 5 个、出自的书至多 6 个、中心的检索词至多 4 个;再长截断、末字换「…」
export const NODE_WORD_MAX = 5;
export const SOURCE_WORD_MAX = 6;
export const CENTER_WORD_MAX = 4;
// 书名先去掉末尾括号里的附注(「管氏地理指蒙(附青烏先生葬經)」→「管氏地理指蒙」),再按 max 截
export function shortWord(word, max, { dropNote = false } = {}){
	let t = `${word || ''}`.trim();
	if(dropNote){ const cut = t.replace(/\s*[（(][^（）()]*[）)]\s*$/, ''); if(cut){ t = cut; } }
	const a = arr(t);
	return a.length > max ? `${a.slice(0, Math.max(1, max - 1)).join('')}…` : t;
}

// 节点名(两行:名字 + 段数)摆在哪:pos = below / above / right / left;回 { box, anchor, lx, ly, lsy }
function labelAt(n, pos, label, fs){
	const nameFs = fs + 1;
	const subFs = fs - 1;
	const lw = Math.max(labelWidth(label, nameFs), labelWidth(`${n.paras} 段`, subFs));
	const lh = nameFs + subFs + 6;
	let x = n.x - lw / 2;
	let y = n.y + n.r + 2;
	let anchor = 'middle';
	if(pos === 'above'){ y = n.y - n.r - 2 - lh; }
	else if(pos === 'below2'){ y = n.y + n.r + 4 + lh; }   // 往下错开一整块(相邻两本书名一高一低)
	else if(pos === 'right'){ x = n.x + n.r + 3; y = n.y - lh / 2; anchor = 'start'; }
	else if(pos === 'left'){ x = n.x - n.r - 3 - lw; y = n.y - lh / 2; anchor = 'end'; }
	const lx = anchor === 'middle' ? n.x : (anchor === 'start' ? x + 4 : x + lw - 4);
	return { box: { x, y, w: lw, h: lh }, anchor, lx, ly: y + nameFs, lsy: y + nameFs + subFs + 3 };
}
const shapeBox = (n)=>({ x: n.x - n.r, y: n.y - n.r, w: n.r * 2, h: n.r * 2 });

// 摆位:w × h 的画布;返回 { center, nodes, edges }
//   center 带要写的字 text(截过的)与字号;节点带 x / y / r 与名字的位置(label 截过的名字、lx / ly / lsy、anchor、lbox);
//   线带端点、粗细与线上字的位置(放不下的字 label 为 '')
// 画布高:随栏宽,至少 340(底下一排书名一高一低错开要两块字的高度),至多 460
export const graphHeight = (w)=>Math.round(Math.min(460, Math.max(340, w * 0.95)));
// 栏窄时同段词少画几个(一圈排不下那么多名字):至少 6 个,至多 GRAPH_ENTITY_MAX 个
export const entityCap = (w)=>Math.max(6, Math.min(GRAPH_ENTITY_MAX, Math.floor((w - 40) / 34)));

export function radialLayout(entities, sources, { w = 400, h = 380, fs = 11, centerWord = '', centerSub = '' } = {}){
	const cx = w / 2;
	const ents = (entities || []).slice(0, entityCap(w));
	const srcs = sources || [];
	const cy = srcs.length ? h * 0.44 : h / 2;
	const R = Math.max(60, Math.min(w * 0.38, (srcs.length ? h * 0.36 : h * 0.4)));
	const text = shortWord(centerWord, CENTER_WORD_MAX);
	const cLen = arr(text).length;
	// 菱形里横排写得下:一字到三字用大一号的字,四字(含「…」)用小一号
	const center = { x: cx, y: cy, r: Math.max(22, Math.min(34, 8 + cLen * 8)), text, fs: cLen > 3 ? fs + 1 : fs + 4 };
	// 上方一圈的角度(屏幕坐标,0° 朝右、顺时针):有书时 160°→380°,没有书时整圈
	const span = srcs.length ? [160, 380] : [-90, 270];
	const slots = ents.map((_, i)=>span[0] + ((span[1] - span[0]) * (i + 0.5)) / Math.max(1, ents.length));
	// 最常一起出现的放正上(270°),其余按离正上远近依次摆;k = 这个角度在圈上的先后(相邻的一里一外按它错开,正上那个在外圈:线最长,线上的字好放)
	const order = slots.map((deg, k)=>({ deg, k })).sort((a, b)=>Math.abs(a.deg - 270) - Math.abs(b.deg - 270));
	const k0 = order.length ? order[0].k : 0;
	const maxP = Math.max(1, ...ents.map((n)=>n.paras));
	const nodes = [];
	ents.forEach((n, i)=>{
		const { deg, k } = order[i];
		const rad = (deg * Math.PI) / 180;
		const rr = R * (Math.abs(k - k0) % 2 ? 0.84 : 1);
		nodes.push({ ...n, x: cx + rr * Math.cos(rad), y: cy + rr * Math.sin(rad), r: 6 + 8 * Math.sqrt(n.paras / maxP), max: NODE_WORD_MAX, dropNote: false, tries: ['below', 'above', 'right', 'left', 'below2'] });
	});
	// 出自的书:中心下方一横排(书名多是四字以上,排在弧上中间两本挤到一处);挨得近时名字一高一低错开
	const maxS = Math.max(1, ...srcs.map((s)=>s.paras));
	const rowW = Math.min(w - 40, R * 1.9);
	srcs.forEach((s, i)=>{
		nodes.push({ ...s, x: cx - rowW / 2 + (rowW * (i + 0.5)) / srcs.length, y: cy + R * 0.86, r: 7 + 7 * Math.sqrt(s.paras / maxS), max: SOURCE_WORD_MAX, dropNote: true, tries: ['below', 'below2', 'right', 'left', 'above'] });
	});
	// 先占位:中心(菱形 + 底下那行数)与各节点本身
	const subW = labelWidth(centerSub, fs);
	const boxes = [{ x: cx - Math.max(center.r, subW / 2), y: cy - center.r, w: Math.max(center.r * 2, subW), h: center.r * 2 + fs * 2.6 }];
	nodes.forEach((n)=>boxes.push({ ...shapeBox(n), of: n.id }));
	// 节点名:按先后(热度高的先)逐个找地方,不压别的节点、别的名字、中心,不出画布;都不行就截短再试,再不行照写在下面
	nodes.forEach((n)=>{
		const full = shortWord(n.word, n.max, { dropNote: n.dropNote });
		const shorter = shortWord(n.word, Math.max(2, n.max - 2), { dropNote: n.dropNote });
		const free = (b)=>inCanvas(b, w, h) && !boxes.some((o)=>o.of !== n.id && overlap(o, b));
		let got = null;
		[full, shorter].some((label)=>n.tries.some((pos)=>{ const at = labelAt(n, pos, label, fs); if(free(at.box)){ got = { ...at, label }; return true; } return false; }));
		if(!got){ got = { ...labelAt(n, 'below', shorter, fs), label: shorter }; }
		boxes.push(got.box);
		Object.assign(n, { label: got.label, lx: got.lx, ly: got.ly, lsy: got.lsy, anchor: got.anchor, lbox: got.box });
		delete n.max; delete n.dropNote; delete n.tries;
	});
	const edges = nodes.map((n)=>{
		const width = n.kind === 'source' ? 1 + 4 * (n.paras / maxS) : 1 + 1.5 * (n.paras / maxP);
		const e = { id: n.id, x1: center.x, y1: center.y, x2: n.x, y2: n.y, width, label: '', lx: 0, ly: 0, lw: 0 };
		if(n.clause){
			const lw = labelWidth(n.clause, fs);
			const lh = fs + 6;
			// 沿线从中点往两头试,每一处再试往线的两侧挪半个字高;都压到东西就不写
			const len = Math.max(1, Math.hypot(n.x - center.x, n.y - center.y));
			const px = -(n.y - center.y) / len;
			const py = (n.x - center.x) / len;
			const spot = LABEL_TS.reduce((acc, t)=>acc.concat([0, -1, 1].map((o)=>({ t, o }))), [])
				.map(({ t, o })=>({ x: center.x + (n.x - center.x) * t + px * o * lh * 0.7 - lw / 2, y: center.y + (n.y - center.y) * t + py * o * lh * 0.7 - lh / 2, w: lw, h: lh }))
				.find((b)=>inCanvas(b, w, h) && !boxes.some((o)=>overlap(o, b)));
			if(spot){ boxes.push(spot); Object.assign(e, { label: n.clause, lx: spot.x + lw / 2, ly: spot.y + lh / 2, lw }); }
		}
		return e;
	});
	return { center, nodes, edges, w, h };
}
