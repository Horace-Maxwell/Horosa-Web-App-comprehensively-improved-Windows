import React from 'react';
import { message } from 'antd';
import { XQButton, XQCheckbox, XQSegmented, XQState } from '../../xq-ui';
import { searchDianji, dianjiErrorText } from '../../../services/dianji';
import { splitByQueries } from '../../../utils/dianjiText';
import { rareSafeText } from '../../../utils/rareChars';
import useEntityIndex from '../reader/useEntityIndex';
import DianJiSearchCharts from './DianJiSearchCharts';
import DianJiGraph from './DianJiGraph';

// 全文检索(D4 版式):上面是「分布即筛选」(按门类 / 按时代 / 按书,点一条只看它、可多选),下面一条一行「摘录 + 出处」,
// 右栏是关系图谱(同段出现的人名 / 书名 / 术语 + 出自的书;点节点出实体卡,与阅读器同一个部件)。
// - 分布里每组的数按「另两组的勾选已生效」算 —— 勾了以后数字仍可信;勾着的项这次没有命中也列出(数 0),好取消;
// - 「同段还要有」:从图谱的卡里并进来的词(至多 4 个),结果、分布、图谱都只算同段也有这些词的段;
// - 排序:相关度(命中在篇名里、段落短、一段多处的在前)/ 按年代 / 按书序;只搜正文(不搜小注与注文)· 只搜原字;
// - 一次列 60 处,「再列 60 处」接着往下;从阅读页回来结果、勾选、滚动位置与页面上自己摆的样子(分布展开了哪组、找书框的字、
//   图谱浮层开着没有、选中哪个节点)原样还在;
// - 宽(主区放得下结果 + 图谱)时图谱常驻右栏;窄了收成「关系图谱」按钮,点了浮在右侧;
// - 图谱要的命中段原文(几百段,包大)只在图谱看得见时才要:常驻时随首次检索一起取,浮层打开时补取。
export const SEARCH_PAGE = 60;
export const SEARCH_SORTS = [{ value: 'relevance', label: '相关度' }, { value: 'era', label: '按年代' }, { value: 'book', label: '按书序' }];
// 关系图谱要的命中段原文:一次带回相关度排在前面的这么多段
export const GRAPH_TEXTS = 600;
export const ALSO_MAX = 4;
// 整个典籍页(含左栏)至少这么宽,图谱才常驻右栏(结果列留得下约 34 字一行)
export const GRAPH_DOCK_MIN = 1180;

const tidy = (t)=>`${t || ''}`.replace(/[\s　]{2,}/g, ' ');
// 页面上读者自己摆的样子(随这次检索记着,进书再回来照旧)
const UI0 = { distAll: {}, distWord: '', graphOpen: false, graphSel: '' };

// 一条命中的出处行:《书》卷 · 篇 · 原书页 · 〔时代〕作者
export function hitCitation(h){
	const where = [h.chapterTitle, h.head, h.page ? `原书 ${h.page}` : ''].filter(Boolean).join(' · ');
	const who = [h.dynasty ? `〔${h.dynasty}〕` : '', h.author || ''].join('');
	return { book: `《${h.bookTitle}》`, where, who };
}

export default function DianJiSearchView({ catalog, state, keep, narrow, width = 0, onOpenHit, onOpenBook, onReadBook, onSearch }){
	const q = state.query.trim();
	const saved = keep.current.search && keep.current.search.q === q ? keep.current.search : null;
	// 从浮着的图谱里「以某词检索」换过来的:图谱照旧开着(接着在图上找),焦点进图谱;从书阁「正文里也有」点了某一本过来的:开出来就只看那一本
	const carry = !saved && keep.current.searchCarry && keep.current.searchCarry.q === q ? keep.current.searchCarry : null;
	const [opts, setOpts] = React.useState(()=>(saved ? { also: [], ...saved.opts } : { tab: 'text', sort: 'relevance', bodyOnly: false, exact: false, categories: state.searchCategory ? [state.searchCategory] : [], eras: [], books: carry && Array.isArray(carry.books) ? carry.books.slice(0, 20) : [], also: [] }));
	const [res, setRes] = React.useState(saved ? saved.res : null);
	const [hits, setHits] = React.useState(saved ? saved.hits : []);
	const [busy, setBusy] = React.useState(false);
	const [more, setMore] = React.useState(false);
	const [err, setErr] = React.useState('');
	const [textsErr, setTextsErr] = React.useState('');
	React.useEffect(()=>{ if(keep.current.searchCarry){ keep.current.searchCarry = null; } }, []);   // eslint-disable-line react-hooks/exhaustive-deps
	const [ui, setUi] = React.useState(()=>({ ...UI0, ...((saved && saved.ui) || {}), ...(carry ? { graphOpen: !!carry.graphOpen } : {}) }));
	const uiRef = React.useRef(ui);
	uiRef.current = ui;
	const patchUi = (p)=>setUi((u)=>({ ...u, ...p }));
	React.useEffect(()=>{ if(keep.current.search && keep.current.search.q === q){ keep.current.search.ui = ui; } }, [ui, q, keep]);
	const graphBtnRef = React.useRef(null);
	// 浮层只在读者点「关系图谱」按钮打开时把焦点拿进去(结果从 0 条变回有、从阅读页回来时浮层重现,都不抢焦点)
	const focusGraph = React.useRef(!!(carry && carry.graphOpen));
	const closeGraph = ()=>{
		patchUi({ graphOpen: false });
		// 浮层收起:焦点回到「关系图谱」按钮(只在焦点原本在浮层里时,不抢读者别处的焦点)
		setTimeout(()=>{ const a = document.activeElement; const b = graphBtnRef.current; if(b && b.focus && (!a || a === document.body || !a.isConnected)){ b.focus({ preventScroll: true }); } }, 0);
	};
	const searchSeq = React.useRef(0);
	// 卸下(换词 / 去阅读页)后还在路上的回包一律不认:不 setState,也不写坏下一次检索记着的结果
	React.useEffect(()=>()=>{ searchSeq.current += 1; }, []);
	const scrollRef = React.useRef(null);
	const skipFirst = React.useRef(!!saved);
	const index = useEntityIndex(true);
	const key = JSON.stringify([q, opts.sort, opts.bodyOnly, opts.exact, opts.categories, opts.eras, opts.books, opts.also]);
	React.useLayoutEffect(()=>{ if(saved && saved.top && scrollRef.current){ scrollRef.current.scrollTop = saved.top; } }, []);   // eslint-disable-line react-hooks/exhaustive-deps
	const dock = !narrow && width >= GRAPH_DOCK_MIN;
	const wantTexts = opts.tab === 'text' && (dock || ui.graphOpen);
	const wantTextsRef = React.useRef(wantTexts);
	wantTextsRef.current = wantTexts;
	const req = (offset, texts)=>({ q, sort: opts.sort, bodyOnly: opts.bodyOnly, exact: opts.exact, categories: opts.categories, eras: opts.eras, books: opts.books, also: opts.also, texts: !offset && texts ? GRAPH_TEXTS : 0, offset, limit: SEARCH_PAGE, perBook: 1 });
	const run = React.useCallback(()=>{
		if(!q){ setRes(null); setHits([]); setErr(''); return; }
		const mySeq = (searchSeq.current += 1);
		setBusy(true); setErr(''); setTextsErr('');
		searchDianji(req(0, wantTextsRef.current)).then((r)=>{
			if(mySeq !== searchSeq.current){ return; }
			setRes(r); setHits(r.hits || []); setBusy(false);
			keep.current.search = { q, opts, res: r, hits: r.hits || [], top: 0, ui: uiRef.current };
			if(scrollRef.current){ scrollRef.current.scrollTop = 0; }
		}).catch((e)=>{ if(mySeq !== searchSeq.current){ return; } setRes(null); setHits([]); setErr(dianjiErrorText(e)); setBusy(false); });
	}, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
	React.useEffect(()=>{ if(skipFirst.current){ skipFirst.current = false; return; } run(); }, [run]);
	// 图谱看得见了、这次结果却没带原文(窄版浮层后开的):补取一次,并进这次结果(只要原文,列表条数照旧)
	const needTexts = wantTexts && !!res && !!res.totalHits && !Array.isArray(res.paraTexts) && !busy && !textsErr;
	React.useEffect(()=>{
		if(!needTexts){ return; }
		const mySeq = searchSeq.current;
		const forRes = res;
		searchDianji({ ...req(0, true), limit: 1 }).then((r)=>{
			if(mySeq !== searchSeq.current){ return; }
			const merged = { ...forRes, paraTexts: r.paraTexts || [], textsTruncated: !!r.textsTruncated };
			setRes((cur)=>(cur === forRes ? merged : cur));
			if(keep.current.search && keep.current.search.res === forRes){ keep.current.search.res = merged; }
		}).catch((e)=>{ if(mySeq === searchSeq.current){ setTextsErr(dianjiErrorText(e)); } });
	}, [needTexts]);   // eslint-disable-line react-hooks/exhaustive-deps
	const loadMore = ()=>{
		const mySeq = searchSeq.current;
		const base = hits;
		setMore(true);
		searchDianji(req(hits.length, false)).then((r)=>{
			if(mySeq !== searchSeq.current){ return; }
			const next = base.concat(r.hits || []);
			setHits(next); setMore(false);
			if(keep.current.search && keep.current.search.q === q){ keep.current.search.hits = next; }
		}).catch((e)=>{ if(mySeq !== searchSeq.current){ return; } setMore(false); message.error(dianjiErrorText(e)); });
	};
	const set = (p)=>setOpts((o)=>({ ...o, ...p }));
	const toggle = (field, k)=>setOpts((o)=>{ const cur = o[field]; return { ...o, [field]: cur.indexOf(k) >= 0 ? cur.filter((x)=>x !== k) : cur.concat([k]) }; });
	const addAlso = (w)=>setOpts((o)=>(o.also.indexOf(w) >= 0 || o.also.length >= ALSO_MAX ? o : { ...o, also: o.also.concat([w]) }));
	const f = (res && res.facets) || { category: [], era: [], book: [] };
	const nFilters = opts.categories.length + opts.eras.length + opts.books.length;
	const titleHits = (res && res.titleHits) || [];
	const alsoWords = res && res.queries && res.queries.length > 1 ? res.queries.slice(1) : [];
	const bookTitle = (id)=>{
		const a = f.book.find((b)=>b.id === id);
		if(a){ return a.title; }
		const b = catalog && catalog.books ? catalog.books.find((x)=>x.id === id) : null;
		return b ? b.title : '';
	};
	const showGraph = opts.tab === 'text' && !!res && !!res.totalHits && (dock || ui.graphOpen);
	// 图谱这一轮挂上了:「要不要把焦点拿进去」用过即清(子部件的挂载 effect 先于这里跑,读到的是清之前的值)
	React.useEffect(()=>{ if(showGraph){ focusGraph.current = false; } });
	const highlight = res ? (res.queries || []).concat(...(res.also || [])) : [];
	const chips = [
		...opts.categories.map((k)=>({ key: `c:${k}`, text: `门类 · ${k}`, drop: ()=>toggle('categories', k) })),
		...opts.eras.map((k)=>({ key: `e:${k}`, text: `时代 · ${k}`, drop: ()=>toggle('eras', k) })),
		...opts.books.map((k)=>({ key: `b:${k}`, text: `《${bookTitle(k) || k}》`, keepScript: true, drop: ()=>toggle('books', k) })),
		...opts.also.map((w)=>({ key: `a:${w}`, text: `同段还要有「${w}」`, keepScript: true, drop: ()=>set({ also: opts.also.filter((x)=>x !== w) }) })),
	];
	const status = !q ? '在左上角的搜索框里输入要找的词句' : busy && !res ? '正在找…' : res
		? `${res.totalParas || 0} 段 · ${res.totalHits} 处 · ${res.bookHits} 本书 · 用时 ${res.elapsedMs} 毫秒${alsoWords.length ? ` · 同时按 ${alsoWords.map((x)=>`「${x}」`).join(' ')} 找` : ''}`
		: '';
	return (
		<div className="dianji-main dianji-search">
			<header className="dianji-head dianji-search-head">
				<div>
					<h1 className="dianji-h1">{q ? <React.Fragment>「<span className="horosa-script-keep">{q}</span>」</React.Fragment> : '全文检索'}</h1>
					<div className="dianji-sub" role="status">{status}</div>
				</div>
				<XQSegmented name="dianji-search-tab" aria-label="检索结果:原文 / 书目" value={opts.tab} options={[{ value: 'text', label: `原文${res ? ` ${res.totalParas || 0}` : ''}` }, { value: 'books', label: `书目${res ? ` ${titleHits.length}` : ''}` }]} onChange={(e)=>set({ tab: e.target.value })} />
			</header>
			{opts.tab === 'text' ? (
				<div className="dianji-search-tools" role="group" aria-label="检索选项">
					<span className="dianji-search-sort"><span className="is-nowrap">排序</span><XQSegmented name="dianji-search-sort" aria-label="排序" value={opts.sort} options={SEARCH_SORTS} onChange={(e)=>set({ sort: e.target.value })} /></span>
					<XQCheckbox className="dianji-check" checked={opts.bodyOnly} onChange={(e)=>set({ bodyOnly: e.target.checked })}>只搜正文(不搜小注)</XQCheckbox>
					<XQCheckbox className="dianji-check" checked={opts.exact} onChange={(e)=>set({ exact: e.target.checked })}>只搜原字(不带简繁另一种写法)</XQCheckbox>
					{!dock && res && res.totalHits ? <XQButton ref={graphBtnRef} size="small" className="dianji-graph-toggle" aria-expanded={!!ui.graphOpen} onClick={()=>{ if(ui.graphOpen){ closeGraph(); }else{ focusGraph.current = true; patchUi({ graphOpen: true }); } }}>关系图谱</XQButton> : null}
				</div>
			) : null}
			<div className="dianji-search-body">
				<div className="dianji-scroll" ref={scrollRef} onScroll={(e)=>{ if(keep.current.search){ keep.current.search.top = e.currentTarget.scrollTop; } }}>
					{err ? <XQState status="error" title="没找成" error={err} onRetry={run} /> : null}
					{busy && res ? <div className="dianji-search-busy" role="status">正在更新结果…</div> : null}
					{opts.tab === 'text' && chips.length ? (
						<div className="dianji-search-chips" role="group" aria-label="这次检索的范围">
							{chips.map((c)=>(
								<span key={c.key} className="dianji-search-chip">
									<span className={c.keepScript ? 'horosa-script-keep' : undefined}>{rareSafeText(c.text)}</span>
									<button type="button" onClick={c.drop} aria-label={`去掉:${c.text}`} title="去掉">×</button>
								</span>
							))}
							{chips.length > 1 ? <button type="button" className="dianji-link" onClick={()=>set({ categories: [], eras: [], books: [], also: [] })}>全部去掉</button> : null}
						</div>
					) : null}
					{opts.tab === 'text' && res && (res.totalHits || nFilters) ? <DianJiSearchCharts facets={f} opts={opts} onToggle={toggle} bookTitle={bookTitle} ui={ui} onUi={patchUi} /> : null}
					{opts.tab === 'books' ? (
						<React.Fragment>
							<h2 className="dianji-search-sec">书名或作者里有「{q}」</h2>
							{!titleHits.length ? <p className="dianji-side-hint">没有书名或作者含这几个字的书。</p> : (
								<ul className="dianji-hitbooks">{titleHits.map((b)=><li key={b.id}><button type="button" onClick={()=>onOpenBook(b.id)}><b className="horosa-script-keep">{b.title}</b><span className="horosa-script-keep">{[b.dynasty, b.author].filter(Boolean).join(' · ') || '佚名'}</span><i>{b.category}</i></button></li>)}</ul>
							)}
							{f.book.length ? <h2 className="dianji-search-sec">正文里出现「{q}」的书 <i>{f.book.length} 本</i></h2> : null}
							<ul className="dianji-hitbooks">{f.book.map((b)=><li key={b.id}><button type="button" onClick={()=>set({ tab: 'text', books: [b.id] })}><b className="horosa-script-keep">{b.title}</b><span>{b.count} 段 · 只看这本</span></button></li>)}</ul>
						</React.Fragment>
					) : null}
					{opts.tab === 'text' && !err && q && res && !res.totalHits && !busy ? (
						<div className="dianji-empty">
							<p>{nFilters || opts.also.length ? '在这次的范围里' : '全库'}没有「{q}」{opts.also.length ? `(还要同段有 ${opts.also.map((w)=>`「${w}」`).join('')})` : ''}。</p>
							<ul>
								{opts.also.length ? <li><button type="button" className="dianji-link" onClick={()=>set({ also: [] })}>不要求同段还有别的词</button></li> : null}
								{nFilters ? <li><button type="button" className="dianji-link" onClick={()=>set({ categories: [], eras: [], books: [] })}>去掉筛选,在全库里找</button></li> : null}
								{opts.exact ? <li><button type="button" className="dianji-link" onClick={()=>set({ exact: false })}>连同简繁另一种写法一起找</button></li> : null}
								{opts.bodyOnly ? <li><button type="button" className="dianji-link" onClick={()=>set({ bodyOnly: false })}>连小注一起找</button></li> : null}
								<li>换一种写法试试(异体字、别称);两三个字的词比整句更容易找到。</li>
							</ul>
						</div>
					) : null}
					{opts.tab === 'text' && hits.length ? <h2 className="dianji-search-sec dianji-results-h">原文 <i>每段一条 · 点一条进书,落到那一段</i></h2> : null}
					{opts.tab === 'text' ? (
						<ol className="dianji-results">
							{hits.map((h, i)=>{
								const c = hitCitation(h);
								return (
									<li key={`${h.bookId}:${h.chapter}:${h.paragraph}:${i}`}>
										<button type="button" className="dianji-result" data-dianji-book={h.bookId} data-dianji-hit={`${h.bookId}:${h.chapter}:${h.paragraph}`} onClick={()=>onOpenHit(h.bookId, h, highlight)}>
											<span className="dianji-result-text horosa-script-keep">{h.before ? '…' : ''}{splitByQueries(tidy(`${h.before}${h.match}${h.after}`), highlight).map((x, k)=>(x.hit ? <mark key={k}>{rareSafeText(x.text)}</mark> : <React.Fragment key={k}>{rareSafeText(x.text)}</React.Fragment>))}{h.after ? '…' : ''}</span>
											<span className="dianji-result-cite"><b className="horosa-script-keep" title={c.book}>{c.book}</b><span className="horosa-script-keep" title={c.where}>{c.where}</span>{c.who ? <span className="horosa-script-keep" title={c.who}>{c.who}</span> : null}{h.count > 1 ? <span>此段 {h.count} 处</span> : null}{h.inNote ? <em>注文</em> : null}{h.inHeading ? <em>篇名</em> : null}</span>
										</button>
									</li>
								);
							})}
						</ol>
					) : null}
					{opts.tab === 'text' && res && hits.length < (res.totalParas || 0) ? (
						<div className="dianji-more"><XQButton onClick={loadMore} loading={more}>再列 {Math.min(SEARCH_PAGE, res.totalParas - hits.length)} 段(已列 {hits.length} / {res.totalParas})</XQButton></div>
					) : null}
				</div>
				{showGraph ? (
					<div className={`dianji-graph-wrap${dock ? '' : ' is-float'}`} onKeyDown={(e)=>{ if(!dock && e.key === 'Escape' && !((e.nativeEvent && e.nativeEvent.isComposing) || e.keyCode === 229)){ e.stopPropagation(); closeGraph(); } }}>
						<DianJiGraph q={q} res={res} index={index} also={opts.also} alsoMax={ALSO_MAX} onlyBooks={opts.books} bookTitle={bookTitle} focusOnMount={!dock && focusGraph.current}
							sel={ui.graphSel} onSel={(v)=>patchUi({ graphSel: v })} textsErr={textsErr} onRetryTexts={()=>setTextsErr('')}
							onSearch={(w)=>{ keep.current.searchCarry = { q: `${w || ''}`.trim(), graphOpen: !!ui.graphOpen }; onSearch(w); }} onAlso={addAlso} onOnlyBook={(id)=>set({ books: [id] })}
							onOpenBook={(id, back)=>(onReadBook ? onReadBook(id, back) : onOpenBook(id))}
							onOpenPara={(at, back)=>onOpenHit(at.bookId, { chapter: at.chapter, paragraph: at.paragraph }, highlight, back)}
							onClose={dock ? null : closeGraph} />
					</div>
				) : null}
			</div>
		</div>
	);
}
