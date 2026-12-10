import React from 'react';
import { XQButton } from '../../xq-ui';
import { cooccurringEntities, sourceBooks, radialLayout, graphHeight } from '../../../utils/dianjiGraph';
import { DIANJI_ENTITY_KIND_LABELS } from '../../../utils/dianjiEntities';
import { rareSafeText } from '../../../utils/rareChars';
import { createDeferredResizeObserver } from '../../../utils/deferredResizeObserver';
import { revealInScroller } from '../../../utils/revealInScroller';
import { blockLabel } from '../reader/blocks';
import DianJiEntityCard from '../reader/DianJiEntityCard';

// 检索页右栏的「关系图谱」:检索词居中;上方一圈 = 命中段里同段出现的人名 / 书名 / 术语(与阅读器标注同一套认字表),
// 下方一排 = 命中最多的几本书(按书筛选了就只画勾着的书)。线上的字 = 原文里把检索词与它写进同一小句的说法。
// 点一个节点 → 其余淡下去、底下出实体卡(与阅读器同一个部件:以它检索 / 并进这次检索 / 词表 / 标错了);双击 = 换成以它为中心检索
// (双击的第二下不另算一次点;鼠标点开的卡过一会儿才滚进可见范围,免得图在两下之间挪动、第二下落到别的节点上)。
// 节点是键盘可达的按钮(Tab 走、Enter / 空格选中);卡收起焦点回到节点。选中哪个节点由检索页记着:进书再回来原样还在。
export const GRAPH_FS = 11;
const KIND_TEXT = { ...DIANJI_ENTITY_KIND_LABELS, source: '出自的书' };
const REVEAL_LATER_MS = 450;   // 鼠标点开的卡:等过了双击的间隔再滚进可见范围

function usePanelWidth(ref){
	const [w, setW] = React.useState(0);
	React.useEffect(()=>{
		const el = ref.current;
		const ro = el ? createDeferredResizeObserver((entries)=>{ const cw = entries[0] && entries[0].contentRect ? entries[0].contentRect.width : 0; if(cw > 0){ setW(Math.round(cw)); } }) : null;
		if(!ro){ return undefined; }
		ro.observe(el);
		return ()=>ro.disconnect();
	}, [ref]);
	return w;
}

function Shape({ n }){
	const r = n.r;
	if(n.kind === 'person'){ return <circle className="dianji-graph-shape" cx={n.x} cy={n.y} r={r} />; }
	if(n.kind === 'book' || n.kind === 'source'){ const s = r * 1.6; return <rect className="dianji-graph-shape" x={n.x - s / 2} y={n.y - s / 2} width={s} height={s} rx={1.5} />; }
	const d = r * 1.25;
	return <polygon className="dianji-graph-shape" points={`${n.x},${n.y - d} ${n.x + d},${n.y} ${n.x},${n.y + d} ${n.x - d},${n.y}`} />;
}

// 一个节点在读屏上念什么(全名;图上的名字太长会截短)
export function nodeLabel(n, centerWord){
	const kind = KIND_TEXT[n.kind] || '';
	if(n.kind === 'source'){ return `${kind}《${n.word}》:「${centerWord}」在这本书里 ${n.paras} 段`; }
	return `${kind}「${n.word}」:与「${centerWord}」同段 ${n.paras} 段${n.clause ? `,原文「${n.clause}」` : ''}`;
}

// 出处怎么写:《书》卷 · 篇名 第 N 段 —— 段号与阅读器页边同一编法(篇名 / 题署 / 原书图不编号,照阅读器叫「篇名」等;不拿块序冒充段号)。
// 篇名太长(表格的表头之类)只写前 12 字
const HEAD_MAX = 12;
export function graphWhere(at, title){
	if(!at){ return ''; }
	const head = Array.from(`${at.head || ''}`);
	const place = [at.chapterTitle, head.length > HEAD_MAX ? `${head.slice(0, HEAD_MAX - 1).join('')}…` : head.join('')].filter(Boolean).join(' · ');
	const no = Number.isInteger(at.no) ? ` ${blockLabel({ k: at.kind }, at.no)}` : '';
	return `《${title || at.bookId}》${place ? ` ${place}` : ''}${no}`;
}

const cssQuote = (s)=>`${s}`.replace(/["\\]/g, '\\$&');

export default function DianJiGraph({ q, res, index, also = [], alsoMax = 4, onlyBooks = [], sel: selProp, onSel, onSearch, onAlso, onOnlyBook, onOpenBook, onOpenPara, bookTitle, onClose, focusOnMount = false, textsErr = '', onRetryTexts }){
	const boxRef = React.useRef(null);
	const rootRef = React.useRef(null);
	// 窄版浮层由「关系图谱」按钮打开:焦点进图谱(标题处),接着 Tab 就是节点(不是按钮打开的 —— 比如从阅读页回来 —— 不抢焦点)
	React.useEffect(()=>{ if(focusOnMount && rootRef.current){ rootRef.current.focus({ preventScroll: true }); } }, []);   // eslint-disable-line react-hooks/exhaustive-deps
	const width = usePanelWidth(boxRef);
	const [selOwn, setSelOwn] = React.useState('');
	const sel = selProp !== undefined ? selProp : selOwn;
	const setSel = (v)=>{ if(onSel){ onSel(v); } if(selProp === undefined){ setSelOwn(v); } };
	const ready = !!(index && index.ready);
	const hasTexts = !!(res && Array.isArray(res.paraTexts));
	const centerWords = React.useMemo(()=>((res && res.queries) || [q]), [res, q]);
	// 不当节点的词:检索词各写法 + 「同段还要有」的词;线上那句话只认检索词本身
	const queries = React.useMemo(()=>centerWords.concat(...((res && res.also) || [])), [res, centerWords]);
	const ents = React.useMemo(()=>(ready && hasTexts ? cooccurringEntities(res.paraTexts, { matcher: index.matcher, books: index.books, queries, clauseQueries: centerWords }) : []), [ready, hasTexts, res, index, queries, centerWords]);
	const onlyKey = (onlyBooks || []).join('\u0001');
	const srcs = React.useMemo(()=>{
		const want = onlyKey ? onlyKey.split('\u0001') : [];
		return sourceBooks(((res && res.facets && res.facets.book) || []).filter((b)=>!want.length || want.indexOf(b.id) >= 0));
	}, [res, onlyKey]);
	const w = Math.max(280, width || 360);
	const h = graphHeight(w);
	const centerSub = res ? `${res.totalParas || 0} 段 · ${res.bookHits || 0} 本` : '';
	const g = React.useMemo(()=>radialLayout(ents, srcs, { w, h, fs: GRAPH_FS, centerWord: q, centerSub }), [ents, srcs, w, h, q, centerSub]);
	// 选中的节点不在了(换了筛选 / 词被标成不要标):卡跟着收(名录、原文都到了才判断 —— 从阅读页回来时它们还在路上)
	React.useEffect(()=>{ if(sel && ready && hasTexts && !g.nodes.some((n)=>n.id === sel)){ setSel(''); } }, [g, sel, ready, hasTexts]);   // eslint-disable-line react-hooks/exhaustive-deps
	const picked = sel ? g.nodes.find((n)=>n.id === sel) : null;
	// 卡排在图下面:点开后把卡滚进图谱栏的可见范围(只动图谱栏自己)。键盘选中马上滚;鼠标点的等过了双击间隔再滚
	const dockRef = React.useRef(null);
	const revealHow = React.useRef('');
	const revealTimer = React.useRef(0);
	const firstClick = React.useRef('');
	React.useEffect(()=>()=>clearTimeout(revealTimer.current), []);
	React.useEffect(()=>{
		clearTimeout(revealTimer.current);
		const how = revealHow.current;
		revealHow.current = '';
		if(!sel || !how){ return; }
		const go = ()=>{ if(dockRef.current){ revealInScroller(dockRef.current, dockRef.current.closest('.dianji-app')); } };
		if(how === 'now'){ go(); }else{ revealTimer.current = setTimeout(go, REVEAL_LATER_MS); }
	}, [sel]);
	const pick = (id, how)=>{ revealHow.current = sel === id ? '' : how; setSel(sel === id ? '' : id); };
	const parasShown = hasTexts ? res.paraTexts.length : 0;
	// 从卡上进书:写明回来时焦点落到这个节点
	const backSel = picked ? `[data-graph-node="${cssQuote(picked.id)}"]` : '';
	const openBookBack = (id)=>onOpenBook(id, backSel);
	const where = (at)=>graphWhere(at, at ? bookTitle(at.bookId) : '');
	const alsoFull = also.length >= alsoMax;
	const card = (()=>{
		if(!picked){ return null; }
		if(picked.kind === 'source'){
			const ent = { kind: 'book', id: picked.id, label: picked.word, surface: picked.word, bookId: picked.bookId, sub: '', note: '' };
			return (
				<DianJiEntityCard key={picked.id} hit={{ ent }} editable={false} distOpen={false} className="is-graph" onClose={()=>setSel('')} onOpenBook={openBookBack}
					facts={[`「${q}」在这本书里 ${picked.paras} 段`]}
					actions={[{ label: '只看这本里的', primary: true, onClick: ()=>{ setSel(''); onOnlyBook(picked.bookId); } }]} />
			);
		}
		const word = picked.word;
		const inAlso = also.some((x)=>x === word);
		const acts = [{ label: `以「${word}」检索`, primary: true, onClick: ()=>onSearch(word) }];
		if(!inAlso && !alsoFull){ acts.push({ label: `并进这次:同段还要有「${word}」`, onClick: ()=>{ setSel(''); onAlso(word); } }); }
		// 没有写成同一小句的(相隔较远):给一个「看同段原文」直接去那一段
		if(!picked.clause && picked.at){ acts.push({ label: '看同段原文', onClick: ()=>onOpenPara(picked.at, backSel) }); }
		const facts = [`命中${res && res.textsTruncated ? '里相关度排在前面' : ''}的 ${parasShown} 段里,${picked.paras} 段同时写到它(在 ${picked.bookCount} 本书里)`];
		if(inAlso){ facts.push('已并进这次检索'); }
		else if(alsoFull){ facts.push(`「同段还要有」至多 ${alsoMax} 个词,先去掉一个再并`); }
		return (
			<DianJiEntityCard key={picked.id} hit={{ ent: picked.ent }} className="is-graph" onClose={()=>setSel('')} onOpenBook={openBookBack} distOpen={false}
				relation={picked.clause ? { clause: picked.clause, where: where(picked.clauseAt), onOpen: picked.clauseAt ? ()=>onOpenPara(picked.clauseAt, backSel) : null } : null}
				facts={facts} actions={acts} />
		);
	})();
	const showSvg = ready && hasTexts && g.nodes.length > 0;
	return (
		<aside className="dianji-graph" ref={rootRef} tabIndex={-1} aria-label={`关系图谱:${q}`}>
			<div className="dianji-graph-head">
				<h2>关系图谱 · <span className="horosa-script-keep">{rareSafeText(q)}</span></h2>
				{onClose ? <XQButton size="small" type="text" onClick={onClose} aria-label="收起关系图谱">收起</XQButton> : null}
			</div>
			<ul className="dianji-graph-legend" aria-label="图例">
				<li><span className="is-person" aria-hidden="true" />人名</li>
				<li><span className="is-book" aria-hidden="true" />书名</li>
				<li><span className="is-term" aria-hidden="true" />术语</li>
				<li><span className="is-source" aria-hidden="true" />出自的书</li>
			</ul>
			<p className="dianji-graph-hint">{picked ? `选中「${picked.word}」:它与「${q}」的那条线加粗,其余淡下去。再点一下或按 Esc 收起。` : '线上的字 = 原文里怎么说它们;下方书名的线越粗,这本书里越多。'}</p>
			<div className="dianji-graph-box" ref={boxRef}>
				{!ready ? <p className="dianji-graph-state" role="status">正在载入人名 / 书名 / 术语名录…</p> : null}
				{ready && res && !hasTexts && !textsErr ? <p className="dianji-graph-state" role="status">正在取命中段的原文…</p> : null}
				{ready && textsErr && !hasTexts ? <p className="dianji-graph-state" role="alert">没取到命中段的原文({textsErr})。{onRetryTexts ? <button type="button" className="dianji-link" onClick={onRetryTexts}>重试</button> : null}</p> : null}
				{ready && hasTexts && !ents.length ? <p className="dianji-graph-state">这次的命中段里没认出别的人名、书名或术语{srcs.length ? ',下面只画出自的书' : ''}。</p> : null}
				{showSvg ? (
					<svg className={`dianji-graph-svg horosa-script-keep${picked ? ' has-pick' : ''}`} viewBox={`0 0 ${g.w} ${g.h}`} width={g.w} height={g.h} role="group" aria-label={`以「${q}」为中心的 ${g.nodes.length} 个节点`}
						onClick={(e)=>{ if(e.target === e.currentTarget){ setSel(''); } }}>
						{g.edges.map((e)=>{
							const n = g.nodes.find((x)=>x.id === e.id);
							return <line key={`l${e.id}`} className={`dianji-graph-edge${n.kind === 'source' ? ' is-source' : ''}${sel === e.id ? ' is-on' : ''}`} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} strokeWidth={sel === e.id ? e.width + 1.5 : e.width} />;
						})}
						{g.edges.filter((e)=>e.label).map((e)=>(
							<g key={`t${e.id}`} className={`dianji-graph-elabel${sel === e.id ? ' is-on' : ''}`} aria-hidden="true">
								<rect x={e.lx - e.lw / 2} y={e.ly - (GRAPH_FS + 6) / 2} width={e.lw} height={GRAPH_FS + 6} rx={3} />
								<text x={e.lx} y={e.ly} fontSize={GRAPH_FS} textAnchor="middle" dominantBaseline="central">{rareSafeText(e.label)}</text>
							</g>
						))}
						<g className="dianji-graph-center" aria-hidden="true">
							{g.center.text !== q ? <title>{q}</title> : null}
							<polygon points={`${g.center.x},${g.center.y - g.center.r} ${g.center.x + g.center.r},${g.center.y} ${g.center.x},${g.center.y + g.center.r} ${g.center.x - g.center.r},${g.center.y}`} />
							<text x={g.center.x} y={g.center.y} fontSize={g.center.fs} textAnchor="middle" dominantBaseline="central">{rareSafeText(g.center.text)}</text>
							<text className="dianji-graph-sub" x={g.center.x} y={g.center.y + g.center.r + GRAPH_FS + 2} fontSize={GRAPH_FS} textAnchor="middle">{centerSub}</text>
						</g>
						{g.nodes.map((n)=>(
							<g key={n.id} className={`dianji-graph-node is-${n.kind}${sel === n.id ? ' is-on' : ''}`} role="button" tabIndex={0} aria-pressed={sel === n.id} aria-label={nodeLabel(n, q)} data-graph-node={n.id}
								onClick={(e)=>{ if(e.detail > 1){ return; } firstClick.current = n.id; pick(n.id, 'later'); }}
								onDoubleClick={()=>{
									clearTimeout(revealTimer.current);
									// 双击认第一下按下的那个节点(两下之间图万一挪了,第二下落在别处也不换对象)
									const m = g.nodes.find((x)=>x.id === firstClick.current) || n;
									setSel('');
									if(m.kind === 'source'){ onOnlyBook(m.bookId); }else{ onSearch(m.word); }
								}}
								onKeyDown={(e)=>{ if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); pick(n.id, 'now'); } else if(e.key === 'Escape' && sel){ e.stopPropagation(); setSel(''); } }}>
								<circle className="dianji-graph-hit" cx={n.x} cy={n.y} r={Math.max(14, n.r + 6)} />
								<Shape n={n} />
								<text className="dianji-graph-word" x={n.lx} y={n.ly} fontSize={GRAPH_FS + 1} textAnchor={n.anchor}>{rareSafeText(n.label)}</text>
								<text className="dianji-graph-sub" x={n.lx} y={n.lsy} fontSize={GRAPH_FS - 1} textAnchor={n.anchor}>{n.paras} 段</text>
							</g>
						))}
					</svg>
				) : null}
				{card ? <div className="dianji-graph-dock" ref={dockRef}>{card}</div> : null}
			</div>
			<p className="dianji-graph-foot">
				{hasTexts && res ? (res.textsTruncated ? `命中共 ${res.totalParas} 段,图只数相关度排在前面的 ${parasShown} 段;` : `图数的是命中的全部 ${parasShown} 段;`) : ''}
				图由正文里认出的人名 / 书名 / 术语按「同一段里一起出现」算出,不是模型猜的。点一个节点看它的出处,双击换成以它为中心;名字太长的截短了,全名在卡上。
			</p>
		</aside>
	);
}
