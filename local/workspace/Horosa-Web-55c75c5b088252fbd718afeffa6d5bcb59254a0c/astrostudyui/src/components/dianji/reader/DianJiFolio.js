import React from 'react';
import { pageLabel, pageIdOf } from './blocks';
import { splitGold, baseFigBlock } from './folioMark';
import DianJiFigure from './DianJiFigure';

// 底本层:按原书行款转录的书,一个半葉画成一页 —— 竖排、从右往左,一行就是原书一列,
// 行首空格照原样(低格 / 抬头都看得出),双行小注「(右行/左行)」画成并排的两小列。只画转录文字,不是影印图。
// 来源按段落转录的书(没有行款)给原段落。

// 一行原文 → [{ text, at } | { note: [右行, 左行], at: [右行起点, 左行起点] }](at = 在这一行原文里的下标,描金线按它对位)
export function folioRuns(line){
	const s = `${line || ''}`;
	const out = [];
	let i = 0;
	while(i < s.length){
		if(s[i] === '('){
			const j = s.indexOf(')', i);
			const inner = j < 0 ? s.slice(i + 1) : s.slice(i + 1, j);
			const k = inner.indexOf('/');
			out.push({ note: k < 0 ? [inner, ''] : [inner.slice(0, k), inner.slice(k + 1)], at: [i + 1, k < 0 ? i + 1 + inner.length : i + 2 + k] });
			i = j < 0 ? s.length : j + 1;
		}else{
			const j = s.indexOf('(', i);
			const end = j < 0 ? s.length : j;
			out.push({ text: s.slice(i, end), at: i });
			i = end;
		}
	}
	return out;
}

// 一页里最长一列有几格(定页面高度,让整页像原书一样齐头)
export function folioCells(lines){
	let max = 0;
	(lines || []).forEach((ln)=>{
		const n = folioRuns(ln).reduce((a, r)=>a + (r.text !== undefined ? r.text.length : Math.max(r.note[0].length, r.note[1].length)), 0);
		if(n > max){ max = n; }
	});
	return max;
}

// 一截字按金线区间切开(gold = 这一行要描金的 [起, 止);at = 这一截在行里的起点)
function goldNodes(text, gold, at, key){
	if(!gold || !gold.length){ return text; }
	return splitGold(text, gold, at).map((x, k)=>(x.gold ? <span key={`${key}g${k}`} className="dianji-folio-mark">{x.text}</span> : <React.Fragment key={`${key}t${k}`}>{x.text}</React.Fragment>));
}

// mark = { [行号]: [[起, 止), …] } 左边选中的那句在这一页的位置(见 folioMark.locateInFolios);行号按滤掉「* 」行之后数
export function Folio({ page, chapterTitle, active, refCb, mark }){
	const lines = (page.lines || []).filter((ln)=>!ln.startsWith('* '));
	const l = pageLabel(page.id);
	const cells = Math.max(10, folioCells(lines));
	return (
		<figure className={`dianji-folio${active ? ' is-active' : ''}`} data-page={page.id} ref={refCb}>
			<figcaption className="dianji-folio-cap"><b>{l.long}</b><span>{chapterTitle} · {pageIdOf(page.id)}</span></figcaption>
			<div className="dianji-folio-body horosa-script-keep" style={{ '--dj-cells': cells }} role="group" aria-label={`底本${l.long},原书行款竖排`}>
				{lines.length ? lines.map((ln, i)=>(
					<span key={i} className="dianji-col">{folioRuns(ln).map((r, k)=>(r.text !== undefined
						? <React.Fragment key={k}>{goldNodes(r.text, mark && mark[i], r.at, k)}</React.Fragment>
						: <span key={k} className="dianji-wari"><span>{goldNodes(r.note[0], mark && mark[i], r.at[0], `${k}r`)}</span><span>{goldNodes(r.note[1], mark && mark[i], r.at[1], `${k}l`)}</span></span>))}</span>
				)) : <span className="dianji-col is-empty">(来源此页无文字)</span>}
			</div>
		</figure>
	);
}

// 整卷底本:按页(竖排)或按段(来源原貌)
export const BASE_HEAD_RE = /^(#{1,6})[ \t\u3000]+(\S.*)$/;
// mark = { para, ranges, parts? }:来源原段落里描金的那一段与区间;句子跨段时 parts = 别的段那几截(见 folioMark.locateInParagraphs)
// figureBook(可选):这一卷所属的书 id —— 来源里的插图行「![图名](images/…)」照阅读层的样子画原书图(装了图版显示图,没装写图名与怎么装),
// 不给(自己的书等)只写「原书此处有图:图名」;都不把 Markdown 原样印出来
export default function DianJiFolios({ data, activePage, onRef, mark, figureBook }){
	if(data && Array.isArray(data.basePages)){
		return (
			<div className="dianji-folios">
				{data.basePages.map((p)=><Folio key={p.id} page={p} chapterTitle={data.title} active={p.id === activePage} refCb={onRef ? (el)=>onRef(p.id, el) : undefined} />)}
			</div>
		);
	}
	const paras = (data && data.base) || [];
	return (
		<div className="dianji-baseflow horosa-script-keep">
			{paras.map((p, i)=>{
				const part = !mark ? null : mark.para === i ? mark : (mark.parts || []).find((x)=>x.para === i);
				const ranges = part ? part.ranges : null;
				// 来源里的篇名行带着入库时的标记「### 」「#### 」:按篇名排出来,不把井号原样印在「来源原貌」里(原页面上并没有);
				// 描金区间按整段原文的下标记,篇名正文在段里的起点 = 段长减篇名长
				const blk = baseFigBlock(p);
				if(blk){
					return figureBook ? <div key={i} className="dianji-baseflow-fig"><DianJiFigure book={figureBook} block={blk} /></div> : <p key={i} className="dianji-figure" role="note">原书此处有图:{blk.t}</p>;
				}
				const h = BASE_HEAD_RE.exec(p);
				return h ? <p key={i} className={`dianji-baseflow-h is-lv${Math.min(Math.max(h[1].length - 2, 1), 3)}`}>{ranges ? goldNodes(h[2], ranges, p.length - h[2].length, i) : h[2]}</p> : <p key={i}>{ranges ? goldNodes(p, ranges, 0, i) : p}</p>;
			})}
		</div>
	);
}
