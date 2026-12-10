import React from 'react';
import { pointerLocalRatio } from '../../../utils/zoomDomain';
import { createDeferredResizeObserver } from '../../../utils/deferredResizeObserver';

// 竖排的眉批:写了批注的划线,批注以朱字竖写在天头(正文上方留出的一条),对着被批的那一列;
// 几条挨得近时依次往左让开(竖排自右往左读,前面的在右);一簇挤得让太远(分不清批的是哪一列)就这一簇改成每条一列,还挤的不画、紧挨那一簇收成一枚「还有 N 条」;
// 引线从眉批底下出来,在天头底的引线道里横到被批那一列左边的列缝,再顺着列缝下到被批的字 —— 不压同一列前面的字、不压段号。
// 点一条 = 打开那条批注(与点正文里的划线一样);停上去被批的字加框。
// 眉批只是划线上批注的另一种摆法:读屏与键盘照旧走划线本身(划线的读屏名里带着批注)、「⋯」与「笔记」页,这一层对读屏隐藏。
// 天头写不下几个字、或正文一列剩不下几个字(窗口很矮)时不画眉批:批注照旧在划线上、「笔记」页里,打开了「朱批」的照旧写在字旁。

export const MEI_CHARS = 8;       // 天头一列写几个字
export const MEI_COLS_MAX = 3;    // 一条眉批至多几列,再长写省略号(全文在悬停说明与「笔记」页里)
export const MEI_MIN_CHARS = 4;   // 天头一列写不下这么多字就不画眉批
export const MEI_TEXT_MIN = 8;    // 加了天头以后正文一列至少还要排得下这么多字,否则不画眉批
export const MEI_GAP = 6;         // 两条眉批之间至少隔多宽
export const MEI_LANES = 3;       // 天头底下横引线分几道(几条横线挨着时错开,看得出哪条连哪列)
const LANE_STEP = 3;              // 两道横引线相距
const LANE_PX = MEI_LANES * LANE_STEP;
const PAD = 24 + LANE_PX;         // 天头上下留白合计(眉批上下各让 6 + 内边距 4,另留 4)+ 引线道

export const meiFontPx = (fs)=>Math.max(11, (Number(fs) || 17) * 0.78);   // 与样式里 max(说明字号, 正文 × .78) 同一算法
const meiCharPx = (fs)=>meiFontPx(fs) * 1.08;   // 一个字连字距
const meiColPx = (fs)=>meiFontPx(fs) * 1.5;     // 一列宽(= 行高)
// 让开的上限:一条眉批离它批的那一列最远这么远(再远就分不清批的是哪一列)
export const meiDriftMax = (fs)=>Math.max(64, Math.round(meiColPx(fs) * 3.5));

// 天头高(px):一列 MEI_CHARS 字 + 留白;不超过正文一列可用高(colH)的三成
export function meiBandPx(fs, colH){
	return Math.min(Math.ceil(meiCharPx(fs) * MEI_CHARS) + PAD, Math.floor(Math.max(0, Number(colH) || 0) * 0.3));
}
export function meiPerCol(fs, bandPx){ return Math.max(0, Math.floor((bandPx - PAD) / meiCharPx(fs))); }
// 加了天头以后正文一列还排得下几个字(段顶留的段号行与段底一行另算:1.9em + 30px,与竖排段落样式同一数)
export function meiTextRoom(fs, colH, bandPx){
	const f = Number(fs) || 17;
	return Math.max(0, Math.floor(((Number(colH) || 0) - bandPx - (1.9 * f + 30)) / (f * 1.05)));
}

// 批注 → 显示的字与列数(过长截断、末字换省略号)
export function meiText(note, perCol, maxCols = MEI_COLS_MAX){
	const chars = Array.from(`${note || ''}`.replace(/\s+/g, ' ').trim());
	const cap = Math.max(1, perCol * maxCols);
	const cut = chars.length > cap;
	const shown = cut ? `${chars.slice(0, cap - 1).join('')}…` : chars.join('');
	return { text: shown, cols: Math.max(1, Math.ceil(Array.from(shown).length / Math.max(1, perCol))), cut };
}

// 摆位:items = [{ id, x(被批那一列的中线), w(按全文的宽), w1(只写一列的宽,可无) }]。自右往左排:按 x 从大到小,一条的右沿不越过上一条的左沿再隔 gap。
// 一簇 = 从一条起、后面一条条都要往左让的那一串(下一条放得回自己那一列上方就是下一簇)。一簇里有一条让得比 drift 还远(分不清批的是哪一列),
// 这一簇(只这一簇)改成每条一列重摆;还让得太远的不摆(带 hidden),在那一簇紧左边占一个 moreW 宽的位置写「还有 N 条」(带 more 与 ids);
// 一簇里藏起的连着几条共用一枚。回:摆出来的(narrow = 改成了一列)、藏起的、「还有 N 条」三种,后两种不占列下引线
export function packMeipi(items, gap = MEI_GAP, drift = Infinity, moreW = 0){
	const sorted = (items || []).slice().sort((a, b)=>b.x - a.x);
	const run = (start, edge, narrow)=>{
		const res = [];
		let e = edge;
		let more = null;
		let j = start;
		for(; j < sorted.length; j += 1){
			const it = sorted[j];
			const w = narrow && it.w1 ? it.w1 : it.w;
			if(j > start && it.x + w / 2 <= e - gap){ break; }
			const right = Math.min(it.x + w / 2, e - gap);
			const left = right - w;
			const cx = left + w / 2;
			if(narrow && it.x - cx > drift){
				if(!more){
					const mr = Math.min(it.x + moreW / 2, e - gap);
					more = { more: true, id: `more:${it.id}`, ids: [], x: it.x, left: mr - moreW, cx: mr - moreW / 2, w: moreW };
					res.push(more);
					e = more.left;
				}
				more.ids.push(it.id);
				res.push({ ...it, w, left, cx, hidden: true });
				continue;
			}
			more = null;
			res.push({ ...it, w, left, cx, narrow: !!narrow && w !== it.w });
			e = left;
		}
		return { res, edge: e, next: j };
	};
	const out = [];
	let edge = Infinity;
	let i = 0;
	while(i < sorted.length){
		let r = run(i, edge, false);
		if(r.res.some((p)=>p.x - p.cx > drift)){ r = run(i, edge, true); }
		out.push(...r.res);
		edge = r.edge;
		i = r.next;
	}
	return out;
}

// 横引线分道:每条横线 [a, b] 放进第一道与已放的都不相交的(都相交就轮着放)
export function laneOf(spans, lanes = MEI_LANES){
	const used = Array.from({ length: lanes }, ()=>[]);
	return spans.map(([a, b], i)=>{
		const lo = Math.min(a, b) - 2;
		const hi = Math.max(a, b) + 2;
		let k = used.findIndex((list)=>list.every(([x, y])=>hi < x || lo > y));
		if(k < 0){ k = i % lanes; }
		used[k].push([lo, hi]);
		return k;
	});
}

const firstById = (box)=>{
	const m = new Map();
	box.querySelectorAll('[data-ann]').forEach((el)=>{ const id = el.getAttribute('data-ann'); if(!m.has(id)){ m.set(id, el); } });
	return m;
};

// items = [{ id, note, text }](这一卷写了批注的划线,按正文先后);boxRef = 竖排正文滚动区;relayout = 正文重排的信号;
// onHot(id | '') = 停在哪一条上(阅读器据此给被批的字加框;卸载时清掉)
export default function DianJiMeipi({ boxRef, items, fs, bandPx, onOpen, onHot, relayout }){
	const [placed, setPlaced] = React.useState([]);
	const perCol = meiPerCol(fs, bandPx);
	const measure = React.useCallback(()=>{
		const box = boxRef.current;
		const inner = box && box.querySelector('.dianji-text');
		if(!box || !inner || !items.length){ setPlaced((v)=>(v.length ? [] : v)); return; }
		const br = box.getBoundingClientRect();
		const { kx, ky } = pointerLocalRatio(box, br);
		const sx = box.scrollLeft || 0;
		const sy = box.scrollTop || 0;
		const top = ((inner.getBoundingClientRect().top - br.top) * ky) + sy + 6;
		const h = bandPx - 12 - LANE_PX;
		const els = firstById(box);
		const raw = [];
		items.forEach((it)=>{
			const el = els.get(it.id);
			const r = el ? Array.from(el.getClientRects()).find((x)=>x.width || x.height) : null;
			if(!r){ return; }
			// 列缝:这一列左沿与左边一列之间的空当(列距 = 行高;取不到按字宽的四成)
			const lh = typeof window !== 'undefined' && window.getComputedStyle ? parseFloat(window.getComputedStyle(el).lineHeight) : NaN;
			const gap = lh > r.width ? (lh - r.width) / 2 : r.width * 0.2;
			const gx = (r.left - br.left) * kx + sx - Math.max(2, gap);
			const y = (r.top - br.top) * ky + sy;
			// 段首那一列顶上的段号 / 叶号比一列宽:列缝正好穿过它时,竖引线先在它左边下来、过了它再横回列缝
			const para = el.closest ? el.closest('[data-p]') : null;
			let detour = null;
			if(para){
				para.querySelectorAll('.dianji-p-gut .dianji-pno, .dianji-p-gut .dianji-pb').forEach((lab)=>{
					const g = lab.getBoundingClientRect();
					if(!g.width || !g.height){ return; }
					const gl = (g.left - br.left) * kx + sx;
					const gr = (g.right - br.left) * kx + sx;
					const gb = (g.bottom - br.top) * ky + sy;
					if(gx < gl - 2 || gx > gr + 2 || gb > y){ return; }
					detour = { x: Math.min(detour ? detour.x : Infinity, gl - 3), y: Math.max(detour ? detour.y : -Infinity, gb + 1) };
				});
			}
			raw.push({ id: it.id, note: it.note, quote: it.text, x: (((r.left + r.right) / 2) - br.left) * kx + sx, gx, y, detour });
		});
		// 每条备两种写法:全文(至多三列)与只写一列;挤的那一簇改一列,还挤的收进「还有 N 条」(见 packMeipi)
		const col = meiColPx(fs);
		const list = packMeipi(raw.map((it)=>{
			const full = meiText(it.note, perCol, MEI_COLS_MAX);
			const one = meiText(it.note, perCol, 1);
			return { ...it, t: full.text, t1: one.text, w: (full.cols * col) + 8, w1: col + 8 };
		}), MEI_GAP, meiDriftMax(fs), col + 8);
		const shown = list.filter((p)=>!p.hidden && !p.more);
		const lanes = laneOf(shown.map((p)=>[p.cx, p.detour ? p.detour.x : p.gx]));
		setPlaced(list.map((p)=>({ ...p, text: p.narrow ? p.t1 : p.t, top, h, lane: p.hidden || p.more ? 0 : lanes[shown.indexOf(p)] })));
	}, [boxRef, items, fs, bandPx, perCol]);
	React.useLayoutEffect(()=>{ measure(); }, [measure, relayout]);
	React.useEffect(()=>{
		const box = boxRef.current;
		if(!box){ return undefined; }
		// 走全站统一入口(回调挪到下一帧):窗口宽窄、侧栏开合、字体载入后正文重排,眉批跟着再摆一次
		const ro = createDeferredResizeObserver(()=>measure());
		if(ro){ ro.observe(box); const inner = box.querySelector('.dianji-text'); if(inner){ ro.observe(inner); } }
		let live = true;
		if(typeof document !== 'undefined' && document.fonts && document.fonts.ready){ document.fonts.ready.then(()=>{ if(live){ measure(); } }); }
		return ()=>{ live = false; if(ro){ ro.disconnect(); } };
	}, [boxRef, measure]);
	const onHotRef = React.useRef(onHot);
	onHotRef.current = onHot;
	const hotRef = React.useRef('');
	const hot = React.useCallback((id)=>{ hotRef.current = id; if(onHotRef.current){ onHotRef.current(id); } }, []);
	React.useEffect(()=>()=>{ if(onHotRef.current){ onHotRef.current(''); } }, []);
	// 停着的那一条重摆后不见了(批注删了、收进了「还有 N 条」):按钮卸掉不会补发移出,这里把框撤掉
	React.useEffect(()=>{ if(hotRef.current && !placed.some((p)=>!p.hidden && !p.more && p.id === hotRef.current)){ hot(''); } }, [placed, hot]);
	if(!placed.length){ return null; }
	const fpx = meiFontPx(fs);
	const quoteOf = {};
	placed.forEach((p)=>{ if(!p.more){ quoteOf[p.id] = p.quote; } });
	return placed.filter((p)=>!p.hidden).map((p)=>{
		if(p.more){
			// 一簇里让不开的几条:紧挨那一簇左边写「还有 N 条」,点了打开头一条;全部批注在划线上与「笔记」页里
			return (
				<button key={p.id} type="button" className="dianji-mei is-more" tabIndex={-1} data-skip="1" aria-hidden="true"
					style={{ left: p.left, top: p.top, width: p.w, height: p.h, fontSize: fpx }}
					title={`这一带批注太密,还有 ${p.ids.length} 条没写在天头:${p.ids.map((id)=>`「${quoteOf[id]}」`).join('')};点开看头一条(全部在划线上与「笔记」页里)`}
					onClick={()=>onOpen(p.ids[0])}>
					{`还有${p.ids.length}条`}
				</button>
			);
		}
		const bottom = p.top + p.h;
		const ly = bottom + 2 + p.lane * LANE_STEP;   // 这一条的横引线在第几道
		const d = p.detour;
		const down = d ? d.x : p.gx;                   // 从引线道往下走的那一竖在哪
		return (
			<React.Fragment key={p.id}>
				<i className="dianji-mei-lead is-v" aria-hidden="true" style={{ left: p.cx, top: bottom, height: Math.max(0, ly - bottom) }} />
				<i className="dianji-mei-lead is-h" aria-hidden="true" style={{ left: Math.min(p.cx, down), top: ly, width: Math.abs(p.cx - down) }} />
				{d ? (
					<React.Fragment>
						<i className="dianji-mei-lead is-v" aria-hidden="true" style={{ left: d.x, top: ly, height: Math.max(0, d.y - ly) }} />
						<i className="dianji-mei-lead is-h" aria-hidden="true" style={{ left: Math.min(d.x, p.gx), top: d.y, width: Math.abs(p.gx - d.x) }} />
						<i className="dianji-mei-lead is-v" aria-hidden="true" style={{ left: p.gx, top: d.y, height: Math.max(0, p.y - d.y - 2) }} />
					</React.Fragment>
				) : <i className="dianji-mei-lead is-v" aria-hidden="true" style={{ left: p.gx, top: ly, height: Math.max(0, p.y - ly - 2) }} />}
				<button type="button" className="dianji-mei" tabIndex={-1} data-skip="1" data-mei={p.id} aria-hidden="true"
					style={{ left: p.left, top: p.top, width: p.w, height: p.h, fontSize: fpx }}
					title={`${p.note}\n—— 批在「${p.quote}」上;点开看这条批注`}
					onClick={()=>onOpen(p.id)}
					onMouseEnter={()=>hot(p.id)} onMouseLeave={()=>hot('')}>
					{p.text}
				</button>
			</React.Fragment>
		);
	});
}
