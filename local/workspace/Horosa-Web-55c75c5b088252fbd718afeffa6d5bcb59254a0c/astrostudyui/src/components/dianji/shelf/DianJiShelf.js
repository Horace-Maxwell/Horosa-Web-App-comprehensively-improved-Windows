import React from 'react';
import { message } from 'antd';
import { XQButton, XQSegmented, XQSelect, XQState } from '../../xq-ui';
import { fetchDianjiBook, searchDianji, dianjiErrorText } from '../../../services/dianji';
import { readableUrl, charCountText, bookCharText, bookSizeText, DIANJI_ERAS, eraOf, filterBooks, dianjiReadingStatusText } from '../../../utils/dianjiText';
import { revealInScroller } from '../../../utils/revealInScroller';
import { createDeferredResizeObserver } from '../../../utils/deferredResizeObserver';
import { openExternalUrl } from '../../../utils/aiAnalysisDesktop';
import { copyTextSmart } from '../../../utils/clipboardText';
import DianJiFigurePack from '../DianJiFigurePack';
import { coverTitle, byLine, dynastyShort, matchesTitleQuery, splitTitleHit, sortShelfBooks, COMPLETENESS_ICON, completenessTone, readingShort, urlSegments, hiddenTableCols } from './shelfModel';

// 书阁(典籍页的书架):左栏之外的整块 —— 页眉(标题 · 概要 · 封面 / 书目)、筛选行(完整程度摊成带种数的小签,时代 / 来源是轻下拉)、
// 「已筛」条、接着读、书封墙或书目表,右侧一本书的来历。样式在 dianjiShelf.less(只用全站令牌,亮暗随主题)。
// 左栏搜索框里打的字(书名 / 作者)在这里原地筛,繁简都认、命中字标亮;正文里的命中只给一句「正文里也有 N 本 · N 段」和去全文检索的入口。
// 古籍文字一律加 horosa-script-keep(界面切繁体时不改原文)。

const ICONS = {
	tick: <path d="M3.5 8.5l3 3 6-7" />,
	half: <React.Fragment><circle cx="8" cy="8" r="5.3" /><path d="M8 2.7a5.3 5.3 0 0 1 0 10.6z" fill="currentColor" stroke="none" /></React.Fragment>,
	frag: <path d="M3 5h10M3 8h5.5M3 11h8" />,
	scan: <React.Fragment><path d="M3 6V3h3M10 3h3v3M13 10v3h-3M6 13H3v-3" /><circle cx="8" cy="8" r="1.6" /></React.Fragment>,
	stack: <React.Fragment><rect x="2.8" y="5.2" width="8" height="8" rx="1" /><path d="M5.6 2.8h7.6v7.6" /></React.Fragment>,
	close: <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />,
	book: <React.Fragment><path d="M2.5 3.5h3.8A1.7 1.7 0 0 1 8 5.2v8a1.5 1.5 0 0 0-1.5-1.5h-4z" /><path d="M13.5 3.5H9.7A1.7 1.7 0 0 0 8 5.2v8a1.5 1.5 0 0 1 1.5-1.5h4z" /></React.Fragment>,
	copy: <React.Fragment><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.2" /><path d="M3 10.5V4a1 1 0 0 1 1-1h6.5" /></React.Fragment>,
	ext: <path d="M9 3h4v4M13 3L7.5 8.5M11.5 9.5V13H3V4.5h3.5" />,
	search: <React.Fragment><circle cx="7" cy="7" r="4.2" /><path d="M10.2 10.2L13.5 13.5" /></React.Fragment>,
	enter: <path d="M12.5 3.5v5a1.5 1.5 0 0 1-1.5 1.5H4M6.5 7.5L4 10l2.5 2.5" />,
	sort: <path d="M5.5 6.5L8 4l2.5 2.5M5.5 9.5L8 12l2.5-2.5" />,
	sortAsc: <path d="M8 12.5V3.5M4.5 7L8 3.5 11.5 7" />,
	sortDesc: <path d="M8 3.5v9M4.5 9L8 12.5 11.5 9" />,
	chevr: <path d="M6 3.5L10.5 8 6 12.5" />,
};
function Ic({ n, size = 14 }){
	return <svg className={`dianji-ic is-${n}`} width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{ICONS[n]}</svg>;
}
function Chip({ tone, children }){ return <span className={`dianji-chip${tone ? ` is-${tone}` : ''}`}>{children}</span>; }
// 完整程度:完整的只写一行淡字(一百多颗签会把真正要提醒的淹掉);残本 / 片段 / 影印本 / 辑录本用「形 + 字」小签,不只靠颜色
function CompState({ book, chip }){
	const tone = completenessTone(book.completeness);
	const ic = <Ic n={COMPLETENESS_ICON[book.completeness] || 'stack'} size={13} />;
	if(tone === 'good' && !chip){ return <span className="dianji-cover-state">{ic}{book.completenessLabel}</span>; }
	return <span className={`dianji-chip is-${tone}`}>{ic}{book.completenessLabel}</span>;
}
// 书名 / 作者里标出检索词命中的那几个字
function Hl({ text, q }){
	if(!q){ return text; }
	return splitTitleHit(text, q).map((x, i)=>(x.hit ? <mark key={i} className="dianji-hit">{x.text}</mark> : <React.Fragment key={i}>{x.text}</React.Fragment>));
}

// 书封:一本书一张平放的线装书封面 —— 题签 / 作者朝代 / 底行(完整程度 · 字数卷数)三层左缘对齐,右边四眼订线。
// 是按钮(键盘可达);选中有描边、光圈与 aria-current 三重提示。
// 双击间隔余量(macOS 缺省双击间隔约 0.5 秒;过了它再展开详情面板)
const DOUBLE_CLICK_GRACE_MS = 450;
function BookCover({ book, active, q, onPick, onOpen }){
	const t = coverTitle(book.title); const dn = dynastyShort(book.dynasty);
	return (
		<button type="button" data-dianji-book={book.id} className={`dianji-cover horosa-script-keep${active ? ' is-on' : ''}`} aria-current={active ? 'true' : undefined} title={`${book.title} · ${byLine(book, true)} · ${bookCharText(book)}`}
			aria-label={`${book.title},${book.author || '佚名'},${book.completenessLabel},${bookCharText(book)}`}
			// 鼠标:点一下选中看详情、双击开读;键盘:回车选中,已选中再按回车(或 ⌘↓ / ⌘O)开读(同系统文件管理器)
			onClick={(e)=>{ if(active && e.detail === 0){ onOpen(book.id); return; } onPick(book.id, e.detail); }} onDoubleClick={()=>onOpen(book.id)}
			onKeyDown={(e)=>{ if((e.metaKey || e.ctrlKey) && (e.key === 'ArrowDown' || `${e.key}`.toLowerCase() === 'o')){ e.preventDefault(); onOpen(book.id); } }}>
			<span className="dianji-cover-body">
				<span className="dianji-cover-slip"><b><Hl text={t.main} q={q} /></b>{t.note ? <small>{t.note}</small> : null}</span>
				{/* 朝代 · 作者:标亮只标作者(原地筛只比书名与作者,朝代里碰巧有同字不标) */}
				<span className="dianji-cover-by">{dn ? `${dn}${book.author ? ' · ' : ''}` : ''}{book.author ? <Hl text={book.author} q={q} /> : (dn ? '' : '佚名')}</span>
				<span className="dianji-cover-foot"><CompState book={book} /><span className="dianji-cover-size">{bookSizeText(book)}</span></span>
			</span>
			<span className="dianji-cover-binding" aria-hidden="true"><i /><i /><i /><i /></span>
		</button>
	);
}

// 来历顶上的书封缩略:题签竖题(一列至多六字,长书名分两三列),右边订线。只是装饰,读屏跳过
function ThumbCover({ title }){
	const n = Array.from(coverTitle(title).main).length;
	const cols = n <= 6 ? 1 : n <= 12 ? 2 : 3;
	return (
		<span className="dianji-thumb" aria-hidden="true" style={{ '--thumb-cols': cols, '--thumb-per': Math.max(2, Math.ceil(n / cols)) }}>
			<span className="dianji-thumb-slip">{coverTitle(title).main}</span>
			<span className="dianji-thumb-bind"><i /><i /><i /><i /></span>
		</span>
	);
}
// 可靠性小表每行行首的记号:好 = 圈中打勾、要留意 = 实底「!」、说明 = 圈中「i」;要留意的另给读屏一句
function Mark({ tone }){
	if(tone === 'good'){ return <span className="dianji-mk is-good" aria-hidden="true"><Ic n="tick" size={11} /></span>; }
	if(tone === 'warn'){ return <React.Fragment><span className="dianji-mk is-warn" aria-hidden="true">!</span><span className="dianji-sr-only">需留意:</span></React.Fragment>; }
	if(tone === 'info'){ return <span className="dianji-mk is-info" aria-hidden="true">i</span>; }
	return <span className="dianji-mk is-none" aria-hidden="true" />;
}
function Url({ url }){
	return urlSegments(readableUrl(url)).map((s, i)=>(
		<React.Fragment key={i}>{s.keep ? <span className="dianji-url-seg">{s.text}</span> : s.text}<wbr /></React.Fragment>
	));
}

function BookPanel({ book, detail, loading, error, recent, onRead, onRetry, onClose }){
	const continued = recent.find((r)=>!r.mine && r.book === book.id);
	const scan = book.layout === 'scan';
	const unit = scan ? '册' : '卷';
	const chapters = (detail && detail.chapters) || [];
	const first = chapters[0] ? chapters[0].title : '';
	const vals = chapters.map((c)=>(scan ? (((detail.scans || [])[c.idx] || {}).pages || 0) : (c.charCount || 0)));
	const max = Math.max(1, ...vals);
	const rows = detail ? [
		['完整程度', completenessTone(detail.completeness || book.completeness), `${detail.completenessLabel || book.completenessLabel}${detail.missingFigureCount ? `;原书有 ${detail.missingFigureCount} 处图在来源里就缺` : ''}${detail.figureCount ? `;原书图 ${detail.figureCount} 幅(图版是可选数据,见下)` : ''}`],
		['数字文本', '', <React.Fragment>{detail.source.name} · <span className="dianji-nowrap">{detail.source.license}</span></React.Fragment>],
		['取得日期', '', detail.source.retrieved || '未登记'],
		detail.edition ? ['底本', '', <span className="horosa-script-keep">{detail.edition}</span>] : null,
		['句读', readingShort(detail.readingStatus).tone, <React.Fragment><b className={`dianji-rel-k is-${readingShort(detail.readingStatus).tone}`}>{readingShort(detail.readingStatus).label}</b>{dianjiReadingStatusText(detail.readingStatus).replace(/^[^::]*[::]/, '').replace(/。$/, '')}</React.Fragment>],
	].filter(Boolean) : [];
	const copyUrl = ()=>{ copyTextSmart(detail.source.url).then((ok)=>{ if(ok){ message.success('来源地址已复制'); }else{ message.error('没能复制:本机剪贴板不让写,请在地址上选中后手动复制'); } }); };
	const openOk = detail && /^https?:\/\//i.test(`${detail.source.url || ''}`);
	return (
		<aside className="dianji-panel dianji-book" aria-label={`《${book.title}》详情`}>
			<div className="dianji-book-top">
				<ThumbCover title={book.title} />
				<div className="dianji-book-id">
					<div className="dianji-panel-head">
						<h2 className="dianji-panel-title horosa-script-keep">{book.title}</h2>
						<XQButton size="small" className="dianji-panel-close" onClick={onClose} aria-label="收起详情"><Ic n="close" size={13} />收起</XQButton>
					</div>
					<div className="dianji-panel-by horosa-script-keep">{byLine(book, true)}</div>
					<div className="dianji-chips"><Chip tone="gold">{book.category}</Chip><CompState book={book} chip /><Chip>{bookSizeText(book)}</Chip></div>
				</div>
			</div>
			<div className="dianji-panel-actions">
				<XQButton type="primary" className="dianji-book-read" onClick={()=>onRead(book.id, continued ? continued.chapter : 0)}><Ic n="book" size={16} />{continued ? `接着读 · ${continued.chapterTitle || `第 ${continued.chapter + 1} ${unit}`}` : '开始阅读'}</XQButton>
			</div>
			{continued ? <p className="dianji-book-hint">上次读到这里;要从第一{unit}读起 <button type="button" className="dianji-link" onClick={()=>onRead(book.id, 0)}>从头读</button></p>
				: first ? <p className="dianji-book-hint horosa-script-keep">从「{first}」读起;点卷目里的{unit}名可直接开那一{unit}</p> : null}
			{loading ? <XQState status="loading" title="正在取这本书的资料…" layout="inline" /> : null}
			{error ? <XQState status="error" title="这本书的资料没取到" error={error} onRetry={onRetry} layout="inline" /> : null}
			{detail ? (
				<React.Fragment>
					<section className="dianji-panel-sec" aria-label="这本书可靠吗">
						<h3>这本书可靠吗</h3>
						<table className="dianji-rel"><tbody>
							{rows.map(([k, tone, v])=>(<tr key={k}><th scope="row">{k}</th><td><span className="dianji-rel-c"><Mark tone={tone} /><span className="dianji-rel-v">{v}</span></span></td></tr>))}
						</tbody></table>
						{detail.editionNote ? <div className="dianji-book-blk"><h4>版本说明</h4><p className="horosa-script-keep">{detail.editionNote}</p></div> : null}
						{(detail.caveats || []).length ? <div className="dianji-book-blk"><h4>注意 <i>{detail.caveats.length}</i></h4><ol className="dianji-caveats horosa-script-keep">{detail.caveats.map((c, i)=><li key={i}>{c}</li>)}</ol></div> : null}
						<div className="dianji-book-blk dianji-book-src">
							<div className="dianji-book-srch"><h4>来源地址</h4>
								<span>
									<button type="button" className="dianji-link" onClick={copyUrl}><Ic n="copy" size={13} />复制</button>
									{openOk ? <button type="button" className="dianji-link" onClick={()=>openExternalUrl(detail.source.url)} aria-label="在浏览器打开来源地址">在浏览器打开<Ic n="ext" size={13} /></button> : null}
								</span>
							</div>
							<code><Url url={detail.source.url} /></code>
						</div>
					</section>
					{detail.figureCount ? <DianJiFigurePack figureCount={detail.figureCount} /> : null}
					<section className="dianji-panel-sec" aria-label="卷目">
						<h3>卷目 <i>{chapters.length} {unit}{chapters.length > 1 ? ` · 细条长短 = ${scan ? '页数' : '字数'}` : ''}</i></h3>
						<ol className={`dianji-toc dianji-book-toc horosa-script-keep${chapters.length > 1 ? ' is-two' : ''}`}>
							{chapters.map((c, i)=>(
								<li key={c.idx}><button type="button" onClick={()=>onRead(book.id, c.idx)}>
									<span className="dianji-toc-title">{c.title}</span>
									<span className="dianji-toc-n">{scan ? `${vals[i]} 页` : charCountText(c.charCount)}</span>
									{chapters.length > 1 ? <span className="dianji-book-bar" aria-hidden="true"><i style={{ width: `${Math.max(3, Math.round(vals[i] / max * 100))}%` }} /></span> : null}
								</button></li>
							))}
						</ol>
					</section>
				</React.Fragment>
			) : null}
		</aside>
	);
}

// 筛选行:完整程度六档直接摊成带种数的小签(点一下只看这一档,再点回全部);时代 / 来源是轻下拉,选项都写种数。
// 每一项的种数按「其余已选条件(含搜索词)都生效后」再数 —— 先选了「残本」,时代下拉里就只数残本;数到 0 的档不列,眼下选着的照样留着
function ShelfFilters({ catalog, pool, filt, patch }){
	const countBy = (fn, except)=>filterBooks(pool, { ...filt, [except]: '' }).reduce((m, b)=>{ const k = fn(b); m[k] = (m[k] || 0) + 1; return m; }, {});
	const nComp = countBy((b)=>b.completeness, 'completeness'); const nEra = countBy((b)=>eraOf(b.dynasty), 'era'); const nProv = countBy((b)=>b.provider, 'provider');
	const all = (except)=>filterBooks(pool, { ...filt, [except]: '' }).length;
	const comps = [{ name: '', label: '全部' }].concat((catalog.completeness || []).filter((c)=>nComp[c.name] || c.name === filt.completeness));
	const eraOptions = [{ value: '', label: `全部时代(${all('era')})`, display: '全部' }].concat(DIANJI_ERAS.filter((e)=>nEra[e] || e === filt.era).map((e)=>({ value: e, label: `${e}(${nEra[e] || 0})`, display: e })));
	const provOptions = [{ value: '', label: `全部来源(${all('provider')})`, display: '全部' }].concat((catalog.providers || []).filter((c)=>nProv[c.name] || c.name === filt.provider).map((c)=>({ value: c.name, label: `${c.label}(${nProv[c.name] || 0})`, display: c.label })));
	return (
		<div className="dianji-filters" role="group" aria-label="筛选">
			<span className="dianji-ftags" role="group" aria-label="按完整程度筛选">
				<span className="dianji-flab" aria-hidden="true">完整程度</span>
				{comps.map((c)=>{
					const on = (filt.completeness || '') === c.name;
					const n = c.name ? (nComp[c.name] || 0) : all('completeness');
					return <button type="button" key={c.name || 'all'} className={`dianji-ftag${on ? ' is-on' : ''}`} aria-pressed={on} aria-label={`${c.label},${n} 种`} onClick={()=>patch({ filterCompleteness: on && c.name ? '' : c.name })}>{c.label}<i aria-hidden="true">{n}</i></button>;
				})}
			</span>
			<span className="dianji-fsep" aria-hidden="true" />
			<span className={`dianji-fdd${filt.era ? ' is-on' : ''}`}>
				<span className="dianji-flab" aria-hidden="true">时代</span>
				<XQSelect size="small" bordered={false} value={filt.era || ''} options={eraOptions} optionLabelProp="display" onChange={(v)=>patch({ filterEra: v || '' })} aria-label="按时代筛选" />
			</span>
			<span className={`dianji-fdd${filt.provider ? ' is-on' : ''}`}>
				<span className="dianji-flab" aria-hidden="true">来源</span>
				<XQSelect size="small" bordered={false} value={filt.provider || ''} options={provOptions} optionLabelProp="display" onChange={(v)=>patch({ filterProvider: v || '' })} aria-label="按数字文本来源筛选" />
			</span>
		</div>
	);
}

// 搜索词在正文里的命中:只给一句「正文里也有 N 本书 · N 段」与命中最多的几本(点一本 = 去全文检索并只看那本),不在书架上铺摘录
const FULLTEXT_DELAY_MS = 350;
function FullTextHint({ q, titleHits, category, onSearchAll }){
	const [r, setR] = React.useState(null);
	React.useEffect(()=>{
		let dead = false;
		setR(null);
		const t = setTimeout(()=>{
			Promise.resolve(searchDianji({ q, limit: 1, perBook: 1 }))
				.then((res)=>{ if(!dead){ const x = res || {}; setR({ paras: x.totalParas || 0, books: x.bookHits || 0, list: ((x.facets && x.facets.book) || []).slice(0, 8) }); } })
				.catch(()=>{ if(!dead){ setR({ err: true }); } });
		}, FULLTEXT_DELAY_MS);
		return ()=>{ dead = true; clearTimeout(t); };
	}, [q]);
	let line;
	if(!r){ line = <span>正在数正文里的「<b className="horosa-script-keep">{q}</b>」…</span>; }
	else if(r.err){ line = <span>正文里的命中这会儿没数出来;去全文检索可以直接查「<b className="horosa-script-keep">{q}</b>」</span>; }
	else if(!r.paras){ line = <span>{category ? '全部典籍的' : ''}正文里也没有「<b className="horosa-script-keep">{q}</b>」</span>; }
	else{ line = <span>{category ? '全部典籍的' : ''}正文里{titleHits ? '也' : ''}有「<b className="horosa-script-keep">{q}</b>」:<b>{r.books}</b> 本书 · <b>{r.paras}</b> 段</span>; }
	return (
		<div className="dianji-fulltext" role="status">
			<div className="dianji-fulltext-h"><Ic n="search" size={15} />{line}
				<XQButton size="small" onClick={()=>onSearchAll(q)}><Ic n="enter" size={14} />去全文检索</XQButton>
			</div>
			{r && r.list && r.list.length ? (
				<p className="dianji-fulltext-l">{r.list.map((b)=>(
					<button type="button" key={b.id} className="dianji-fulltext-b" onClick={()=>onSearchAll(q, b.id)} aria-label={`去全文检索,只看《${b.title}》里的 ${b.count} 段`}><span className="horosa-script-keep">{b.title}</span><i>{b.count} 段</i></button>
				))}</p>
			) : null}
		</div>
	);
}

// 书目表:六列(书名 / 作者 · 朝代 / 门类 / 完整度 / 字数 / 卷数);表头点了排序(再点换方向),当前列字亮、箭头写明方向;
// 按书库次序时按门类分组(组名行 + 种数),按别的列排是一张平表;斑马纹很轻;选中行底色 + 上下金线 + 书名前小箭头
const COLS = [['title', '书名', 'is-c-title'], ['author', '作者 · 朝代', 'is-c-author'], ['cat', '门类', 'is-c-cat'], ['comp', '完整度', 'is-c-comp'], ['chars', '字数', 'is-c-chars is-num'], ['vol', '卷数', 'is-c-vol is-num']];
// 书架栏窄了收列(规则在 shelfModel.hiddenTableCols)—— 直接不画那几列(固定列宽的表里藏起的格仍占着列宽)
function ShelfTable({ books, groups, grouped, sortKey, sortDir, pickedId, tight, q, onSort, onPick, onOpen }){
	const hide = hiddenTableCols(tight, sortKey);
	const cols = COLS.filter(([k])=>hide.indexOf(k) < 0);
	const show = (k)=>hide.indexOf(k) < 0;
	const row = (b, z)=>{
		const t = coverTitle(b.title); const on = pickedId === b.id; const dn = dynastyShort(b.dynasty);
		return (
			<tr key={b.id} data-book={b.id} className={`${on ? 'is-on' : ''}${z ? ' is-z' : ''}`.trim() || undefined}>
				<td className="dianji-table-title horosa-script-keep"><button type="button" data-dianji-book={b.id} className="dianji-table-pick" aria-current={on ? 'true' : undefined}
					onKeyDown={(e)=>{ if((e.metaKey || e.ctrlKey) && (e.key === 'ArrowDown' || `${e.key}`.toLowerCase() === 'o')){ e.preventDefault(); onOpen(b.id); } }}>{on ? <Ic n="chevr" size={13} /> : null}<span className="dianji-table-t"><Hl text={t.main} q={q} /></span>{t.note ? <small>{t.note}</small> : null}</button></td>
				<td className="is-c-author horosa-script-keep"><span>{b.author ? <Hl text={b.author} q={q} /> : '佚名'}</span>{dn ? <span className="dianji-table-dy"> · {dn}</span> : null}</td>
				{show('cat') ? <td className="is-c-cat">{b.category}</td> : null}
				{show('comp') ? <td className="is-c-comp"><CompState book={b} /></td> : null}
				{show('chars') ? <td className="is-c-chars is-num">{bookCharText(b)}</td> : null}
				{show('vol') ? <td className="is-c-vol is-num">{b.chapterCount} {b.layout === 'scan' ? '册' : '卷'}</td> : null}
			</tr>
		);
	};
	return (
		<table className={`dianji-table${tight ? ` is-${tight}` : ''}`}>
			<thead><tr>{cols.map(([k, label, cls])=>{
				const on = sortKey === k;
				return (
					<th key={k} className={`${cls}${on ? ' is-sorted' : ''}`} scope="col" aria-sort={on ? (sortDir === 'desc' ? 'descending' : 'ascending') : 'none'}>
						<button type="button" className="dianji-sort" onClick={()=>onSort(k)} title={on ? `按${label}${sortDir === 'desc' ? '倒序' : '顺序'}排着;再点一下换方向` : `按${label}排`}>{label}<Ic n={on ? (sortDir === 'desc' ? 'sortDesc' : 'sortAsc') : 'sort'} size={13} /></button>
					</th>
				);
			})}</tr></thead>
			{/* 鼠标点整行任一格选这本书、双击开读(在表体上统一接;单击带点击次数,同书封一样等过双击间隔再展开来历 —— 来历一展开表格收列、行重排,
				    双击的第二下会落到别的行);键盘与读屏走书名格里的按钮:回车选中,已选中再按回车(或 ⌘↓ / ⌘O)开读 —— 行仍是表格行,读屏照样按表头念各列 */}
			{(grouped ? groups : [{ name: '', books }]).map((g)=>(
				<tbody key={g.name || 'all'} onClick={(e)=>{ const tr = e.target.closest && e.target.closest('tr[data-book]'); if(!tr){ return; } const id = tr.getAttribute('data-book'); if(id === pickedId && e.detail === 0){ onOpen(id); return; } onPick(id, e.detail); }} onDoubleClick={(e)=>{ const tr = e.target.closest && e.target.closest('tr[data-book]'); if(tr){ onOpen(tr.getAttribute('data-book')); } }}>
					{grouped ? <tr className="dianji-table-group"><th colSpan={cols.length} scope="rowgroup"><span>{g.name}</span><i>{g.books.length} 种</i></th></tr> : null}
					{g.books.map((b, i)=>row(b, i % 2 === 1))}
				</tbody>
			))}
		</table>
	);
}

// 书架栏宽到多少以下收列(书目表六列各要的最小宽加起来:书名 / 作者至少各 9 字宽 + 字数 7.5 字 + 门类 / 完整度 / 卷数)
const SHELF_TIGHT_W = 760;
const SHELF_TIGHTER_W = 540;
export default function DianJiShelf({ catalog, state, patch, recent, onRead, keep, query, onClearQuery, onSearchAll }){
	const scrollRef = React.useRef(null);
	const firstRun = React.useRef(true);
	// 书架这一栏自己有多宽(来历一展开它就变窄):书目表按它收列 —— 窄了先收门类 / 卷数,再窄只留书名与作者(其余来历里都有)
	const mainRef = React.useRef(null);
	const [mainW, setMainW] = React.useState(0);
	React.useEffect(()=>{
		const el = mainRef.current;
		const ro = el ? createDeferredResizeObserver((entries)=>{ const cw = entries[0] && entries[0].contentRect ? entries[0].contentRect.width : 0; if(cw > 0){ setMainW(Math.round(cw)); } }) : null;
		if(!ro){ return undefined; }
		ro.observe(el);
		return ()=>ro.disconnect();
	}, []);
	const q = `${query || ''}`.trim();
	// 从阅读页回来:滚回原先的位置;之后换门类 / 换看法 / 换排序 / 改筛选与搜索词回到顶端
	React.useLayoutEffect(()=>{
		const el = scrollRef.current;
		if(!el){ return; }
		if(firstRun.current){ firstRun.current = false; el.scrollTop = keep.current.shelfTop || 0; return; }
		el.scrollTop = 0; keep.current.shelfTop = 0;
	}, [state.category, state.listMode, state.filterCompleteness, state.filterEra, state.filterProvider, state.shelfSort, state.shelfSortDir, q, keep]);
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
	// 单击后等过双击间隔才露出来历:这段时间本地先压着不显示(记住的「展开」设置不动,双击开读 / 离开书架也不会把它改成收起)
	const [panelHeld, setPanelHeld] = React.useState(false);
	const panelShown = !!(state.panelOpen && picked && !panelHeld);
	React.useEffect(()=>{ if(state.panelOpen && pickedId){ loadDetail(pickedId); }else{ setDetail(null); } }, [state.panelOpen, pickedId, loadDetail]);
	// 先按门类,再按搜索词(书名 / 作者),再按三项筛选;筛选的计数也在「门类 + 搜索词」这一池里数
	const inCategory = state.category ? catalog.books.filter((b)=>b.category === state.category) : catalog.books;
	const pool = q ? inCategory.filter((b)=>matchesTitleQuery(b, q)) : inCategory;
	const filt = { completeness: state.filterCompleteness, era: state.filterEra, provider: state.filterProvider };
	const filtering = !!(filt.completeness || filt.era || filt.provider);
	const books = filterBooks(pool, filt);
	const groups = (state.category ? [{ name: state.category }] : catalog.categories).map((c)=>({ name: c.name, books: books.filter((b)=>b.category === c.name) })).filter((g)=>g.books.length);
	const sortKey = state.shelfSort || 'cat'; const sortDir = state.shelfSortDir === 'desc' ? 'desc' : 'asc';
	const sorted = sortShelfBooks(books, sortKey, sortDir);
	const tableGrouped = sortKey === 'cat' && !state.category;
	const tableGroups = tableGrouped ? (sortDir === 'desc' ? groups.slice().reverse() : groups).map((g)=>({ name: g.name, books: sorted.filter((b)=>b.category === g.name) })) : [];
	const clearFilters = ()=>patch({ filterCompleteness: '', filterEra: '', filterProvider: '' });
	const clearAll = ()=>{ clearFilters(); if(q){ onClearQuery(); } };
	// 鼠标单击先只选中,详情面板稍后再展开:面板一展开书架变窄、卡片按列数重排,双击的第二下会落到别的书 / 面板上
	// (双击「三命通會」开成了「五行精紀」)。等过双击间隔再展开,第二下还在同一张卡上,onDoubleClick 开的就是它。
	// 面板已显示着(不重排)或键盘回车(detail 0)照旧立即展开
	const panelTimer = React.useRef(0);
	React.useEffect(()=>()=>clearTimeout(panelTimer.current), []);
	const pick = (id, clicks)=>{
		clearTimeout(panelTimer.current);
		if(panelShown || !clicks){ setPanelHeld(false); patch({ bookId: id, panelOpen: true }); return; }
		// 来历还没显示(含「记着展开、但当时没选书」):选中并记下要展开,先压着不显示,等过双击间隔再露出来
		setPanelHeld(true);
		patch({ bookId: id, panelOpen: true });
		panelTimer.current = setTimeout(()=>setPanelHeld(false), DOUBLE_CLICK_GRACE_MS);
	};
	// 来历一展开书架变窄、卡片重排:选中的那本若因此跑出看得见的范围(或从检索页「看来历」过来),把它滚进来(只动书架这一栏)
	React.useEffect(()=>{
		if(!panelShown || !pickedId){ return undefined; }
		const id = setTimeout(()=>{
			const sc = scrollRef.current;
			const el = sc && sc.querySelector(`[data-dianji-book="${pickedId}"]`);
			if(!el || !el.getBoundingClientRect){ return; }
			const r = el.getBoundingClientRect(); const s = sc.getBoundingClientRect();
			if(r.height && (r.top < s.top || r.bottom > s.bottom)){ revealInScroller(el.closest('tr') || el, sc.parentElement); }   // stopAt 本身不滚:传书架滚动栏的外层,滚的就是这一栏
		}, 60);
		return ()=>clearTimeout(id);
	}, [panelShown, pickedId, state.listMode]);
	// 换一列排:字数 / 卷数先从大到小(想看的多半是大部头),其余从头排;再点同一列换方向
	const onSort = (k)=>{ if(k === sortKey){ patch({ shelfSortDir: sortDir === 'desc' ? 'asc' : 'desc' }); }else{ patch({ shelfSort: k, shelfSortDir: k === 'chars' || k === 'vol' ? 'desc' : 'asc' }); } };
	// 从书架开一本书:读过的接着读到的那一卷(读到哪一段由阅读器按记下的位置落回)
	const openContinue = (id)=>{ clearTimeout(panelTimer.current); const r = recent.find((x)=>!x.mine && x.book === id); onRead(id, r ? r.chapter : 0); };
	const continued = recent.slice(0, 3);
	const compLabel = filt.completeness ? ((catalog.completeness || []).find((c)=>c.name === filt.completeness) || {}).label || filt.completeness : '';
	const provLabel = filt.provider ? ((catalog.providers || []).find((c)=>c.name === filt.provider) || {}).label || filt.provider : '';
	const tokens = [
		q ? { key: 'q', body: <React.Fragment>书名 / 作者含「<b className="horosa-script-keep">{q}</b>」<small>繁简都认</small></React.Fragment>, off: onClearQuery, label: `去掉搜索词「${q}」` } : null,
		filt.completeness ? { key: 'c', body: <React.Fragment>完整程度:<b>{compLabel}</b></React.Fragment>, off: ()=>patch({ filterCompleteness: '' }), label: `去掉完整程度「${compLabel}」` } : null,
		filt.era ? { key: 'e', body: <React.Fragment>时代:<b>{filt.era}</b></React.Fragment>, off: ()=>patch({ filterEra: '' }), label: `去掉时代「${filt.era}」` } : null,
		filt.provider ? { key: 'p', body: <React.Fragment>来源:<b>{provLabel}</b></React.Fragment>, off: ()=>patch({ filterProvider: '' }), label: `去掉来源「${provLabel}」` } : null,
	].filter(Boolean);
	const scans = books.filter((b)=>b.layout === 'scan').length;
	let list;
	if(!books.length){
		list = (
			<div className="dianji-empty">
				{q && !pool.length ? <p>{state.category ? `「${state.category}」里` : ''}书名、作者里没有「<span className="horosa-script-keep">{q}</span>」。</p> : <p>{state.category ? `「${state.category}」里` : '书库里'}没有符合这几项筛选的书。</p>}
				<ul>
					{filtering ? <li><button type="button" className="dianji-link" onClick={clearFilters}>清空筛选</button></li> : null}
					{q && state.category ? <li><button type="button" className="dianji-link" onClick={()=>patch({ category: '' })}>在全部典籍里找</button></li> : null}
				</ul>
			</div>
		);
	}else if(state.listMode === 'table'){
		list = <ShelfTable books={sorted} groups={tableGroups} grouped={tableGrouped} sortKey={sortKey} sortDir={sortDir} pickedId={pickedId} q={q} tight={mainW && mainW < SHELF_TIGHTER_W ? 'tighter' : mainW && mainW < SHELF_TIGHT_W ? 'tight' : ''} onSort={onSort} onPick={pick} onOpen={openContinue} />;
	}else{
		list = groups.map((g)=>(
			<section className="dianji-row" key={g.name} aria-label={`${g.name} ${g.books.length} 种`}>
				<h2 className="dianji-row-title"><span>{g.name}</span><i>{g.books.length} 种</i></h2>
				<div className="dianji-covers">{g.books.map((b)=><BookCover key={b.id} book={b} q={q} active={!!picked && picked.id === b.id} onPick={pick} onOpen={openContinue} />)}</div>
			</section>
		));
	}
	return (
		<div className={`dianji-shelf${panelShown ? ' has-panel' : ''}`}>
			<div className="dianji-main" ref={mainRef}>
				<header className="dianji-head">
					<div>
						<h1 className="dianji-h1">{state.category || '全部典籍'}</h1>
						<div className="dianji-sub" title="键盘:选中一本(回车)后再按回车开读,或按 ⌘↓ / ⌘O">{books.length} 种 · {charCountText(books.reduce((n, b)=>n + b.charCount, 0))}{scans ? ` · 其中影印本 ${scans} 种` : ''}{' · 单击看来历,双击开读'}</div>
					</div>
					<XQSegmented name="dianji-listmode" aria-label="书架显示方式" value={state.listMode} options={[{ value: 'spines', label: '封面' }, { value: 'table', label: '书目' }]} onChange={(e)=>patch({ listMode: e.target.value })} />
				</header>
				<ShelfFilters catalog={catalog} pool={pool} filt={filt} patch={patch} />
				{tokens.length ? (
					<div className="dianji-fon">
						<span className="dianji-fon-l">已筛</span>
						{tokens.map((t)=><span key={t.key} className="dianji-ftok">{t.body}<button type="button" onClick={t.off} aria-label={t.label}><Ic n="close" size={12} /></button></span>)}
						<span className="dianji-filters-n" role="status">筛出 {books.length} 种(共 {inCategory.length} 种)</span>
						<button type="button" className="dianji-link dianji-fon-clear" onClick={clearAll}>清空筛选</button>
					</div>
				) : null}
				{continued.length && !tokens.length ? (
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
					{list}
					{q ? <FullTextHint q={q} titleHits={pool.length > 0} category={state.category} onSearchAll={onSearchAll} /> : null}
				</div>
			</div>
			{panelShown ? <BookPanel book={picked} detail={detail && detail.id === picked.id ? detail : null} loading={dLoading} error={dErr} recent={recent} onRead={onRead} onRetry={()=>loadDetail(picked.id)} onClose={()=>{ const id = picked.id; patch({ panelOpen: false }); setTimeout(()=>{ const el = document.querySelector(`.dianji-app [data-dianji-book="${id}"]`); if(el && el.focus){ el.focus({ preventScroll: true }); } }, 0); }} /> : null}
		</div>
	);
}
