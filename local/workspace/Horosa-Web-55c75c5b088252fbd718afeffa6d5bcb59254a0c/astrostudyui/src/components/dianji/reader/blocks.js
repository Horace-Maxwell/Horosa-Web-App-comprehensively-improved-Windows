import React from 'react';
import { classifyParagraph, splitByQueries } from '../../../utils/dianjiText';
import { pressable } from '../../../utils/pressable';
import { DIANJI_ENTITY_KIND_LABELS } from '../../../utils/dianjiEntities';
import DianJiFigure from './DianJiFigure';
import { RARE_CHARS, canRenderRareChar, rareCharFallback } from '../../../utils/rareChars';

// 阅读层的块怎么画(与后端 prep/layers.py 的块约定一一对应):
//   h 篇名(lv 1–3)· by 题署 · p 段落(ind = 低一格)· n 独立注文 · v 歌诀 / 条目(一行一句)· f 原书图
// 正文里 ⦅…⦆ 是双行小注 → 小字夹注;pb = [[字位, 页号], …] 是原书换页 → 页边小页码(点开看底本这一页)。
// 来源转录里的「?」是缺字 / 存疑,&KR1234; 是来源用编号代替的罕用字:都按原样标出来,不替换。
// 扩展区汉字(𤣥 等)本机字体画不出时:登记过的叠一层通行写法 / 拆字说明显示,原字留在文本里(选区字位、复制、检索、导出都是原字);
// 没登记的不乱猜,原样画(缺字方框),悬停说明是本机缺字。登记表与「画不画得出」的判定见 utils/rareChars。
// 查找计数(blockHitCount)与画出来的高亮(renderInline)走同一套切分,「第几处」才对得上。

export const NOTE_OPEN = '⦅';
export const NOTE_CLOSE = '⦆';

// 同一卷里页号重复(如一卷后半另起一篇、页号从头再数)时,第二张起在页号后加「~2」「~3」……区分(见 uniquePageKeys);
// 显示、引用、出处一律用去掉后缀的原页号
export const PAGE_DUP_SEP = '~';
export function pageIdOf(key){ const s = `${key || ''}`; const i = s.lastIndexOf(PAGE_DUP_SEP); return i > 0 && /^\d+$/.test(s.slice(i + 1)) ? s.slice(0, i) : s; }

// 一卷的数据里底本页号有重复:底本各页按出现先后给不重复的键,阅读层的换页处按先后对到同一张。
// 每个换页处都往后走一张(底本连着两张同号时,两个换页处各对一张);只有卷里头一个换页处可以就落在卷首那一张上。
// 只取了阅读层(没有底本页)时按换页处先后数:同一页号第二回出现起加后缀 —— 与带底本页时给的键一致,点阅读层的页码到了对照里翻到的是同一张。
// 没有重复时原样返回(同一个对象)
export function uniquePageKeys(d){
	const pages = d && Array.isArray(d.basePages) ? d.basePages : null;
	if(!pages){ return keyReadingPages(d); }
	const seen = {};
	let dup = false;
	const keyed = pages.map((p)=>{ const n = (seen[p.id] = (seen[p.id] || 0) + 1); if(n > 1){ dup = true; return { ...p, id: `${p.id}${PAGE_DUP_SEP}${n}` }; } return p; });
	if(!dup){ return d; }
	let cur = Math.max(0, keyed.findIndex((p)=>pageIdOf(p.id) === d.firstPage));
	let moved = false;
	const step = (id)=>{
		if(!moved && pageIdOf(keyed[cur].id) === id){ return cur; }
		for(let i = cur + 1; i < keyed.length; i += 1){ if(pageIdOf(keyed[i].id) === id){ return i; } }
		return keyed.findIndex((p)=>pageIdOf(p.id) === id);
	};
	const blocks = (d.blocks || []).map((b)=>{
		if(!Array.isArray(b.pb) || !b.pb.length){ return b; }
		return { ...b, pb: b.pb.map((x)=>{ const i = step(x[1]); moved = true; if(i < 0){ return x; } cur = i; return [x[0], keyed[i].id]; }) };
	});
	return { ...d, basePages: keyed, blocks };
}
function keyReadingPages(d){
	const blocks = d && Array.isArray(d.blocks) ? d.blocks : null;
	if(!blocks){ return d; }
	const count = {};
	if(d.firstPage){ count[d.firstPage] = 1; }
	let first = true;
	let dup = false;
	const out = blocks.map((b)=>{
		if(!Array.isArray(b.pb) || !b.pb.length){ return b; }
		return { ...b, pb: b.pb.map((x)=>{
			const id = x[1];
			const atStart = first && id === d.firstPage;
			first = false;
			if(atStart){ return x; }
			const n = (count[id] = (count[id] || 0) + 1);
			if(n < 2){ return x; }
			dup = true;
			return [x[0], `${id}${PAGE_DUP_SEP}${n}`];
		}) };
	});
	return dup ? { ...d, blocks: out } : d;
}

// 页号「001-3a」→ { juan: 1, leaf: 3, side: 'a', short: '3a' };认不出就原样(带重复页后缀的键先去掉后缀)
export function pageLabel(key){
	const id = pageIdOf(key);
	const m = /^(\d+)-(\d+)([ab])$/.exec(`${id || ''}`);
	if(!m){ return { short: `${id || ''}`, long: `${id || ''}` }; }
	const leaf = Number(m[2]);
	return { juan: Number(m[1]), leaf, side: m[3], short: `${leaf}${m[3]}`, long: `第 ${leaf} 叶${m[3] === 'a' ? '前' : '后'}半叶` };
}

// 一段带记号的文字 → 若干段 run:{ text(不含记号), note, pb(这一段开头处换页的页号,可无) }
export function inlineRuns(text, pbs){
	const s = `${text || ''}`;
	const cuts = (Array.isArray(pbs) ? pbs : []).filter((x)=>Array.isArray(x) && x[0] > 0).map((x)=>[x[0], x[1]]).sort((a, b)=>a[0] - b[0]);
	const runs = [];
	let note = false;
	let buf = '';
	let pendingPb = null;
	let ci = 0;
	const flush = ()=>{ if(buf || pendingPb){ runs.push({ text: buf, note, ...(pendingPb ? { pb: pendingPb } : {}) }); buf = ''; pendingPb = null; } };
	for(let i = 0; i < s.length; i += 1){
		while(ci < cuts.length && cuts[ci][0] === i){ flush(); pendingPb = cuts[ci][1]; ci += 1; }
		const ch = s[i];
		if(ch === NOTE_OPEN){ flush(); note = true; continue; }
		if(ch === NOTE_CLOSE){ flush(); note = false; continue; }
		buf += ch;
	}
	while(ci < cuts.length){ flush(); pendingPb = cuts[ci][1]; ci += 1; }
	flush();
	return runs;
}

// 相邻、同为正文(或同为夹注)的 run 合成一组再找词 —— 词跨了原书换页也认得出来(换页只是排版位置,不断词)
function runGroups(runs){
	const groups = [];
	runs.forEach((r)=>{
		const g = groups[groups.length - 1];
		if(g && g.note === r.note){ g.runs.push(r); g.text += r.text; }
		else{ groups.push({ note: r.note, runs: [r], text: r.text }); }
	});
	return groups;
}

// 一段文字里会标几处(与 renderInline 同口径)
export function inlineHitCount(text, queries, pbs){
	if(!queries || !queries.length){ return 0; }
	return runGroups(inlineRuns(text, pbs)).reduce((n, g)=>n + splitByQueries(g.text, queries).filter((x)=>x.hit).length, 0);
}

// 缺字「?」与外字 &KR…; 的标法(外字记下它在原文里占几个字位,选区换算字位时按原文算)
const RARE_SPLIT = /([\u{20000}-\u{3FFFF}])/u;
function rareNodes(s, keyBase, view){
	if(!RARE_SPLIT.test(s)){ return [s]; }
	return s.split(RARE_SPLIT).filter((x)=>x !== '').map((x, i)=>{
		if(!RARE_SPLIT.test(x) || canRenderRareChar(x)){ return x; }
		const cp = `U+${x.codePointAt(0).toString(16).toUpperCase()}`;
		if(!RARE_CHARS[x]){
			return <span key={`${keyBase}r${i}`} className="dianji-rare is-missing" title={`本机字体缺这个字(${cp}),画成方框;复制、检索、导出仍是原字`}>{x}</span>;
		}
		// 代显字跟着正文字形走(阅读器切到简体时写「岁」不写「歲」);它带 data-skip,不算字位,换字不影响定位
		const fb = rareCharFallback(x);
		const sub = typeof view === 'function' ? `${view(fb) || fb}` : fb;
		const one = Array.from(sub).length === 1;
		const gloss = one && RARE_CHARS[x].parts ? RARE_CHARS[x].parts : '';
		return (
			<span key={`${keyBase}r${i}`} className={`dianji-rare ${one ? 'is-same' : 'is-parts'}`}
				title={`原字「${x}」(${cp})本机字体缺字,以「${sub}」代显${gloss ? `:${gloss}` : ''};复制、检索、导出都用原字`}>
				<span className="dianji-rare-sub" data-skip="1">{sub}</span>
				<span className="dianji-rare-orig" aria-hidden="true">{x}</span>
			</span>
		);
	});
}

function plainNodes(text, keyBase, view){
	const out = [];
	let last = 0;
	const s = `${text || ''}`;
	const re = /&KR(\d+);|\?/g;
	let m;
	let k = 0;
	while((m = re.exec(s))){
		if(m.index > last){ out.push(...rareNodes(s.slice(last, m.index), `${keyBase}a${k}`, view)); }
		if(m[0] === '?'){
			out.push(<span key={`${keyBase}l${k}`} className="dianji-lac" title="来源转录此处是「?」:缺字或存疑,未补">?</span>);
		}else{
			out.push(<span key={`${keyBase}g${k}`} className="dianji-gaiji" data-src-len={m[0].length} title={`罕用字(来源用编号 KR${m[1]} 代替,未能显示)`}>〓</span>);
		}
		k += 1;
		last = m.index + m[0].length;
	}
	if(last < s.length){ out.push(...rareNodes(s.slice(last), `${keyBase}z`, view)); }
	return out;
}

// 一块里正文与夹注的分界(按 sourceText 的字位):实体标注不许跨过这些点(「論子⦅平聲⦆」不能认出「子平」)
export function inlineBounds(b){
	const out = [];
	if(!b || b.k === 'f'){ return out; }
	const lines = b.k === 'v' ? (b.lines || []) : [b.t];
	let base = 0;
	lines.forEach((line)=>{
		let off = 0;
		runGroups(inlineRuns(line, [])).forEach((g, gi)=>{ if(gi > 0){ out.push(base + off); } off += g.text.length; });
		base += off + 1;
	});
	return out;
}

// 一段(或歌诀的一行)去掉夹注记号后的原文 —— 批注锚点的字位、选区换算都按它数
export function inlineSourceText(text){ return inlineRuns(text, []).map((r)=>r.text).join(''); }
export function sourceText(b){
	if(!b){ return ''; }
	if(b.k === 'v'){ return (b.lines || []).map(inlineSourceText).join('\n'); }
	if(b.k === 'f'){ return ''; }
	return inlineSourceText(b.t);
}

// 画一段:夹注小字、页边页码、查找 / 检索高亮、读者的划线与批注。current = 这一段里第几处是「当前这一处」;回 { nodes, hits }
// showPages = false 时换页处只放不可见的定位点(对照栏靠它跟着翻页),不显示页码
// highlights = [{ id, start, end, color, note }](字位按 inlineSourceText 数);zhupi = 批注以朱笔旁批写在划线之后
// entities = [{ start, end, kind, key, label }] 人名 / 书名 / 术语标注(同一套字位;虚线,点开看小卡)
// view(可选)= 正文字形换字函数(字数不变;见 utils/dianjiScriptView):只换显示,切分与字位一律按原文
// tabbable:这一块没有段旁「⋯」(篇名、题署)时,块里的标注照旧各占一个 Tab 停顿 —— 否则键盘完全够不到(题署里的作者名正是最常见的人名标注)
export function renderInline(text, { queries, current = -1, pbs, onPage, showPages = true, highlights = [], zhupi = false, onNote, entities = [], onEntity, view, tabbable = false } = {}){
	const tabOpt = tabbable ? {} : { tabIndex: -1 };
	const groups = runGroups(inlineRuns(text, pbs));
	const qs = queries && queries.length ? queries : null;
	const hls = (Array.isArray(highlights) ? highlights : []).filter((h)=>h && h.end > h.start);
	const ens = (Array.isArray(entities) ? entities : []).filter((x)=>x && x.end > x.start);
	let n = -1;
	const nodes = [];
	let off = 0;   // 这一组在整段原文里的起点
	groups.forEach((g, gi)=>{
		const len = g.text.length;
		const shown = typeof view === 'function' ? view(g.text) : g.text;
		const parts = qs ? splitByQueries(g.text, qs) : [{ text: g.text, hit: false }];
		// 切分点:换页处、命中的起止、划线的起止
		const cuts = [];
		let acc = 0;
		g.runs.forEach((r)=>{ cuts.push({ at: acc, pb: r.pb }); acc += r.text.length; });
		const points = new Set([0, len]);
		const partAt = [];
		let pos = 0;
		parts.forEach((x)=>{ if(x.hit){ n += 1; } partAt.push({ from: pos, to: pos + x.text.length, hit: x.hit, no: x.hit ? n : -1 }); points.add(pos); pos += x.text.length; });
		cuts.forEach((c)=>points.add(c.at));
		hls.forEach((h)=>{ const a = h.start - off; const b = h.end - off; if(a > 0 && a < len){ points.add(a); } if(b > 0 && b < len){ points.add(b); } });
		ens.forEach((x)=>{ const a = x.start - off; const b = x.end - off; if(a > 0 && a < len){ points.add(a); } if(b > 0 && b < len){ points.add(b); } });
		const pts = Array.from(points).filter((x)=>x >= 0 && x <= len).sort((x, y)=>x - y);
		const inner = [];
		let ci = 0;
		for(let k = 0; k < pts.length; k += 1){
			const a = pts[k];
			while(ci < cuts.length && cuts[ci].at === a){ if(cuts[ci].pb){ inner.push(<PageMark key={`${gi}-pb${ci}`} id={cuts[ci].pb} onPage={onPage} hidden={!showPages} />); } ci += 1; }
			const b = k + 1 < pts.length ? pts[k + 1] : a;
			if(b <= a){ continue; }
			const t = (shown.length === len ? shown : g.text).slice(a, b);
			const part = partAt.find((x)=>a >= x.from && a < x.to) || { hit: false, no: -1 };
			const key = `${gi}-${a}`;
			let el = part.hit ? <mark key={key} className={part.no === current ? 'is-current' : undefined}>{plainNodes(t, key, view)}</mark> : <React.Fragment key={key}>{plainNodes(t, key, view)}</React.Fragment>;
			// 正文里的标注(人名书名、划线)点得到,但不各占一个 Tab 停顿:长卷里成百上千个,键盘一路 Tab 不到读着的那一段 ——
			// 键盘走段旁「⋯」菜单里的「本段的…」;名字以看得见的原文开头(读屏念的是这几个字,不是「划线,按钮」;WCAG 2.5.3)
			const en = ens.find((x)=>x.start - off <= a && x.end - off >= b);
			const h = hls.find((x)=>x.start - off <= a && x.end - off >= b);
			if(en){
				const first = en.start - off === a;
				// 同一处又在划线里:只留划线那一层可点(不嵌套两层按钮;人名卡从「⋯」菜单里开)
				const live = first && !h;
				el = <span key={`${key}e`} className={`dianji-ent is-${en.kind}`} data-ent={en.key} {...(live ? { ...pressable(onEntity ? (e)=>{ if(e && e.stopPropagation){ e.stopPropagation(); } onEntity(en.key); } : undefined, tabOpt), 'aria-label': `${en.label}(${DIANJI_ENTITY_KIND_LABELS[en.kind] || ''},点开看说明)` } : {})} {...(first ? { title: `${DIANJI_ENTITY_KIND_LABELS[en.kind] || ''}:${en.label}` } : {})}>{el}</span>;
			}
			if(h){
				el = <span key={`${key}h`} className={`dianji-hl is-${h.color || 'none'}${h.note ? ' has-note' : ''}${h.active ? ' is-active' : ''}${h.hot ? ' is-mei-hot' : ''}${h.moved ? ' is-moved' : ''}`} data-ann={h.id} aria-label={`${t}(划线${h.note ? `,批注:${h.note.slice(0, 40)}` : ''}${h.moved ? ';书库更新后按原文找回的位置,请核对' : ''})`} {...(h.moved ? { title: '书库更新后按原文找回的位置,请核对' } : {})} {...pressable(onNote ? ()=>onNote(h.id) : undefined, tabOpt)}>{el}</span>;
			}
			inner.push(el);
			// 朱批:划线收尾处接一句旁批(朱笔楷体小字)
			if(zhupi){ hls.filter((x)=>x.note && x.end - off === b).forEach((x)=>inner.push(<span key={`${key}z${x.id}`} className="dianji-zhupi" data-skip="1">〔{x.note}〕</span>)); }
		}
		while(ci < cuts.length){ if(cuts[ci].pb){ inner.push(<PageMark key={`${gi}-pb${ci}`} id={cuts[ci].pb} onPage={onPage} hidden={!showPages} />); } ci += 1; }
		nodes.push(g.note ? <small key={`n${gi}`} className="dianji-note-inline">{inner}</small> : <React.Fragment key={`t${gi}`}>{inner}</React.Fragment>);
		off += len;
	});
	return { nodes, hits: n + 1 };
}

// 原书换页标记:data-pb 供「读到哪一页」定位;hidden = 只留定位点
export function PageMark({ id, onPage, hidden, gutter }){
	const l = pageLabel(id);
	if(hidden){ return <span className="dianji-pb-anchor" data-pb={id} data-skip="1" aria-hidden="true" />; }
	const text = gutter && l.leaf ? `叶${l.short}` : l.short;   // 页边那枚带「叶」字,和段号一眼分得开
	if(!onPage){ return <span className="dianji-pb" data-pb={id} data-skip="1" title={`原书${l.long}(${pageIdOf(id)})`}>{text}</span>; }
	return <button type="button" className="dianji-pb" data-pb={id} data-skip="1" tabIndex={-1} onClick={()=>onPage(id)} title={`原书${l.long}(${pageIdOf(id)}) · 点开看底本这一页`} aria-label={`原书${l.long},看底本这一页`}>{text}</button>;
}

// 一块里会标几处
export function blockHitCount(b, queries){
	if(!b || !queries || !queries.length){ return 0; }
	if(b.k === 'v'){ return (b.lines || []).reduce((n, line)=>n + inlineHitCount(line, queries), 0); }
	if(b.k === 'p' || b.k === 'n' || b.k === 'h' || b.k === 'by'){ return inlineHitCount(b.t, queries, b.pb); }
	return 0;
}

// 块的纯文本(引用、摘句、复制用):夹注写成全角括号
export function blockPlain(b){
	if(!b){ return ''; }
	const paren = (t)=>`${t || ''}`.split(NOTE_OPEN).join('（').split(NOTE_CLOSE).join('）');
	if(b.k === 'v'){ return (b.lines || []).map(paren).join('\n'); }
	if(b.k === 'n'){ return `（${paren(b.t)}）`; }
	if(b.k === 'f'){ return `〔图:${b.t || '原书图'}〕`; }
	return paren(b.t);
}

// 自己加的书(纯文字段落)→ 块
export function blocksFromParagraphs(paras){
	return (paras || []).map((p)=>{
		const c = classifyParagraph(p);
		if(c.kind === 'heading'){ return { k: 'h', lv: Math.max(1, Math.min(3, c.level - 2)), t: c.text }; }
		if(c.kind === 'figure'){ return { k: 'f', t: c.text }; }
		if(c.kind === 'verse' || c.kind === 'table'){ return { k: 'v', lines: c.text.split('\n') }; }
		return { k: 'p', t: c.text };
	});
}

// 段号:篇名、题署、图不编号,其余按出现顺序 1、2、3…(引用写「第几段」用同一编号)
export function displayNumbers(blocks){
	let n = 0;
	return (blocks || []).map((b)=>((b.k === 'h' || b.k === 'by' || b.k === 'f') ? 0 : (n += 1)));
}
// 一块在提示、引用里怎么叫(no = 上面的段号):正文块「第 N 段」;篇名、题署、原书图不编号,就叫「篇名」「题署」「原书图」(不拿块序冒充段号)
export function blockLabel(b, no){
	if(no > 0){ return `第 ${no} 段`; }
	if(b && b.k === 'by'){ return '题署'; }
	if(b && b.k === 'f'){ return '原书图'; }
	return '篇名';
}

// 一块里原文第 srcOff 个字落在原书哪一页(块开头那页 = startPage;块内换页的字位按含夹注记号的原文记,歌诀按行号记)
export function pageAtOffset(b, startPage, srcOff){
	if(!b){ return startPage || ''; }
	const pb = Array.isArray(b.pb) ? b.pb : [];
	if(!pb.length){ return startPage || ''; }
	let marked;
	if(b.k === 'v'){
		// 歌诀:先找到这个字在第几行
		let acc = 0;
		marked = 0;
		const lines = b.lines || [];
		for(let li = 0; li < lines.length; li += 1){ const n = inlineSourceText(lines[li]).length; if(srcOff <= acc + n){ marked = li; break; } acc += n + 1; marked = li; }
	}else{
		const t = `${b.t || ''}`;
		let seen = 0;
		marked = t.length;
		for(let i = 0; i < t.length; i += 1){
			if(t[i] === NOTE_OPEN || t[i] === NOTE_CLOSE){ continue; }
			if(seen === srcOff){ marked = i; break; }
			seen += 1;
		}
	}
	let page = startPage || '';
	pb.forEach((x)=>{ if(x[0] <= marked){ page = x[1]; } });
	return page;
}

// 每块开头落在原书哪一页(对照时右边跟着翻)
export function blockPages(blocks, firstPage){
	let page = firstPage || '';
	return (blocks || []).map((b)=>{
		const pb = Array.isArray(b.pb) ? b.pb : [];
		if(pb.length && pb[0][0] === 0){ page = pb[0][1]; }
		const here = page;
		if(pb.length){ page = pb[pb.length - 1][1]; }
		return here;
	});
}

// 一块画出来(查找高亮的「当前这一处」= current)。highlights 按 sourceText 的字位;歌诀块各行按「行首字位」平移
// figureBook(可选):这一卷所属的书 id —— 给了就按可选的图版包画原书图(DianJiFigure),不给(抽屉等)照旧只写图名
export function BlockView({ block, queries, current = -1, onPage, showPages = true, highlights = [], zhupi = false, onNote, entities = [], onEntity, view, figureBook }){
	const b = block || {};
	if(b.k === 'f'){
		if(b.missing){ return <div className="dianji-figure" role="note">来源此处注明缺图</div>; }
		if(figureBook){ return <DianJiFigure book={figureBook} block={b} />; }
		return <div className="dianji-figure" role="note">原书此处有图:{b.t}<span>{b.img ? '(装了图版的话,在典籍页阅读时显示)' : '(本库不带这一幅的图版)'}</span></div>;
	}
	if(b.k === 'v'){
		let base = 0;
		let lineOff = 0;
		const firstPb = Array.isArray(b.pb) ? b.pb : [];
		return (
			<div className="dianji-b-v">
				{(b.lines || []).map((line, li)=>{
					const lo = lineOff;
					const ll = inlineSourceText(line).length;
					lineOff += ll + 1;
					const hs = (highlights || []).filter((h)=>h.end > lo && h.start < lo + ll).map((h)=>({ ...h, start: Math.max(0, h.start - lo), end: Math.min(ll, h.end - lo) }));
					const es = (entities || []).filter((x)=>x.end > lo && x.start < lo + ll).map((x)=>({ ...x, start: Math.max(0, x.start - lo), end: Math.min(ll, x.end - lo) }));
					const r = renderInline(line, { queries, current: current - base, highlights: hs, zhupi, onNote, entities: es, onEntity, view });
					base += r.hits;
					const pb = firstPb.find((x)=>x[0] === li && li > 0);
					return <div key={li} className="dianji-b-vl" data-line={li}>{pb ? <PageMark id={pb[1]} onPage={onPage} hidden={!showPages} /> : null}{r.nodes}</div>;
				})}
			</div>
		);
	}
	const r = renderInline(b.t, { queries, current, pbs: b.pb, onPage, showPages, highlights, zhupi, onNote, entities, onEntity, view, tabbable: b.k === 'h' || b.k === 'by' });
	if(b.k === 'h'){ return React.createElement(b.lv <= 1 ? 'h2' : (b.lv === 2 ? 'h3' : 'h4'), { className: `dianji-b-h is-lv${b.lv || 1}` }, r.nodes); }
	if(b.k === 'by'){ return <p className="dianji-b-by">{r.nodes}</p>; }
	if(b.k === 'n'){ return <p className="dianji-b-n">{r.nodes}</p>; }
	return <p className={`dianji-b-p${b.ind ? ' is-low' : ''}`}>{r.nodes}</p>;
}
