import React from 'react';
import { message } from 'antd';
import { XQButton, XQSearch, XQState } from '../xq-ui';
import { fetchDianjiCatalog, fetchDianjiAbout, dianjiErrorText } from '../../services/dianji';
import { loadDianjiState, saveDianjiState, listDianjiRecent, listDianjiMarks, setDianjiMark } from '../../utils/dianjiState';
import { readableUrl } from '../../utils/dianjiText';
import { ensureNeutralMatcher, containsNeutral } from '../../utils/scriptNeutralMatch';
import { createDeferredResizeObserver } from '../../utils/deferredResizeObserver';
import { revealInScroller } from '../../utils/revealInScroller';
import { takePendingDianjiOpen, DIANJI_OPEN_EVENT } from '../../utils/dianjiCiteLinks';
import { listDianjiNotes, subscribeDianjiNotes } from '../../utils/dianjiNotes';
import DianJiNotebook from './DianJiNotebook';
import DianJiReader from './DianJiReader';
import DianJiMine from './DianJiMine';
import DianJiShelf from './shelf/DianJiShelf';
import DianJiSearchView from './search/DianJiSearchView';
import { openExternalUrl } from '../../utils/aiAnalysisDesktop';
import { pushDianjiUndo, undoLastDianji } from '../../utils/dianjiUndo';

// 典籍(玄学古籍书库)主页。版式与「玄学史」同族(左栏 + 主区),识别元素是线装书封:
//   书架(书封卡片 / 书目表)+ 右侧一本书的详情 → 点进阅读器;全文检索、我的藏书、笔记(划线 / 批注 / 整段收藏)、出处与许可各一页。
// 样式在 dianjiTheme.less(经 app.less 全局加载,只用全站令牌);古籍文字一律加 horosa-script-keep(界面切繁体时不改原文)。

const NAV = [
	{ key: 'mine', label: '我的藏书' },
	{ key: 'marks', label: '笔记' },
	{ key: 'about', label: '出处与许可' },
];
// 来源 / 许可地址:照写全文(可选中复制),另给「在浏览器打开」(只认 http / https)
function SourceUrl({ label, url }){
	const u = `${url || ''}`;
	const ok = /^https?:\/\//i.test(u);
	return (
		<div className="dianji-source-url">
			<span>{label}{ok ? <button type="button" className="dianji-source-open" onClick={()=>openExternalUrl(u)} aria-label={`在浏览器打开${label}`}>在浏览器打开 ↗</button> : null}</span>
			<code>{readableUrl(u)}</code>
		</div>
	);
}

// 量自身宽度换版式(壳缩放下视口媒体查询量的是物理宽,不准);量不到(隐藏页签)时沿用上一次的值
function useWidth(ref){
	const [w, setW] = React.useState(0);
	React.useEffect(()=>{
		const el = ref.current;
		const ro = el ? createDeferredResizeObserver((entries)=>{ const cw = entries[0] && entries[0].contentRect ? entries[0].contentRect.width : 0; if(cw > 0){ setW(Math.round(cw)); } }) : null;
		if(!ro){ return undefined; }   // 没有观察器的环境:不分窄宽,按常规版式
		ro.observe(el);
		return ()=>ro.disconnect();
	}, [ref]);
	return w;
}

function Chip({ tone, children }){ return <span className={`dianji-chip${tone ? ` is-${tone}` : ''}`}>{children}</span>; }

// 题签拆括注的写法在书阁模块里(旧引用照旧可用)
export { coverTitle } from './shelf/shelfModel';

// 全文检索在 search/DianJiSearchView.js(分布即筛选 + 结果 + 关系图谱);出处行的写法从那里转出(旧引用照旧可用)
export { hitCitation } from './search/DianJiSearchView';

const ABOUT_THREE_COL_MIN = 760;   // 三列各约 240px(含间距)才放得下卡里的地址框与说明
function AboutView(){
	const [a, setA] = React.useState(null);
	const [err, setErr] = React.useState('');
	const load = React.useCallback(()=>{ setErr(''); fetchDianjiAbout().then(setA).catch((e)=>setErr(dianjiErrorText(e))); }, []);
	React.useEffect(()=>{ load(); }, [load]);
	// 每排三张卡,放不下三列就一张一行(不出现 2 + 1 的落单卡);按内容区自己的宽度判(壳缩放下媒体查询不准)
	const scrollRef = React.useRef(null);
	const w = useWidth(scrollRef);
	const oneCol = w > 0 && w < ABOUT_THREE_COL_MIN;
	return (
		<div className="dianji-main">
			<header className="dianji-head"><div><h1 className="dianji-h1">出处与许可</h1><div className="dianji-sub">这些书从哪来、可以怎么用</div></div></header>
			<div className="dianji-scroll dianji-about" ref={scrollRef}>
				{err ? <XQState status="error" title="没取到" error={err} onRetry={load} /> : null}
				{!a && !err ? <XQState status="loading" title="正在取出处说明…" /> : null}
				{a ? (
					// 宽窗口铺开:来源一排、用法一排,各排等高卡片随宽度自动分列(窄时一列);导语限行长好读
					<div className="dianji-about-wrap">
						<p className="dianji-about-lead">{a.statement}</p>
						<h2 className="dianji-about-h">数字文本的来源</h2>
						<div className={`dianji-about-grid${oneCol ? ' is-one' : ''}`}>
							{a.providers.map((p)=>(
								<section className="dianji-card dianji-about-card" key={p.key} aria-label={p.name}>
									<div className="dianji-about-card-head">
										<h3>{p.name}</h3>
										<Chip tone="gold">{p.books} 种</Chip>
									</div>
									<div className="dianji-chips"><Chip>{p.license}</Chip></div>
									<p>{p.note}</p>
									<SourceUrl label="地址" url={p.url} />
								</section>
							))}
						</div>
						<h2 className="dianji-about-h">怎么用这些文本</h2>
						<div className={`dianji-about-grid${oneCol ? ' is-one' : ''}`}>
							<section className="dianji-card dianji-about-card">
								<h3>许可:{a.license}(署名—相同方式共享)</h3>
								<p>可以复制、转载、改编这些数字文本,条件是写明来源,并让改编后的文本继续用同样的许可。每本书的来源地址在它的详情里。</p>
								<SourceUrl label="许可全文" url={a.licenseUrl} />
							</section>
							<section className="dianji-card dianji-about-card">
								<h3>关于阅读层</h3>
								<p>{a.readingLayerNote}</p>
							</section>
							<section className="dianji-card dianji-about-card">
								<h3>你自己加的书</h3>
								<p>只存在这台电脑上,不随软件分发,也不会上传。引用到 AI 分析时,只把你选的段落发给你自己配置的模型。</p>
							</section>
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}

// 阅读页的「返回」:回到打开这本书的那一页(书库 / 检索结果 / 我的藏书 / 笔记);检索词已清空时回书库
export function backView(reading, state){
	const from = reading && reading.from;
	if(from === 'search'){ return state && state.query ? 'search' : 'shelf'; }
	if(from === 'mine' || from === 'marks' || from === 'about'){ return from; }
	if(!from && reading && reading.mine){ return 'mine'; }
	return 'shelf';
}
export function backLabelOf(view, state){
	if(view === 'search'){ const q = `${(state && state.query) || ''}`; return `检索「${q.length > 6 ? `${q.slice(0, 6)}…` : q}」`; }
	return ({ mine: '我的藏书', marks: '笔记', about: '出处与许可' })[view] || '书库';
}

export default function DianJiMain(){
	const rootRef = React.useRef(null);
	const searchRef = React.useRef(null);
	const width = useWidth(rootRef);
	const [state, setState] = React.useState(loadDianjiState);
	const [catalog, setCatalog] = React.useState(null);
	const [err, setErr] = React.useState('');
	const [recent, setRecent] = React.useState(listDianjiRecent);
	const [marks, setMarks] = React.useState(listDianjiMarks);
	// 「笔记」旁的数 = 批注 + 整段收藏(与笔记页标题里的两个数同一口径;别处改了跟着变)
	const [noteTotal, setNoteTotal] = React.useState(()=>listDianjiNotes().length);
	React.useEffect(()=>subscribeDianjiNotes(()=>setNoteTotal(listDianjiNotes().length)), []);
	// 搜索框里的字:停在检索页时带回上次检索的词;停在书架上时空着(书架上的字是原地筛书,上回的检索词不该一打开就把书架筛掉)
	const [draft, setDraft] = React.useState(()=>(state.view === 'search' ? state.query : ''));
	const [reading, setReading] = React.useState(null);   // { book, chapter, mine, highlight }
	const keep = React.useRef({ shelfTop: 0, search: null });   // 进阅读页再回来要留住的:书架滚到哪、检索结果与位置
	const patch = React.useCallback((p)=>setState(saveDianjiState(p)), []);
	const railShown = state.view !== 'reader';
	// 左栏书架:下面还有门类没露出来时才给底边淡出(放得下就不淡出,末行不被切掉半行)
	const navRef = React.useRef(null);
	React.useEffect(()=>{
		const el = navRef.current;
		if(!el){ return undefined; }
		const sync = ()=>{ el.classList.toggle('is-more', el.scrollHeight - el.scrollTop - el.clientHeight > 1); };
		sync();
		el.addEventListener('scroll', sync, { passive: true });
		const ro = createDeferredResizeObserver(sync);
		if(ro){ ro.observe(el); }
		return ()=>{ el.removeEventListener('scroll', sync); if(ro){ ro.disconnect(); } };
	}, [catalog, railShown]);
	const load = React.useCallback(()=>{ setErr(''); fetchDianjiCatalog().then(setCatalog).catch((e)=>setErr(dianjiErrorText(e))); }, []);
	React.useEffect(()=>{ load(); ensureNeutralMatcher().catch(()=>{}); }, [load]);
	// ⌘Z 撤回最近一件删除 / 移出(不在输入框里时;输入框里的 ⌘Z 归输入框自己)
	React.useEffect(()=>{
		const onKey = (e)=>{
			const t = e.target;
			if(!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || `${e.key}`.toLowerCase() !== 'z'){ return; }
			if(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)){ return; }
			const root = rootRef.current;
			if(!root || root.offsetParent === null){ return; }   // 本页不在前台
			const r = undoLastDianji();
			if(!r){ return; }
			e.preventDefault();
			if(r.ok){ message.success(`已撤销:${r.label}放回去了`); }else{ message.error(`没能撤销${r.label}:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)`); }
		};
		window.addEventListener('keydown', onKey);
		return ()=>window.removeEventListener('keydown', onKey);
	}, []);
	// 「/」(不在输入框里时)或 ⌘F 聚焦搜索框;阅读页没有搜索框,两个键都留给阅读器(⌘F 是本卷查找)
	React.useEffect(()=>{
		const onKey = (e)=>{
			const t = e.target;
			const cmdF = (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && `${e.key}`.toLowerCase() === 'f';
			const slash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable));
			if(!cmdF && !slash){ return; }
			const root = rootRef.current;
			if(!root || root.offsetParent === null){ return; }   // 本页不在前台
			const el = root.querySelector('.dianji-searchbox input');
			if(!el){ return; }   // 阅读页里没有搜索框:「/」与 ⌘F 照常给阅读器(不吞掉)
			e.preventDefault();
			el.focus(); el.select();
		};
		window.addEventListener('keydown', onKey);
		return ()=>window.removeEventListener('keydown', onKey);
	}, []);
	// 打开一本书:记下从哪一页来的(返回回到那里,按钮写明去处 —— 不再按残留的检索词猜)
	const viewRef = React.useRef(state.view);
	viewRef.current = state.view;
	const draftRef = React.useRef(draft);
	draftRef.current = draft;
	const openBook = React.useCallback((book, chapter, opts)=>{
		const o = opts || {};
		const cur = viewRef.current;
		// 回来时焦点还给打开它的那个控件(封面 / 书目行 / 检索结果 / 我的藏书里那本):记下它的定位属性;
		// 调用方可以用 opts.back 直接写明回来落到哪(关系图谱的卡 → 那个节点;WebKit 点按钮不给按钮焦点,不能只看当时焦点在哪)
		if(cur !== 'reader' && typeof document !== 'undefined'){
			const a = document.activeElement;
			const hit = o.back || (a && a.getAttribute ? (a.getAttribute('data-dianji-hit') ? `[data-dianji-hit="${a.getAttribute('data-dianji-hit')}"]` : (a.getAttribute('data-dianji-book') ? `[data-dianji-book="${a.getAttribute('data-dianji-book')}"]` : '')) : '');
			keep.current.focusBack = { view: cur, sel: hit || `[data-dianji-book="${book}"]` };
			// 从书架开的书:书架上正生效的书名 / 作者筛选(搜索框里的字)记下,读完回书架时写回(滚动位置是在筛过的书架上量的)
			keep.current.shelfQuery = cur === 'shelf' ? draftRef.current : '';
		}
		setReading((r)=>({ book, chapter: chapter || 0, mine: !!o.mine, highlight: o.highlight || null, from: cur === 'reader' ? ((r && r.from) || 'shelf') : cur }));
		patch({ view: 'reader', ...(o.mine ? { mineBookId: book } : { bookId: book, chapter: chapter || 0, mineBookId: '' }) });
	}, [patch]);
	// 从 AI 分析的回答里点了引过的书名:落到引的那一段(典籍页第一次打开时取记下的那一处;已打开时收事件)
	React.useEffect(()=>{
		const go = ()=>{ const at = takePendingDianjiOpen(); if(at){ openBook(at.book, at.chapter, { mine: at.mine, highlight: Number.isInteger(at.paragraph) ? { paragraph: at.paragraph, queries: [], ...(at.text ? { text: at.text } : {}) } : null }); } };
		go();
		window.addEventListener(DIANJI_OPEN_EVENT, go);
		return ()=>window.removeEventListener(DIANJI_OPEN_EVENT, go);
	}, [openBook]);
	// 记住上次读到哪:重开页面时回到那本书(自己的藏书按「最近读过」里那一卷;藏书已删时阅读页如实说并可返回)
	React.useEffect(()=>{
		if(state.view !== 'reader' || reading){ return; }
		if(state.mineBookId){ const r = listDianjiRecent().find((x)=>x.mine && x.book === state.mineBookId); setReading({ book: state.mineBookId, chapter: r ? r.chapter : 0, mine: true, highlight: null, from: 'mine' }); }
		else if(state.bookId){ setReading({ book: state.bookId, chapter: state.chapter, mine: false, highlight: null, from: 'shelf' }); }
		else{ patch({ view: 'shelf' }); }
	}, [state.view, reading, state.bookId, state.mineBookId, state.chapter, patch]);
	const submitSearch = (v)=>{ const q = `${v || ''}`.trim(); setDraft(q); patch({ query: q, view: q ? 'search' : (state.view === 'search' ? 'shelf' : state.view) }); };
	// 书阁「正文里也有」那一句:去全文检索;点了某一本 = 检索页开出来就只看那一本
	const searchAll = (v, bookId)=>{ const q = `${v || ''}`.trim(); if(!q){ return; } keep.current.search = null; keep.current.searchCarry = bookId ? { q, books: [bookId] } : null; submitSearch(q); };
	const narrow = width > 0 && width < 980;
	// 去笔记 / 藏书 / 出处,或从别的页回书架:搜索框清空(留着上次的词会让人以为这一页被它筛过);回到检索页时框里写回那次的词。
	// 书架上换门类时留着:框里的字就是书架上正生效的书名 / 作者筛选(「已筛」条里写着,可去掉)
	// 从阅读页按「返回」回书架:写回开书前书架上的搜索词(从书架开的才有;点左栏门类回书架照旧清空)
	const go = (view, extra)=>{
		setReading(null);
		if(view === 'shelf' && state.view === 'reader' && !extra){ setDraft(keep.current.shelfQuery || ''); }
		else if(view !== 'search' && !(view === 'shelf' && state.view === 'shelf')){ setDraft(''); }
		patch({ view, ...(extra || {}) });
	};
	React.useEffect(()=>{ if(state.view === 'search'){ setDraft(state.query || ''); } }, [state.view, state.query]);
	// 从阅读页回来:焦点落回打开这本书的那个控件(找不到就落到这一页的标题),不掉到页面顶层(WCAG 2.4.3)
	const prevView = React.useRef(state.view);
	React.useEffect(()=>{
		const was = prevView.current;
		prevView.current = state.view;
		if(was !== 'reader' || state.view === 'reader'){ return undefined; }
		const fb = keep.current.focusBack;
		const id = setTimeout(()=>{
			const root = rootRef.current;
			if(!root){ return; }
			const el = (fb && fb.view === state.view && fb.sel && root.querySelector(fb.sel)) || root.querySelector('.dianji-h1');
			if(el && el.focus){
				if(el.classList && el.classList.contains('dianji-h1') && !el.hasAttribute('tabindex')){ el.setAttribute('tabindex', '-1'); }
				el.focus({ preventScroll: true });
				// 滚动位置已按离开时恢复;焦点那一条若不在看得见的地方(列表高度变了、来自图谱卡),再把它滚进来(只动它所在的那一栏)
				revealInScroller(el, root);
			}
		}, 60);
		return ()=>clearTimeout(id);
	}, [state.view]);   // eslint-disable-line react-hooks/exhaustive-deps
	const titleHit = React.useMemo(()=>{
		const q = draft.trim();
		if(!catalog || !q || q.length > 20 || state.view === 'shelf'){ return []; }   // 书架上不弹直达列表:书架本身原地筛
		return catalog.books.filter((b)=>containsNeutral(`${b.title} ${b.author || ''}`, q)).slice(0, 6);
	}, [catalog, draft, state.view]);

	let body = null;
	if(err){ body = <div className="dianji-main"><XQState status="error" title="书库没打开" error={err} onRetry={load} /></div>; }
	else if(!catalog){ body = <div className="dianji-main"><XQState status="loading" title="正在打开书库…" /></div>; }
	else if(state.view === 'reader' && reading){
		body = (
			<DianJiReader key={`${reading.mine ? 'm' : 'b'}:${reading.book}`} bookId={reading.book} mine={reading.mine} chapter={reading.chapter} highlight={reading.highlight} width={width}
				layer={state.layer} typo={state} showParaNo={state.showParaNo} showPages={state.showPages} sideTab={state.sideTab} zhupi={state.zhupi} meipi={state.meipi} citeFormat={state.citeFormat} entities={state.entities} sidePanel={state.sidePanel} paraActs={state.paraActs} paraHint={state.paraHint} catalogBook={catalog.books.find((b)=>b.id === reading.book) || null}
				onPrefs={patch} onBack={()=>go(backView(reading, state))} backLabel={backLabelOf(backView(reading, state), state)}
				onChapter={(idx, para, queries, noteId, text)=>{ setReading((r)=>({ ...r, chapter: idx, highlight: Number.isInteger(para) ? { paragraph: para, queries: Array.isArray(queries) ? queries : [], ...(noteId ? { noteId } : {}), ...(text ? { text } : {}) } : null })); if(!reading.mine){ patch({ chapter: idx }); } }}
				onRecent={()=>setRecent(listDianjiRecent())} marks={marks} onMarks={setMarks}
				onSearchAll={(q)=>submitSearch(q)} onOpenBook={(id)=>openBook(id, 0)} />
		);
	}
	else if(state.view === 'search'){ body = <DianJiSearchView key={state.query} catalog={catalog} state={state} keep={keep} narrow={narrow} width={width} onSearch={submitSearch} onOpenHit={(book, it, queries, back)=>openBook(book, it.chapter, { highlight: { paragraph: it.paragraph, queries }, back })} onOpenBook={(id)=>go('shelf', { bookId: id, category: '', panelOpen: true })} onReadBook={(id, back)=>openBook(id, 0, { back })} />; }
	else if(state.view === 'mine'){ body = <DianJiMine onOpen={(id)=>{ const r = listDianjiRecent().find((x)=>x.mine && x.book === id); openBook(id, r ? r.chapter : 0, { mine: true }); }} onOpenCite={(at)=>openBook(at.book, at.chapter, { mine: at.mine, highlight: Number.isInteger(at.paragraph) ? { paragraph: at.paragraph, queries: [], ...(at.text ? { text: at.text } : {}) } : null })} />; }
	else if(state.view === 'marks'){ body = <DianJiNotebook keep={keep} marks={marks} onOpenNote={(n)=>openBook(n.book, n.chapter, { mine: n.mine, highlight: { paragraph: n.anchor ? n.anchor.para : null, noteId: n.id, queries: [] } })} onOpenMark={(m)=>openBook(m.book, m.chapter, { mine: m.mine, highlight: { paragraph: m.paragraph, queries: [], text: m.text } })} onDropMark={(m)=>{
		const r = setDianjiMark(m, false);
		if(r.ok === false){ message.error('没能移出:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); return; }
		setMarks(r.list);
		const undo = pushDianjiUndo({ label: '移出的整段收藏', undo: ()=>{ const u = setDianjiMark(m, true); if(u.ok !== false){ setMarks(u.list); } return u.full ? { ok: false } : u; } });
		const key = `dianji-unmark-${m.book}-${m.chapter}-${m.paragraph}`;
		message.open({ key, type: 'success', duration: 8, content: <span>已移出整段收藏 <XQButton size="small" type="link" onClick={()=>{ undo(); message.destroy(key); }}>撤销(⌘Z)</XQButton></span> });
	}} />; }
	else if(state.view === 'about'){ body = <AboutView />; }
	else{ body = <DianJiShelf catalog={catalog} state={state} patch={patch} recent={recent} onRead={openBook} keep={keep} query={draft} onClearQuery={()=>setDraft('')} onSearchAll={searchAll} />; }

	const inReader = state.view === 'reader' && !!reading;
	return (
		<div className={`dianji-app${narrow ? ' is-narrow' : ''}${inReader ? ' is-reading' : ''}`} ref={rootRef} style={{ height: '100%', minHeight: 0 }}>
			{inReader ? null : (
				<nav className="dianji-rail" aria-label="典籍">
					<div className="dianji-searchbox">
						<XQSearch ref={searchRef} allowClear placeholder="搜书名或正文" title="搜书名、作者或正文(按 / 或 ⌘F 聚焦)" value={draft} onChange={(e)=>setDraft(e.target.value)} onSearch={submitSearch} aria-label="搜书名、作者或正文(⌘F)"
							onKeyDown={(e)=>{ if(e.key === 'Escape' && draft){ e.preventDefault(); e.stopPropagation(); setDraft(''); } }} />
						{!draft ? <kbd className="dianji-searchbox-kbd" aria-hidden="true">⌘F</kbd> : null}
						{draft.trim() && state.view === 'shelf' ? <p className="dianji-searchbox-tip"><kbd>↵</kbd> 搜正文 · <kbd>esc</kbd> 清空</p> : null}
						{titleHit.length && draft.trim() && state.view !== 'reader' ? (
							<ul className="dianji-suggest" aria-label="书名匹配">
								{titleHit.map((b)=><li key={b.id}><button type="button" className="horosa-script-keep" onClick={()=>{ setDraft(''); go('shelf', { bookId: b.id, category: '', panelOpen: true, query: '' }); }}><b>{b.title}</b><span>{b.author || '佚名'}</span></button></li>)}
							</ul>
						) : null}
					</div>
					{/* 书架(全部 + 各门类)一个滚动区;「我的」钉在栏底始终看得见,两组之间留出间距并隔一道细线(同系统文件管理器 / 邮件侧栏的分组) */}
					<div className="dianji-nav-scroll" ref={navRef}>
						<div className="dianji-nav-group">书架</div>
						<button type="button" className={`dianji-nav${state.view === 'shelf' && !state.category ? ' is-on' : ''}`} aria-current={state.view === 'shelf' && !state.category ? 'page' : undefined} onClick={()=>go('shelf', { category: '' })}><span>全部典籍</span><i>{catalog ? catalog.totals.books : ''}</i></button>
						{(catalog ? catalog.categories : []).map((c)=>(
							<button type="button" key={c.name} className={`dianji-nav${state.view === 'shelf' && state.category === c.name ? ' is-on' : ''}`} aria-current={state.view === 'shelf' && state.category === c.name ? 'page' : undefined} onClick={()=>go('shelf', { category: c.name })}><span>{c.name}</span><i>{c.count}</i></button>
						))}
					</div>
					<div className="dianji-nav-mine">
						<div className="dianji-nav-group">我的</div>
						{NAV.map((n)=>(
							<button type="button" key={n.key} className={`dianji-nav${state.view === n.key ? ' is-on' : ''}`} aria-current={state.view === n.key ? 'page' : undefined} onClick={()=>go(n.key)}><span>{n.label}</span>{n.key === 'marks' && (marks.length + noteTotal) ? <React.Fragment><i aria-hidden="true">{marks.length + noteTotal}</i><span className="dianji-sr-only">{`(${noteTotal} 条划线与批注、${marks.length} 段整段收藏)`}</span></React.Fragment> : null}</button>
						))}
					</div>
				</nav>
			)}
			<div className="dianji-stage">{body}</div>
		</div>
	);
}

