import { neutralFoldKey } from '../../../utils/scriptNeutralMatch';
import { NOTE_OPEN, NOTE_CLOSE, inlineSourceText, sourceText } from './blocks';

// 对照底本的「金线」:左边选中的那句在底本(按原书行款转录的页,或来源原段落)里落在哪几个字。
// 底本与整理文是同一批字,差在标点、空格、行款(一行 = 原书一列)、双行小注的括号与斜线、页眉(「欽定四庫全書」一类)——
// 比对时只看字(字母 / 数字类字符;标点、空白、括号、斜线不算),简繁两种写法互认;对不上就不画,不猜。
// 同一页(同一段)里这句不止一处时,按选区在这一页(这一段)里的位置挑最近的那一处;
// 句子跨页 / 跨段时各页(段)各描一截(每一截都逐字对上才算);按行款的书只对上这一页那一截的,退一步认「页边那一截至少四个字」。

const CONTENT = /[\p{L}\p{N}]/u;
const EDGE_MIN = 4;   // 句子跨页、只对得上这一页那一截时,这一截至少要这么多字才算(更少的对上了也可能是巧合)

const fold = (c)=>{ const k = neutralFoldKey(c); return k && Array.from(k).length === 1 ? k : c; };

// 字序列:[{ ch(折回后的字), line(第几行), at(这一行里的 UTF-16 下标), len }]
export function contentUnits(lines){
	const out = [];
	(lines || []).forEach((ln, li)=>{
		const s = `${ln || ''}`;
		let i = 0;
		for(const c of s){
			if(CONTENT.test(c)){ out.push({ ch: fold(c), line: li, at: i, len: c.length }); }
			i += c.length;
		}
	});
	return out;
}

export function contentKeys(text){
	const out = [];
	for(const c of `${text || ''}`){ if(CONTENT.test(c)){ out.push(fold(c)); } }
	return out;
}

function findSeq(units, q, from = 0){
	outer: for(let i = from; i + q.length <= units.length; i += 1){
		for(let k = 0; k < q.length; k += 1){ if(units[i + k].ch !== q[k]){ continue outer; } }
		return i;
	}
	return -1;
}
function allSeq(units, q){
	const out = [];
	for(let i = findSeq(units, q, 0); i >= 0; i = findSeq(units, q, i + 1)){ out.push(i); }
	return out;
}
// 几处里离 near 最近的一处(near 没给 = 第一处)
const nearest = (list, near)=>(Number.isFinite(near) ? list.reduce((b, x)=>(Math.abs(x - near) < Math.abs(b - near) ? x : b), list[0]) : list[0]);
const same = (units, ui, q, qi, k)=>{
	if(ui < 0 || ui + k > units.length || qi + k > q.length){ return false; }
	for(let j = 0; j < k; j += 1){ if(units[ui + j].ch !== q[qi + j]){ return false; } }
	return true;
};

// 在一页里找 text:整句在页内 → 离 near(选区在这一页里大约第几个字)最近的那一处;否则看句子是不是从这一页末尾开始(接到下一页)、
// 或在这一页开头收尾(从上一页接过来),页边那一截至少对上 EDGE_MIN 个字;句子本身不过 EDGE_MIN 个字的只认整句。
// 回 { from, to, partial }(units 下标,左闭右开)或 null
export function locateUnits(units, text, near){
	const q = contentKeys(text);
	if(!q.length || !units.length){ return null; }
	const all = allSeq(units, q);
	if(all.length){ const w = nearest(all, near); return { from: w, to: w + q.length, partial: false }; }
	if(q.length <= EDGE_MIN){ return null; }
	const n = units.length;
	const top = Math.min(q.length - 1, n);
	for(let k = top; k >= EDGE_MIN; k -= 1){ if(same(units, n - k, q, 0, k)){ return { from: n - k, to: n, partial: true }; } }
	for(let k = top; k >= EDGE_MIN; k -= 1){ if(same(units, 0, q, q.length - k, k)){ return { from: 0, to: k, partial: true }; } }
	return null;
}

// 句子从第 i 页(段)末尾起头、接着往后跨一页或几页:第 i 页末尾 = 句首 k 个字,中间各页整页都是句中的字,最后一页开头 = 余下的字,逐字对上。
// 回 [{ idx, from, to }](各页描哪几个字;第一项是第 i 页)或 null。
// 句子本身不过 EDGE_MIN 个字的不认(两三个字的两头凑巧对上太常见)—— 除非 short:选区本就落在这一页末尾(按阅读层数到的位置)
function chainSplit(unitsAt, n, i, q, short){
	if(q.length <= EDGE_MIN && !short){ return null; }
	const a = unitsAt(i);
	for(let k = Math.min(q.length - 1, a.length); k >= 1; k -= 1){
		if(!same(a, a.length - k, q, 0, k)){ continue; }
		const parts = [{ idx: i, from: a.length - k, to: a.length }];
		let pos = k;
		for(let j = i + 1; j < n && pos < q.length; j += 1){
			const v = unitsAt(j);
			const take = Math.min(v.length, q.length - pos);
			if(!same(v, 0, q, pos, take)){ break; }
			if(take){ parts.push({ idx: j, from: 0, to: take }); }
			pos += take;
		}
		if(pos === q.length){ return parts; }
	}
	return null;
}

// units 下标区间 → 每行要描金的 [起, 止)(行内 UTF-16 下标;相邻的并成一段)
export function rangesByLine(units, hit){
	const out = {};
	if(!hit){ return out; }
	for(let i = hit.from; i < hit.to; i += 1){
		const u = units[i];
		const list = out[u.line] || (out[u.line] = []);
		const last = list[list.length - 1];
		if(last && last[1] >= u.at - 1 && last[1] <= u.at){ last[1] = u.at + u.len; }else{ list.push([u.at, u.at + u.len]); }
	}
	return out;
}

const pageLines = (p)=>((p && p.lines) || []).filter((ln)=>!`${ln}`.startsWith('* '));

// 同一卷的数据(页 / 段数组本身)反复比对时,各页 / 各段的字序列与字数只算一次(每次选中不再整卷重做);
// 简繁转换器载入前后折回的结果不同,换了折回结果就整份重算(拿一个简繁写法不同的字试折回:U+5F8C,繁体写法的「后」;
// 这里只是探针、不是显示文字,按码位写)
const CACHE = new WeakMap();
const PROBE = String.fromCodePoint(0x5F8C);
function cacheOf(list, kind){
	if(!list || typeof list !== 'object'){ return {}; }
	const sig = fold(PROBE);
	let c = CACHE.get(list);
	if(!c || c.sig !== sig){ c = { sig }; CACHE.set(list, c); }
	return c[kind] || (c[kind] = {});
}

// 按原书行款转录的书:先在选区起点所在那一页(下标 at)找 —— 整句(同页几处挑离 near 最近的)→ 跨页(从这一页往后接、或从上一页接来,各页逐字对上)
// → 只对上这一页页边那一截;再看下一页、上一页。startPage 可给页号(找第一张这个页号的)或下标。
// 回 { page(页号), index(第几张), ranges, partial, parts?: [{ page, index, ranges }](跨页时别的页上那几截,按页序) } 或 null
export function locateInFolios(pages, startPage, text, near){
	const list = Array.isArray(pages) ? pages : [];
	const q = contentKeys(text);
	if(!q.length || !list.length){ return null; }
	const at = Number.isInteger(startPage) ? startPage : list.findIndex((p)=>p.id === startPage);
	const cache = cacheOf(pages, 'folio');
	const unitsAt = (i)=>(cache[i] || (cache[i] = contentUnits(pageLines(list[i]))));
	const pack = (i, units, hit, extra)=>({ page: list[i].id, index: i, ranges: rangesByLine(units, hit), partial: hit.partial, ...(extra || {}) });
	// 跨页:各截里第 main 页那一截作主(显示那一页),其余进 parts;回 { from(主页上从第几个字起描), hit } 或 null
	const fromChain = (chain, main)=>{
		const me = chain.find((c)=>c.idx === main);
		if(!me){ return null; }
		const parts = chain.filter((c)=>c !== me).map((c)=>({ page: list[c.idx].id, index: c.idx, ranges: rangesByLine(unitsAt(c.idx), c) }));
		return { from: me.from, hit: pack(main, unitsAt(main), { from: me.from, to: me.to, partial: true }, { parts }) };
	};
	const spanAt = (i, short)=>{
		const fwd = chainSplit(unitsAt, list.length, i, q, short);
		if(fwd){ return fromChain(fwd, i); }
		// 句子在上一页(或更早)起头、跨进这一页:往前最多找三页
		for(let s = i - 1; s >= Math.max(0, i - 3); s -= 1){
			const back = chainSplit(unitsAt, list.length, s, q, false);
			if(back && back.some((c)=>c.idx === i)){ return fromChain(back, i); }
		}
		return null;
	};
	if(at >= 0 && at < list.length){
		const u = unitsAt(at);
		const all = allSeq(u, q);
		const w = all.length ? nearest(all, near) : -1;
		// 选区落在这一页末尾(句子可能接到下一页):短句也看跨页;跨页那一处比页内整句离选区更近就认跨页
		const atEnd = Number.isFinite(near) && near >= u.length - q.length;
		const span = spanAt(at, atEnd);
		if(w >= 0 && !(span && Number.isFinite(near) && Math.abs(span.from - near) < Math.abs(w - near))){ return pack(at, u, { from: w, to: w + q.length, partial: false }); }
		if(span){ return span.hit; }
		const edge = locateUnits(u, text);
		if(edge){ return pack(at, u, edge); }
	}
	const order = at < 0 ? list.map((_, i)=>i) : [at + 1, at - 1].filter((i)=>i >= 0 && i < list.length);
	for(const i of order){
		const u = unitsAt(i);
		const hit = locateUnits(u, text, i === at - 1 ? u.length : 0);
		if(hit){ return pack(i, u, hit); }
	}
	return null;
}

// 来源按段落转录的书:每段一行。prefer = 先找的那一段(按左边读到全卷的几成换算到底本的段号),near = 选区在左边那一段里大约第几个字,
// around = { before, after }(左边那一段里选区前后的原文,可不给)。
// 先全卷找整句:几处都有时,挑前后文与左边对得最多的那一处(段首段尾也算一个字 —— 左边这句是整段,底本那一处也该是整段),
// 一样多再挑离 prefer 近的段、段里离 near 近的那一处;前后各对上 CTX_OK 个字(或一直对到段首段尾)就不再往远处找。
// 全卷没有整句,再找跨段的(前一段段尾 + 中间整段 + 后一段段首逐字对上)。
// 只对上一边的不认 —— 段尾段首随手就能对上四五个字,远处的段常这样误中。回 { para, ranges, partial, parts?: [{ para, ranges }] } 或 null
// 来源里的插图行「![图名](images/…png)」:画成原书图,不是正文 —— 不在这一行上找(图名与文件名里的字母数字会误中)、也不算进各段字数
export const BASE_FIG_RE = /^!\[([^\]]*)\]\(([^)]*)\)\s*$/;
// 插图行 → 图块(与入库时阅读层的图块同一口径:图名去空白、空的写「原书图」;只有底本目录 images/ 下按内容指纹命名的图记 img,别的路径只留图名)
const BASE_FIG_IMG_RE = /^images\/([0-9a-f]{8,64}\.(?:png|jpe?g|gif|webp))$/;
export function baseFigBlock(line){
	const m = BASE_FIG_RE.exec(`${line || ''}`);
	if(!m){ return null; }
	const img = BASE_FIG_IMG_RE.exec(m[2].trim());
	return { k: 'f', t: m[1].trim() || '原书图', ...(img ? { img: img[1] } : {}) };
}
const baseText = (p)=>(BASE_FIG_RE.test(`${p || ''}`) ? '' : p);
const CTX = 24;       // 前后文各比几个字
const CTX_OK = 8;     // 前后各对上这么多字,就认定是这一处
const EDGE = '\u0000';   // 段首 / 段尾
const ctxBefore = (keys, at)=>(at <= CTX ? [EDGE, ...keys.slice(0, at)] : keys.slice(at - CTX, at));
const ctxAfter = (keys, at)=>(keys.length - at <= CTX ? [...keys.slice(at), EDGE] : keys.slice(at, at + CTX));
function sharedTail(a, b){ let n = 0; while(n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]){ n += 1; } return n; }
function sharedHead(a, b){ let n = 0; while(n < a.length && n < b.length && a[n] === b[n]){ n += 1; } return n; }
export function locateInParagraphs(paras, prefer, text, near, around){
	const list = Array.isArray(paras) ? paras : [];
	const q = contentKeys(text);
	if(!q.length || !list.length){ return null; }
	const order = list.map((_, i)=>i);
	if(Number.isInteger(prefer)){ order.sort((a, b)=>(Math.abs(a - prefer) - Math.abs(b - prefer)) || (a - b)); }
	const cache = cacheOf(paras, 'para');
	const keyCache = cacheOf(paras, 'paraKeys');
	const unitsAt = (i)=>(cache[i] || (cache[i] = contentUnits([baseText(list[i])])));
	const keysAt = (i)=>(keyCache[i] || (keyCache[i] = unitsAt(i).map((x)=>x.ch)));
	const pick = (i, w)=>({ para: i, ranges: rangesByLine(unitsAt(i), { from: w, to: w + q.length })[0] || [], partial: false });
	if(around){
		const rb = ctxBefore(contentKeys(around.before), contentKeys(around.before).length);
		const ra = ctxAfter(contentKeys(around.after), 0);
		const okB = Math.min(CTX_OK, rb.length);
		const okA = Math.min(CTX_OK, ra.length);
		let best = null;
		for(const i of order){
			const u = unitsAt(i);
			const all = allSeq(u, q);
			if(!all.length){ continue; }
			// 同一段里几处:先按离 near 远近排,前后文一样多时近的在先
			const ws = Number.isFinite(near) ? all.slice().sort((a, b)=>Math.abs(a - near) - Math.abs(b - near)) : all;
			const keys = keysAt(i);
			for(const w of ws){
				const b = sharedTail(rb, ctxBefore(keys, w));
				const a = sharedHead(ra, ctxAfter(keys, w + q.length));
				if(b >= okB && a >= okA){ return pick(i, w); }
				if(!best || b + a > best.score){ best = { i, w, score: b + a }; }
			}
		}
		if(best){ return pick(best.i, best.w); }
	}else{
		for(const i of order){
			const all = allSeq(unitsAt(i), q);
			if(all.length){ return pick(i, nearest(all, near)); }
		}
	}
	for(const i of order){
		const chain = chainSplit(unitsAt, list.length, i, q, false);
		if(chain){
			const [first, ...rest] = chain;
			return { para: i, ranges: rangesByLine(unitsAt(i), first)[0] || [], partial: true, parts: rest.map((c)=>({ para: c.idx, ranges: rangesByLine(unitsAt(c.idx), c)[0] || [] })) };
		}
	}
	return null;
}

// ── 左边(阅读层)这一处在底本里大约在哪:同页 / 同段几处时挑最近的一处、来源原段落从哪一段起找 ──
// 一块的原文(去夹注记号)与块内换页处(按原文字位;歌诀按行首)
function blockBreaks(b){
	const pb = Array.isArray(b && b.pb) ? b.pb : [];
	if(!pb.length){ return []; }
	if(b.k === 'v'){
		const starts = [];
		let acc = 0;
		(b.lines || []).forEach((ln)=>{ starts.push(acc); acc += inlineSourceText(ln).length + 1; });
		return pb.map((x)=>starts[Math.min(Math.max(0, x[0]), Math.max(0, starts.length - 1))] || 0);
	}
	const t = `${b.t || ''}`;
	return pb.map((x)=>{ let n = 0; for(let i = 0; i < Math.min(x[0], t.length); i += 1){ if(t[i] !== NOTE_OPEN && t[i] !== NOTE_CLOSE){ n += 1; } } return n; });
}
// 从选区所在那一页的换页处数到选区起点,阅读层这一页上已经过了几个字(只数字)。往前没有换页处 = 从卷首数起
export function unitsIntoPage(blocks, para, srcOff){
	const list = Array.isArray(blocks) ? blocks : [];
	let n = 0;
	for(let j = Math.min(para, list.length - 1); j >= 0; j -= 1){
		const b = list[j];
		const src = sourceText(b);
		const end = j === para ? Math.max(0, Math.min(src.length, srcOff)) : src.length;
		let start = -1;
		blockBreaks(b).forEach((p)=>{ if(p <= end && p > start){ start = p; } });
		n += contentKeys(src.slice(Math.max(0, start), end)).length;
		if(start >= 0){ return n; }
	}
	return n;
}
// 阅读层选区起点读到全卷的几成(按字数),换算成底本第几段(底本各段字数累计到同样几成的那一段)
export function paraByRatio(texts, para, srcOff, baseParas){
	const ts = Array.isArray(texts) ? texts : [];
	const base = Array.isArray(baseParas) ? baseParas : [];
	if(!base.length){ return null; }
	const tc = cacheOf(texts, 'count');
	const bc = cacheOf(baseParas, 'count');
	const tCounts = tc.all || (tc.all = ts.map((t)=>contentKeys(t).length));
	const counts = bc.all || (bc.all = base.map((p)=>contentKeys(baseText(p)).length));
	let before = 0;
	let total = 0;
	tCounts.forEach((n, j)=>{
		total += n;
		if(j < para){ before += n; }else if(j === para){ before += contentKeys(`${ts[j] || ''}`.slice(0, srcOff)).length; }
	});
	if(!total){ return Math.min(Math.max(0, para), base.length - 1); }
	const want = (before / total) * counts.reduce((a, c)=>a + c, 0);
	let acc = 0;
	for(let i = 0; i < counts.length; i += 1){ acc += counts[i]; if(acc > want){ return i; } }
	return base.length - 1;
}

// 一段文字按描金区间切开:[{ text, gold }]
export function splitGold(s, ranges, base = 0){
	const str = `${s || ''}`;
	const rs = (ranges || []).map(([a, b])=>[Math.max(0, a - base), Math.min(str.length, b - base)]).filter(([a, b])=>b > a).sort((x, y)=>x[0] - y[0]);
	if(!rs.length){ return [{ text: str, gold: false }]; }
	const out = [];
	let pos = 0;
	rs.forEach(([a, b])=>{
		if(a > pos){ out.push({ text: str.slice(pos, a), gold: false }); }
		if(b > pos){ out.push({ text: str.slice(Math.max(a, pos), b), gold: true }); pos = b; }
	});
	if(pos < str.length){ out.push({ text: str.slice(pos), gold: false }); }
	return out;
}
