import React from 'react';
import { message } from 'antd';
import { XQButton, XQCheckbox, XQInput, XQSearch, XQSegmented, XQSelect, XQState } from '../xq-ui';
import { fetchDianjiCatalog, fetchDianjiBook, fetchDianjiAbout, searchDianji, dianjiErrorText } from '../../services/dianji';
import { loadDianjiState, saveDianjiState, listDianjiRecent, listDianjiMarks, setDianjiMark } from '../../utils/dianjiState';
import { readableUrl, charCountText, bookCharText, bookSizeText, COMPLETENESS_TONE, DIANJI_ERAS, eraOf, filterBooks, splitByQueries, dianjiReadingStatusText } from '../../utils/dianjiText';
import { ensureNeutralMatcher, containsNeutral } from '../../utils/scriptNeutralMatch';
import { createDeferredResizeObserver } from '../../utils/deferredResizeObserver';
import { takePendingDianjiOpen, DIANJI_OPEN_EVENT } from '../../utils/dianjiCiteLinks';
import { listDianjiNotes, subscribeDianjiNotes } from '../../utils/dianjiNotes';
import DianJiNotebook from './DianJiNotebook';
import DianJiReader from './DianJiReader';
import DianJiMine from './DianJiMine';
import DianJiFigurePack from './DianJiFigurePack';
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
const tidy = (t)=>`${t || ''}`.replace(/[\s\u3000]{2,}/g, ' ');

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

// 书封:一本书一张平放的线装书封面(横排)。左边线装订线,书名横排写在题签框里,括注(校本、别名)另起小字一行;
// 下面作者 · 时代、完整程度与字数卷数,底部一条篇幅细条(对数长度:千字 → 百万字)。是按钮(键盘可达),选中有描边与文字两重提示。
export function coverTitle(title){
	const full = `${title || ''}`.trim();
	const notes = [];
	const main = full.replace(/[(\uFF08]([^)\uFF09]*)[)\uFF09]/g, (m, x)=>{ if(x.trim()){ notes.push(x.trim()); } return ''; }).trim() || full;
	return { main, note: notes.join(';') };
}
// 双击间隔余量(macOS 缺省双击间隔约 0.5 秒;过了它再展开详情面板)
const DOUBLE_CLICK_GRACE_MS = 450;
function BookCover({ book, active, onPick, onOpen }){
	const t = coverTitle(book.title);
	const by = [book.dynasty, book.author].filter(Boolean).join(' · ') || '佚名';
	return (
		<button type="button" data-dianji-book={book.id} className={`dianji-cover horosa-script-keep${active ? ' is-on' : ''}`} aria-current={active ? 'true' : undefined} title={`${book.title} · ${by} · ${bookCharText(book)}`}
			aria-label={`${book.title},${book.author || '佚名'},${book.completenessLabel},${bookCharText(book)}`}
			// 鼠标:点一下选中看详情、双击开读;键盘:回车选中,已选中再按回车(或 ⌘↓ / ⌘O)开读(同系统文件管理器)
			onClick={(e)=>{ if(active && e.detail === 0){ onOpen(book.id); return; } onPick(book.id, e.detail); }} onDoubleClick={()=>onOpen(book.id)}
			onKeyDown={(e)=>{ if((e.metaKey || e.ctrlKey) && (e.key === 'ArrowDown' || `${e.key}`.toLowerCase() === 'o')){ e.preventDefault(); onOpen(book.id); } }}>
			<span className="dianji-cover-binding" aria-hidden="true" />
			<span className="dianji-cover-body">
				<span className="dianji-cover-slip"><b>{t.main}</b>{t.note ? <small>{t.note}</small> : null}</span>
				<span className="dianji-cover-by">{by}</span>
				<span className="dianji-cover-foot">
					{/* 完整的只写一行淡字;残本 / 片段 / 影印本这类要留意的才用彩色小签(一百多颗绿签会把真正要提醒的淹掉) */}
					{COMPLETENESS_TONE[book.completeness] === 'good' ? <span className="dianji-cover-state">{book.completenessLabel}</span> : <Chip tone={COMPLETENESS_TONE[book.completeness]}>{book.completenessLabel}</Chip>}
					<span className="dianji-cover-size">{bookSizeText(book)}</span>
				</span>
			</span>
		</button>
	);
}

function BookPanel({ book, detail, loading, error, recent, onRead, onRetry, onClose }){
	const continued = recent.find((r)=>!r.mine && r.book === book.id);
	return (
		<aside className="dianji-panel" aria-label={`《${book.title}》详情`}>
			<div className="dianji-panel-head">
				<h2 className="dianji-panel-title horosa-script-keep">{book.title}</h2>
				<XQButton size="small" className="dianji-panel-close" onClick={onClose} aria-label="收起详情">收起</XQButton>
			</div>
			<div className="dianji-panel-by horosa-script-keep">{[book.dynasty, book.author].filter(Boolean).join(' · ') || '佚名'}</div>
			<div className="dianji-chips">
				<Chip tone="gold">{book.category}</Chip>
				<Chip tone={COMPLETENESS_TONE[book.completeness]}>{book.completenessLabel}</Chip>
				<Chip>{bookCharText(book)}</Chip>
				<Chip>{book.chapterCount} {book.layout === 'scan' ? '册' : '卷'}</Chip>
			</div>
			<div className="dianji-panel-actions">
				<XQButton type="primary" onClick={()=>onRead(book.id, continued ? continued.chapter : 0)}>{continued ? `接着读 · ${continued.chapterTitle || `第 ${continued.chapter + 1} ${book.layout === 'scan' ? '册' : '卷'}`}` : '开始阅读'}</XQButton>
				{continued ? <XQButton onClick={()=>onRead(book.id, 0)}>从头读</XQButton> : null}
			</div>
			{loading ? <XQState status="loading" title="正在取这本书的资料…" layout="inline" /> : null}
			{error ? <XQState status="error" title="这本书的资料没取到" error={error} onRetry={onRetry} layout="inline" /> : null}
			{detail ? (
				<React.Fragment>
					<section className="dianji-panel-sec">
						<h3>这本书可靠吗</h3>
						<dl className="dianji-facts">
							<dt>完整程度</dt><dd>{detail.completenessLabel}{detail.missingFigureCount ? `;原书有 ${detail.missingFigureCount} 处图在来源里就缺` : ''}{detail.figureCount ? `;原书图 ${detail.figureCount} 幅(图版是可选数据,见下)` : ''}</dd>
							<dt>数字文本</dt><dd>{detail.source.name}{detail.source.retrieved ? `(${detail.source.retrieved} 取)` : ''} · {detail.source.license}</dd>
							{detail.edition ? <React.Fragment><dt>底本</dt><dd className="horosa-script-keep">{detail.edition}</dd></React.Fragment> : null}
							<dt>句读</dt><dd>{dianjiReadingStatusText(detail.readingStatus)}</dd>
						</dl>
						{detail.editionNote ? <p className="dianji-note horosa-script-keep">{detail.editionNote}</p> : null}
						{(detail.caveats || []).length ? <ul className="dianji-caveats horosa-script-keep">{detail.caveats.map((c, i)=><li key={i}>{c}</li>)}</ul> : null}
						<SourceUrl label="来源地址" url={detail.source.url} />
					</section>
					{detail.figureCount ? <DianJiFigurePack figureCount={detail.figureCount} /> : null}
					<section className="dianji-panel-sec">
						<h3>卷目</h3>
						<ol className="dianji-toc horosa-script-keep">
							{detail.chapters.map((c)=>(
								<li key={c.idx}><button type="button" onClick={()=>onRead(book.id, c.idx)}><span className="dianji-toc-title">{c.title}</span><span className="dianji-toc-n">{detail.layout === 'scan' ? `${((detail.scans || [])[c.idx] || {}).pages || 0} 页` : charCountText(c.charCount)}</span></button></li>
							))}
						</ol>
					</section>
				</React.Fragment>
			) : null}
		</aside>
	);
}

function Shelf({ catalog, state, patch, recent, onRead, keep }){
	const scrollRef = React.useRef(null);
	const firstRun = React.useRef(true);
	// 从阅读页回来:滚回原先的位置;之后换门类 / 换看法回到顶端
	React.useLayoutEffect(()=>{
		const el = scrollRef.current;
		if(!el){ return; }
		if(firstRun.current){ firstRun.current = false; el.scrollTop = keep.current.shelfTop || 0; return; }
		el.scrollTop = 0; keep.current.shelfTop = 0;
	}, [state.category, state.listMode, state.filterCompleteness, state.filterEra, state.filterProvider, keep]);
	const [detail, setDetail] = React.useState(null);
	const [dErr, setDErr] = React.useState('');
	const [dLoading, setDLoading] = React.useState(false);
	const picked = catalog.books.find((b)=>b.id === state.bookId) || null;
	const detailSeq = React.useRef(0);   // 连点几本书:只认最后点的那本的回包
	const loadDetail = React.useCallback((id)=>{
		const mySeq = (detailSeq.current += 1);
		if(!id){ setDetail(null); return; }
		setDLoading(true); setDErr('');
		fetchDianjiBook(id).then((d)=>{ if(mySeq !== detailSeq.current){ return; } setDetail(d); setDLoading(false); })
			.catch((e)=>{ if(mySeq !== detailSeq.current){ return; } setDetail(null); setDErr(dianjiErrorText(e)); setDLoading(false); });
	}, []);
	const pickedId = picked ? picked.id : '';
	React.useEffect(()=>{ if(state.panelOpen && pickedId){ loadDetail(pickedId); }else{ setDetail(null); } }, [state.panelOpen, pickedId, loadDetail]);
	// 先按门类,再按三项筛选(完整程度 / 时代 / 来源);筛选项只列这个门类里真有的,并写明各有几种
	const inCategory = state.category ? catalog.books.filter((b)=>b.category === state.category) : catalog.books;
	const filt = { completeness: state.filterCompleteness, era: state.filterEra, provider: state.filterProvider };
	const filtering = !!(filt.completeness || filt.era || filt.provider);
	const books = filterBooks(inCategory, filt);
	const groups = (state.category ? [{ name: state.category }] : catalog.categories).map((c)=>({ name: c.name, books: books.filter((b)=>b.category === c.name) })).filter((g)=>g.books.length);
	// 每一项筛选下拉里的计数按「其余已选筛选」过滤后再数(与检索页分面同一做法):先选了「残本」,时代下拉里就只数残本;
	// 此前只按门类数,选了之后可能「筛出 0 种」。数到 0 的档不列,眼下选着的那一档照样留着
	const countBy = (fn, except)=>filterBooks(inCategory, { ...filt, [except]: '' }).reduce((m, b)=>{ const k = fn(b); m[k] = (m[k] || 0) + 1; return m; }, {});
	const nComp = countBy((b)=>b.completeness, 'completeness'); const nEra = countBy((b)=>eraOf(b.dynasty), 'era'); const nProv = countBy((b)=>b.provider, 'provider');
	// 选了值之后框里写「筛选名:选中项」(只写选中项就看不出这是哪一项筛选);下拉里照旧写「选项(几种)」
	const compOptions = (catalog.completeness || []).filter((c)=>nComp[c.name] || c.name === filt.completeness).map((c)=>({ value: c.name, label: `${c.label}(${nComp[c.name] || 0})`, display: `完整程度:${c.label}` }));
	const eraOptions = DIANJI_ERAS.filter((e)=>nEra[e] || e === filt.era).map((e)=>({ value: e, label: `${e}(${nEra[e] || 0})`, display: `时代:${e}` }));
	const provOptions = (catalog.providers || []).filter((c)=>nProv[c.name] || c.name === filt.provider).map((c)=>({ value: c.name, label: `${c.label}(${nProv[c.name] || 0})`, display: `来源:${c.label}` }));
	const clearFilters = ()=>patch({ filterCompleteness: '', filterEra: '', filterProvider: '' });
	// 鼠标单击先只选中,详情面板稍后再展开:面板一展开书架变窄、卡片按列数重排,双击的第二下会落到别的书 / 面板上
	// (双击「三命通會」开成了「五行精紀」)。等过双击间隔再展开,第二下还在同一张卡上,onDoubleClick 开的就是它。
	// 面板已开着(不重排)或键盘回车(detail 0)照旧立即展开
	const panelTimer = React.useRef(0);
	React.useEffect(()=>()=>clearTimeout(panelTimer.current), []);
	const pick = (id, clicks)=>{
		clearTimeout(panelTimer.current);
		if(state.panelOpen || !clicks){ patch({ bookId: id, panelOpen: true }); return; }
		patch({ bookId: id });
		panelTimer.current = setTimeout(()=>patch({ panelOpen: true }), DOUBLE_CLICK_GRACE_MS);
	};
	// 从书架开一本书:读过的接着读到的那一卷(读到哪一段由阅读器按记下的位置落回)
	const openContinue = (id)=>{ clearTimeout(panelTimer.current); const r = recent.find((x)=>!x.mine && x.book === id); onRead(id, r ? r.chapter : 0); };
	const continued = recent.slice(0, 3);
	return (
		<div className={`dianji-shelf${state.panelOpen && picked ? ' has-panel' : ''}`}>
			<div className="dianji-main">
				<header className="dianji-head">
					<div>
						<h1 className="dianji-h1">{state.category || '全部典籍'}</h1>
						<div className="dianji-sub" title="键盘:选中一本(回车)后再按回车开读,或按 ⌘↓ / ⌘O">{books.length} 种 · {charCountText(books.reduce((n, b)=>n + b.charCount, 0))}{books.some((b)=>b.layout === 'scan') ? ` · 其中影印本 ${books.filter((b)=>b.layout === 'scan').length} 种` : ''}{' · 单击看来历,双击开读'}</div>
					</div>
					<XQSegmented name="dianji-listmode" aria-label="书架显示方式" value={state.listMode} options={[{ value: 'spines', label: '封面' }, { value: 'table', label: '书目' }]} onChange={(e)=>patch({ listMode: e.target.value })} />
				</header>
				<div className="dianji-filters" role="group" aria-label="筛选">
					<XQSelect size="small" allowClear placeholder="完整程度" value={filt.completeness || undefined} options={compOptions} optionLabelProp="display" onChange={(v)=>patch({ filterCompleteness: v || '' })} style={{ width: 196 }} dropdownMatchSelectWidth={false} aria-label="按完整程度筛选" />
					<XQSelect size="small" allowClear placeholder="时代" value={filt.era || undefined} options={eraOptions} optionLabelProp="display" onChange={(v)=>patch({ filterEra: v || '' })} style={{ width: 160 }} dropdownMatchSelectWidth={false} aria-label="按时代筛选" />
					<XQSelect size="small" allowClear placeholder="数字文本来源" value={filt.provider || undefined} options={provOptions} optionLabelProp="display" onChange={(v)=>patch({ filterProvider: v || '' })} style={{ width: 236 }} dropdownMatchSelectWidth={false} aria-label="按数字文本来源筛选" />
					{filtering ? <span className="dianji-filters-n" role="status">筛出 {books.length} 种(共 {inCategory.length} 种)</span> : null}
					{filtering ? <button type="button" className="dianji-link" onClick={clearFilters}>清空筛选</button> : null}
				</div>
				{continued.length ? (
					<div className="dianji-continue" role="group" aria-label="接着读">
						<span className="dianji-continue-label">接着读</span>
						{continued.map((r)=>(
							<button type="button" key={`${r.mine ? 'm' : 'b'}:${r.book}`} className="dianji-continue-item horosa-script-keep" onClick={()=>onRead(r.book, r.chapter, { mine: r.mine })}>
								<b>{r.title}</b><span>{r.chapterTitle || `第 ${r.chapter + 1} 卷`}</span>
							</button>
						))}
					</div>
				) : null}
				<div className="dianji-scroll" ref={scrollRef} onScroll={(e)=>{ keep.current.shelfTop = e.currentTarget.scrollTop; }}>
					{!books.length ? (
						<div className="dianji-empty">
							<p>{state.category ? `「${state.category}」里` : '书库里'}没有符合这几项筛选的书。</p>
							<ul><li><button type="button" className="dianji-link" onClick={clearFilters}>清空筛选</button></li></ul>
						</div>
					) : state.listMode === 'table' ? (
						<table className="dianji-table">
							<thead><tr><th className="is-nowrap">书名</th><th className="is-nowrap is-c-author">作者</th><th className="is-nowrap is-c-era">时代</th><th className="is-nowrap is-c-cat">门类</th><th className="is-nowrap is-c-comp">完整程度</th><th className="is-nowrap is-num is-c-chars">字数</th><th className="is-nowrap is-num is-c-vol">卷</th></tr></thead>
							{/* 鼠标点整行任一格选这本书、双击开读(在表体上统一接);键盘与读屏走书名格里的按钮 —— 行仍是表格行,读屏照样按表头念各列 */}
							<tbody onClick={(e)=>{ const tr = e.target.closest && e.target.closest('tr[data-book]'); if(tr){ pick(tr.getAttribute('data-book')); } }} onDoubleClick={(e)=>{ const tr = e.target.closest && e.target.closest('tr[data-book]'); if(tr){ openContinue(tr.getAttribute('data-book')); } }}>
								{books.map((b)=>(
									<tr key={b.id} data-book={b.id} className={picked && picked.id === b.id ? 'is-on' : ''} aria-selected={picked && picked.id === b.id ? true : undefined}>
										<td className="dianji-table-title horosa-script-keep" title={b.title}><button type="button" data-dianji-book={b.id} className="dianji-table-pick" aria-current={picked && picked.id === b.id ? 'true' : undefined}>{b.title}</button></td><td className="horosa-script-keep" title={b.author || '佚名'}>{b.author || '佚名'}</td><td className="is-c-era horosa-script-keep" title={b.dynasty || '时代不详'}>{b.dynasty || <span className="dianji-cell-none" aria-label="时代不详">—</span>}</td><td>{b.category}</td>
										<td>{b.completenessLabel}</td><td className="is-num">{bookCharText(b)}</td><td className="is-num is-c-vol">{b.chapterCount}</td>
									</tr>
								))}
							</tbody>
						</table>
					) : groups.map((g)=>(
						<section className="dianji-row" key={g.name} aria-label={`${g.name} ${g.books.length} 种`}>
							<h2 className="dianji-row-title"><span>{g.name}</span><i>{g.books.length} 种</i></h2>
							<div className="dianji-covers">{g.books.map((b)=><BookCover key={b.id} book={b} active={!!picked && picked.id === b.id} onPick={pick} onOpen={openContinue} />)}</div>
						</section>
					))}
				</div>
			</div>
			{state.panelOpen && picked ? <BookPanel book={picked} detail={detail && picked && detail.id === picked.id ? detail : null} loading={dLoading} error={dErr} recent={recent} onRead={onRead} onRetry={()=>picked && loadDetail(picked.id)} onClose={()=>{ const id = picked.id; patch({ panelOpen: false }); setTimeout(()=>{ const el = document.querySelector(`.dianji-app [data-dianji-book="${id}"]`); if(el && el.focus){ el.focus({ preventScroll: true }); } }, 0); }} /> : null}
		</div>
	);
}

// 全文检索(版式参照通行的古籍检索平台:结果一条一行「摘录 + 出处」,右侧分组筛选带计数,原文 / 书目两页签):
// - 筛选三组(门类 / 时代 / 书)可多选,每组的数按「另两组的勾选已生效」算 —— 勾了以后数字仍可信;
// - 排序:相关度(命中在篇名里、段落短、一段多处的在前)/ 按年代 / 按书序;
// - 只搜正文(不搜小注与注文)· 只搜原字(不自动带上简繁另一种写法);
// - 一次列 60 处,「再列 60 处」接着往下;从阅读页回来结果、勾选与滚动位置原样还在。
const SEARCH_PAGE = 60;
const SEARCH_SORTS = [{ value: 'relevance', label: '相关度' }, { value: 'era', label: '按年代' }, { value: 'book', label: '按书序' }];
const BOOK_FACET_SHOW = 8;

function FacetGroup({ title, items, selected, onToggle, findable }){
	const [word, setWord] = React.useState('');
	const [all, setAll] = React.useState(false);
	const sel = new Set(selected);
	// 勾着的项即使这次没有命中也列出(数为 0),好取消
	const merged = items.slice();
	selected.forEach((k)=>{ if(!merged.some((x)=>x.key === k)){ merged.push({ key: k, label: k, count: 0 }); } });
	const shown = merged.filter((x)=>!word.trim() || x.label.indexOf(word.trim()) >= 0);
	const list = findable && !all && !word.trim() ? shown.slice(0, BOOK_FACET_SHOW) : shown;
	return (
		<section className="dianji-facet" aria-label={title}>
			<h3>{title}{selected.length ? <button type="button" className="dianji-link" onClick={()=>selected.forEach((k)=>onToggle(k))}>清除</button> : null}</h3>
			{findable && merged.length > BOOK_FACET_SHOW ? <XQInput size="small" allowClear value={word} onChange={(e)=>setWord(e.target.value)} placeholder={`在 ${merged.length} 本里找`} aria-label={`在${title}里找`} /> : null}
			<ul>
				{list.map((x)=>(
					<li key={x.key}>
						<XQCheckbox className={`dianji-facet-item${sel.has(x.key) ? ' is-on' : ''}`} checked={sel.has(x.key)} onChange={()=>onToggle(x.key)}>
							<span className={`dianji-facet-label${findable ? ' horosa-script-keep' : ''}`}>{x.label}</span>
							<i>{x.count}</i>
						</XQCheckbox>
					</li>
				))}
			</ul>
			{findable && !word.trim() && shown.length > BOOK_FACET_SHOW ? <button type="button" className="dianji-link" onClick={()=>setAll((v)=>!v)}>{all ? '收起' : `其余 ${shown.length - BOOK_FACET_SHOW} 本`}</button> : null}
		</section>
	);
}

// 一条命中的出处行:《书》卷 · 篇 · 原书页 · 〔时代〕作者
export function hitCitation(h){
	const where = [h.chapterTitle, h.head, h.page ? `原书 ${h.page}` : ''].filter(Boolean).join(' · ');
	const who = [h.dynasty ? `〔${h.dynasty}〕` : '', h.author || ''].join('');
	return { book: `《${h.bookTitle}》`, where, who };
}

function SearchView({ catalog, state, patch, onOpenHit, onOpenBook, keep, narrow }){
	const q = state.query.trim();
	const saved = keep.current.search && keep.current.search.q === q ? keep.current.search : null;
	const [opts, setOpts] = React.useState(()=>(saved ? saved.opts : { tab: 'text', sort: 'relevance', bodyOnly: false, exact: false, categories: state.searchCategory ? [state.searchCategory] : [], eras: [], books: [] }));
	const [res, setRes] = React.useState(saved ? saved.res : null);
	const [hits, setHits] = React.useState(saved ? saved.hits : []);
	const [busy, setBusy] = React.useState(false);
	const [more, setMore] = React.useState(false);
	const [err, setErr] = React.useState('');
	const [facetsOpen, setFacetsOpen] = React.useState(false);
	const searchSeq = React.useRef(0);
	const scrollRef = React.useRef(null);
	const skipFirst = React.useRef(!!saved);
	const key = JSON.stringify([q, opts.sort, opts.bodyOnly, opts.exact, opts.categories, opts.eras, opts.books]);
	React.useLayoutEffect(()=>{ if(saved && saved.top && scrollRef.current){ scrollRef.current.scrollTop = saved.top; } }, []);   // eslint-disable-line react-hooks/exhaustive-deps
	const req = (offset)=>({ q, sort: opts.sort, bodyOnly: opts.bodyOnly, exact: opts.exact, categories: opts.categories, eras: opts.eras, books: opts.books, offset, limit: SEARCH_PAGE, perBook: 1 });
	const run = React.useCallback(()=>{
		if(!q){ setRes(null); setHits([]); setErr(''); return; }
		const mySeq = (searchSeq.current += 1);
		setBusy(true); setErr('');
		searchDianji(req(0)).then((r)=>{
			if(mySeq !== searchSeq.current){ return; }
			setRes(r); setHits(r.hits || []); setBusy(false);
			keep.current.search = { q, opts, res: r, hits: r.hits || [], top: 0 };
			if(scrollRef.current){ scrollRef.current.scrollTop = 0; }
		}).catch((e)=>{ if(mySeq !== searchSeq.current){ return; } setRes(null); setHits([]); setErr(dianjiErrorText(e)); setBusy(false); });
	}, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
	React.useEffect(()=>{ if(skipFirst.current){ skipFirst.current = false; return; } run(); }, [run]);
	const loadMore = ()=>{
		const mySeq = searchSeq.current;
		setMore(true);
		searchDianji(req(hits.length)).then((r)=>{
			if(mySeq !== searchSeq.current){ return; }
			const next = hits.concat(r.hits || []);
			setHits(next); setMore(false);
			keep.current.search = { ...(keep.current.search || {}), hits: next };
		}).catch((e)=>{ if(mySeq !== searchSeq.current){ return; } setMore(false); message.error(dianjiErrorText(e)); });
	};
	const set = (p)=>setOpts((o)=>({ ...o, ...p }));
	const toggle = (field, k)=>setOpts((o)=>{ const cur = o[field]; return { ...o, [field]: cur.indexOf(k) >= 0 ? cur.filter((x)=>x !== k) : cur.concat([k]) }; });
	const f = (res && res.facets) || { category: [], era: [], book: [] };
	const nFilters = opts.categories.length + opts.eras.length + opts.books.length;
	const titleHits = (res && res.titleHits) || [];
	const alsoWords = res && res.queries && res.queries.length > 1 ? res.queries.slice(1) : [];
	const facets = (
		<aside className={`dianji-facets${narrow ? ' is-float' : ''}`} aria-label="筛选">
			{nFilters ? <div className="dianji-facets-head"><span>已选 {nFilters} 项</span><button type="button" className="dianji-link" onClick={()=>set({ categories: [], eras: [], books: [] })}>全部清除</button></div> : null}
			<FacetGroup title="门类" items={f.category.map((x)=>({ key: x.name, label: x.name, count: x.count }))} selected={opts.categories} onToggle={(k)=>toggle('categories', k)} />
			<FacetGroup title="时代" items={f.era.map((x)=>({ key: x.name, label: x.name, count: x.count }))} selected={opts.eras} onToggle={(k)=>toggle('eras', k)} />
			<FacetGroup title="书" findable items={f.book.map((x)=>({ key: x.id, label: x.title, count: x.count }))} selected={opts.books} onToggle={(k)=>toggle('books', k)} />
		</aside>
	);
	return (
		<div className="dianji-main dianji-search">
			<header className="dianji-head dianji-search-head">
				<div>
					<h1 className="dianji-h1">{q ? <React.Fragment>「<span className="horosa-script-keep">{q}</span>」</React.Fragment> : '全文检索'}</h1>
					<div className="dianji-sub" role="status">
						{!q ? '在左上角的搜索框里输入要找的词句' : busy && !res ? '正在找…' : res ? `${res.totalParas || 0} 段 · ${res.totalHits} 处 · ${res.bookHits} 本书 · 用时 ${res.elapsedMs} 毫秒${alsoWords.length ? ` · 同时按 ${alsoWords.map((x)=>`「${x}」`).join(' ')} 找` : ''}` : ''}
					</div>
				</div>
				<XQSegmented name="dianji-search-tab" aria-label="检索结果:原文 / 书目" value={opts.tab} options={[{ value: 'text', label: `原文${res ? ` ${res.totalParas || 0}` : ''}` }, { value: 'books', label: `书目${res ? ` ${titleHits.length}` : ''}` }]} onChange={(e)=>set({ tab: e.target.value })} />
			</header>
			{opts.tab === 'text' ? (
				<div className="dianji-search-tools" role="group" aria-label="检索选项">
					<span className="dianji-search-sort"><span className="is-nowrap">排序</span><XQSegmented name="dianji-search-sort" aria-label="排序" value={opts.sort} options={SEARCH_SORTS} onChange={(e)=>set({ sort: e.target.value })} /></span>
					<XQCheckbox className="dianji-check" checked={opts.bodyOnly} onChange={(e)=>set({ bodyOnly: e.target.checked })}>只搜正文(不搜小注)</XQCheckbox>
					<XQCheckbox className="dianji-check" checked={opts.exact} onChange={(e)=>set({ exact: e.target.checked })}>只搜原字(不带简繁另一种写法)</XQCheckbox>
					{narrow ? <XQButton size="small" aria-expanded={facetsOpen} onClick={()=>setFacetsOpen((v)=>!v)}>筛选{nFilters ? ` · ${nFilters}` : ''}</XQButton> : null}
				</div>
			) : null}
			<div className="dianji-search-body">
				<div className="dianji-scroll" ref={scrollRef} onScroll={(e)=>{ if(keep.current.search){ keep.current.search.top = e.currentTarget.scrollTop; } }}>
					{err ? <XQState status="error" title="没找成" error={err} onRetry={run} /> : null}
					{busy && res ? <div className="dianji-search-busy" role="status">正在更新结果…</div> : null}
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
							<p>{nFilters ? '在勾选的范围里' : '全库'}没有「{q}」。</p>
							<ul>
								{nFilters ? <li><button type="button" className="dianji-link" onClick={()=>set({ categories: [], eras: [], books: [] })}>去掉筛选,在全库里找</button></li> : null}
								{opts.exact ? <li><button type="button" className="dianji-link" onClick={()=>set({ exact: false })}>连同简繁另一种写法一起找</button></li> : null}
								{opts.bodyOnly ? <li><button type="button" className="dianji-link" onClick={()=>set({ bodyOnly: false })}>连小注一起找</button></li> : null}
								<li>换一种写法试试(异体字、别称);两三个字的词比整句更容易找到。</li>
							</ul>
						</div>
					) : null}
					{opts.tab === 'text' ? (
						<ol className="dianji-results">
							{hits.map((h, i)=>{
								const c = hitCitation(h);
								return (
									<li key={`${h.bookId}:${h.chapter}:${h.paragraph}:${i}`}>
										<button type="button" className="dianji-result" data-dianji-book={h.bookId} data-dianji-hit={`${h.bookId}:${h.chapter}:${h.paragraph}`} onClick={()=>onOpenHit(h.bookId, h, res.queries)}>
											<span className="dianji-result-text horosa-script-keep">{h.before ? '…' : ''}{splitByQueries(tidy(`${h.before}${h.match}${h.after}`), res.queries).map((x, k)=>(x.hit ? <mark key={k}>{x.text}</mark> : <React.Fragment key={k}>{x.text}</React.Fragment>))}{h.after ? '…' : ''}</span>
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
				{opts.tab === 'text' && res && res.totalHits && (!narrow || facetsOpen) ? facets : null}
			</div>
		</div>
	);
}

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
	const [draft, setDraft] = React.useState(state.query);
	const [reading, setReading] = React.useState(null);   // { book, chapter, mine, highlight }
	const keep = React.useRef({ shelfTop: 0, search: null });   // 进阅读页再回来要留住的:书架滚到哪、检索结果与位置
	const patch = React.useCallback((p)=>setState(saveDianjiState(p)), []);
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
	// 「/」聚焦搜索框(不在输入框里时)
	React.useEffect(()=>{
		const onKey = (e)=>{
			const t = e.target;
			if(e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))){ return; }
			const root = rootRef.current;
			if(!root || root.offsetParent === null){ return; }   // 本页不在前台
			const el = root.querySelector('.dianji-searchbox input');
			if(!el){ return; }   // 阅读页里没有搜索框:「/」照常给正文(不吞掉)
			e.preventDefault();
			el.focus(); el.select();
		};
		window.addEventListener('keydown', onKey);
		return ()=>window.removeEventListener('keydown', onKey);
	}, []);
	// 打开一本书:记下从哪一页来的(返回回到那里,按钮写明去处 —— 不再按残留的检索词猜)
	const viewRef = React.useRef(state.view);
	viewRef.current = state.view;
	const openBook = React.useCallback((book, chapter, opts)=>{
		const o = opts || {};
		const cur = viewRef.current;
		// 回来时焦点还给打开它的那个控件(封面 / 书目行 / 检索结果 / 我的藏书里那本):记下它的定位属性
		if(cur !== 'reader' && typeof document !== 'undefined'){
			const a = document.activeElement;
			const hit = a && a.getAttribute ? (a.getAttribute('data-dianji-hit') ? `[data-dianji-hit="${a.getAttribute('data-dianji-hit')}"]` : (a.getAttribute('data-dianji-book') ? `[data-dianji-book="${a.getAttribute('data-dianji-book')}"]` : '')) : '';
			keep.current.focusBack = { view: cur, sel: hit || `[data-dianji-book="${book}"]` };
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
	const narrow = width > 0 && width < 980;
	// 去书架 / 笔记 / 藏书 / 出处:搜索框清空(留着上次的词会让人以为这一页被它筛过);回到检索页时框里写回那次的词
	const go = (view, extra)=>{ setReading(null); if(view !== 'search'){ setDraft(''); } patch({ view, ...(extra || {}) }); };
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
			if(el && el.focus){ if(el.classList && el.classList.contains('dianji-h1') && !el.hasAttribute('tabindex')){ el.setAttribute('tabindex', '-1'); } el.focus({ preventScroll: true }); }
		}, 60);
		return ()=>clearTimeout(id);
	}, [state.view]);   // eslint-disable-line react-hooks/exhaustive-deps
	const titleHit = React.useMemo(()=>{
		const q = draft.trim();
		if(!catalog || !q || q.length > 20){ return []; }
		return catalog.books.filter((b)=>containsNeutral(`${b.title} ${b.author || ''}`, q)).slice(0, 6);
	}, [catalog, draft]);

	let body = null;
	if(err){ body = <div className="dianji-main"><XQState status="error" title="书库没打开" error={err} onRetry={load} /></div>; }
	else if(!catalog){ body = <div className="dianji-main"><XQState status="loading" title="正在打开书库…" /></div>; }
	else if(state.view === 'reader' && reading){
		body = (
			<DianJiReader key={`${reading.mine ? 'm' : 'b'}:${reading.book}`} bookId={reading.book} mine={reading.mine} chapter={reading.chapter} highlight={reading.highlight} width={width}
				layer={state.layer} typo={state} showParaNo={state.showParaNo} showPages={state.showPages} sideTab={state.sideTab} zhupi={state.zhupi} citeFormat={state.citeFormat} entities={state.entities} sidePanel={state.sidePanel} paraActs={state.paraActs} paraHint={state.paraHint} catalogBook={catalog.books.find((b)=>b.id === reading.book) || null}
				onPrefs={patch} onBack={()=>go(backView(reading, state))} backLabel={backLabelOf(backView(reading, state), state)}
				onChapter={(idx, para, queries, noteId, text)=>{ setReading((r)=>({ ...r, chapter: idx, highlight: Number.isInteger(para) ? { paragraph: para, queries: Array.isArray(queries) ? queries : [], ...(noteId ? { noteId } : {}), ...(text ? { text } : {}) } : null })); if(!reading.mine){ patch({ chapter: idx }); } }}
				onRecent={()=>setRecent(listDianjiRecent())} marks={marks} onMarks={setMarks}
				onSearchAll={(q)=>submitSearch(q)} onOpenBook={(id)=>openBook(id, 0)} />
		);
	}
	else if(state.view === 'search'){ body = <SearchView key={state.query} catalog={catalog} state={state} patch={patch} keep={keep} narrow={narrow} onOpenHit={(book, it, queries)=>openBook(book, it.chapter, { highlight: { paragraph: it.paragraph, queries } })} onOpenBook={(id)=>go('shelf', { bookId: id, category: '', panelOpen: true })} />; }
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
	else{ body = <Shelf catalog={catalog} state={state} patch={patch} recent={recent} onRead={openBook} keep={keep} />; }

	const inReader = state.view === 'reader' && !!reading;
	return (
		<div className={`dianji-app${narrow ? ' is-narrow' : ''}${inReader ? ' is-reading' : ''}`} ref={rootRef} style={{ height: '100%', minHeight: 0 }}>
			{inReader ? null : (
				<nav className="dianji-rail" aria-label="典籍">
					<div className="dianji-searchbox">
						<XQSearch ref={searchRef} allowClear placeholder="搜书名或正文" title="搜书名、作者或正文(按 / 聚焦)" value={draft} onChange={(e)=>setDraft(e.target.value)} onSearch={submitSearch} aria-label="搜书名、作者或正文" />
						{titleHit.length && draft.trim() && state.view !== 'reader' ? (
							<ul className="dianji-suggest" aria-label="书名匹配">
								{titleHit.map((b)=><li key={b.id}><button type="button" className="horosa-script-keep" onClick={()=>{ setDraft(''); go('shelf', { bookId: b.id, category: '', panelOpen: true, query: '' }); }}><b>{b.title}</b><span>{b.author || '佚名'}</span></button></li>)}
							</ul>
						) : null}
					</div>
					{/* 书架(全部 + 各门类)一个滚动区;「我的」钉在栏底始终看得见,两组之间留出间距并隔一道细线(同系统文件管理器 / 邮件侧栏的分组) */}
					<div className="dianji-nav-scroll">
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

