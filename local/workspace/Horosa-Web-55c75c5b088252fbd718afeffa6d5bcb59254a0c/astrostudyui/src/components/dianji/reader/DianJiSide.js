import React from 'react';
import DianJiNotesPanel from './DianJiNotesPanel';
import DianJiTabBar from './DianJiTabBar';
import DianJiEntityPanel from './DianJiEntityPanel';
import DianJiCitePanel from './DianJiCitePanel';
import { readingLayoutOf } from './readingLayout';
import { XQButton, XQInput, XQState } from '../../xq-ui';
import { searchDianji, dianjiErrorText } from '../../../services/dianji';
import { bookSizeText, readableUrl, snippetTail, snippetHead } from '../../../utils/dianjiText';
import { rareSafeText } from '../../../utils/rareChars';

// 阅读器右栏(工作台的第三栏):五页 ——
// 实体(这一卷标出的人名 / 书名 / 术语,点了跳到那一处、开它的小卡)· 笔记(划线、批注、整段收藏)·
// 引用(整卷加入 AI 分析的参考、本卷哪几段进过 AI 分析、复制出处的写法)· 书内检索(只在这本书里找,按卷列出处)·
// 本书(这本书是什么、可不可靠、从哪来)。

// 「笔记」页的键沿用 marks(老状态照认):划线、批注与整段收藏都在这一页
const TABS = [{ key: 'ent', label: '实体' }, { key: 'marks', label: '笔记' }, { key: 'cite', label: '引用' }, { key: 'find', label: '书内检索' }, { key: 'about', label: '本书' }];
export const SIDE_TABS = TABS.map((t)=>t.key);
// 这本书在右栏有哪几页:自己加的书没有书内检索(只有这一份);影印本没有正文,只有「本书」
export function sideTabsFor(book, mine){
	if(book && book.layout === 'scan'){ return TABS.filter((x)=>x.key === 'about'); }
	return mine ? TABS.filter((x)=>x.key !== 'find') : TABS;
}

const FIND_PAGE = 100;   // 书内检索一次列多少段

function BookFind({ book, onOpenHit }){
	const [text, setText] = React.useState('');
	const [res, setRes] = React.useState(null);
	const [err, setErr] = React.useState('');
	const [busy, setBusy] = React.useState(false);
	const seq = React.useRef(0);
	const run = React.useCallback(()=>{
		const q = text.trim();
		const mySeq = (seq.current += 1);
		if(!q){ setRes(null); setErr(''); return; }
		setBusy(true); setErr('');
		searchDianji({ q, books: [book.id], sort: 'book', limit: FIND_PAGE }).then((r)=>{ if(mySeq !== seq.current){ return; } setRes({ ...r, q }); setBusy(false); })
			.catch((e)=>{ if(mySeq !== seq.current){ return; } setErr(dianjiErrorText(e)); setBusy(false); });
	}, [text, book.id]);
	// 再列下一批(按书序接着往后)
	const more = React.useCallback(()=>{
		if(!res || res.q !== text.trim()){ return; }
		const q = res.q;
		const mySeq = (seq.current += 1);
		setBusy(true); setErr('');
		searchDianji({ q, books: [book.id], sort: 'book', offset: res.hits.length, limit: FIND_PAGE }).then((r)=>{ if(mySeq !== seq.current){ return; } setRes({ ...r, q, hits: res.hits.concat(r.hits || []) }); setBusy(false); })
			.catch((e)=>{ if(mySeq !== seq.current){ return; } setErr(dianjiErrorText(e)); setBusy(false); });
	}, [res, text, book.id]);
	const listed = res && res.hits ? res.hits.length : 0;
	const paras = res ? (res.totalParas || listed) : 0;
	const groups = React.useMemo(()=>{
		const out = [];
		((res && res.hits) || []).forEach((h)=>{
			const g = out.length && out[out.length - 1].chapter === h.chapter ? out[out.length - 1] : null;
			if(g){ g.items.push(h); }else{ out.push({ chapter: h.chapter, title: h.chapterTitle, items: [h] }); }
		});
		return out;
	}, [res]);
	return (
		<section className="dianji-side-find" role="search" aria-label="在这本书里检索">
			<div className="dianji-side-findrow">
			<XQInput size="small" allowClear value={text} placeholder="在这本书里找…" aria-label="书内检索的词"
				onChange={(e)=>{ setText(e.target.value); if(!e.target.value.trim()){ seq.current += 1; setRes(null); } }}
				onKeyDown={(e)=>{ if(e.key === 'Enter'){ e.preventDefault(); run(); } }} />
			<XQButton size="small" onClick={run} disabled={!text.trim()}>找</XQButton>
			</div>
			{busy ? <XQState status="loading" title="正在找…" layout="inline" /> : null}
			{err ? <XQState status="error" title="没找成" error={err} onRetry={run} layout="inline" /> : null}
			{res && !busy ? <p className="dianji-side-hint" role="status">{res.totalHits ? `共 ${res.totalHits} 处,在 ${paras} 段里${listed < paras ? `(先列前 ${listed} 段)` : ''}` : `这本书里没有「${text.trim()}」`}</p> : null}
			{groups.map((g)=>(
				<div key={g.chapter} className="dianji-side-hits">
					<h4 className="horosa-script-keep">{g.title} <i>{g.items.length} 段</i></h4>
					<ul>
						{g.items.map((h, i)=>(
							<li key={i}><button type="button" className="horosa-script-keep" onClick={()=>onOpenHit(h, res.queries)}>
								<span>…{snippetTail(h.before, 14)}<mark>{rareSafeText(h.match)}</mark>{snippetHead(h.after, 18)}…</span>
								{h.head || h.page ? <i>{[h.head, h.page ? `原书 ${h.page}` : ''].filter(Boolean).join(' · ')}{h.inNote ? ' · 注文' : ''}</i> : null}
							</button></li>
						))}
					</ul>
				</div>
			))}
			{res && !busy && listed < paras && res.q === text.trim() ? <XQButton size="small" block onClick={more}>再列 {Math.min(FIND_PAGE, paras - listed)} 段</XQButton> : null}
		</section>
	);
}

export default function DianJiSide({ book, mine, tab, onTab, float, bookMarks, onOpenMark, notesPanel, entityPanel, citePanel }){
	const tabs = sideTabsFor(book, mine);
	const t = tabs.some((x)=>x.key === tab) ? tab : tabs[0].key;
	const idBase = 'dianji-side';
	const counts = { ent: entityPanel ? entityPanel.rows.length : 0, marks: bookMarks.length + (notesPanel ? notesPanel.notes.length : 0), cite: citePanel && citePanel.citations ? citePanel.citations.length : 0 };
	const layout = readingLayoutOf(book, mine);
	return (
		<aside className={`dianji-reader-side${float ? ' is-float' : ''}`} aria-label="侧栏:实体 · 笔记 · 引用 · 书内检索 · 本书">
			<DianJiTabBar className="dianji-side-tabs" ariaLabel="侧栏页" idBase={idBase} value={t} onChange={onTab}
				tabs={tabs.map((x)=>({ ...x, count: counts[x.key] || 0 }))} />
			<div className="dianji-side-scroll" role="tabpanel" id={`${idBase}-page-${t}`} aria-labelledby={`${idBase}-tab-${t}`}>
				{t === 'ent' && entityPanel ? <DianJiEntityPanel {...entityPanel} /> : null}
				{t === 'marks' && notesPanel ? <DianJiNotesPanel {...notesPanel} marks={bookMarks} onOpenMark={onOpenMark} /> : null}
				{t === 'cite' && citePanel ? <DianJiCitePanel {...citePanel} /> : null}
				{t === 'find' && !mine && book ? <BookFind book={book} onOpenHit={(h, queries)=>onOpenMark({ chapter: h.chapter, paragraph: h.paragraph, queries })} /> : null}
				{t === 'about' ? (
					<React.Fragment>
						{mine ? <section><h3>出处</h3><p className="dianji-side-hint">{layout.long}</p></section> : null}
						{book && !mine ? (
							<section>
								<h3 className="horosa-script-keep">{book.title}</h3>
								<p className="dianji-side-by horosa-script-keep">{[book.dynasty, book.author].filter(Boolean).join(' · ') || '佚名'}</p>
								<dl className="dianji-facts">
									<dt>门类</dt><dd>{book.category}{book.era ? ` · ${book.era}` : ''}</dd>
									<dt>完整程度</dt><dd>{book.completenessLabel}</dd>
									<dt>篇幅</dt><dd>{bookSizeText(book)}{book.headCount ? ` · ${book.headCount} 篇` : ''}</dd>
									{book.edition ? <React.Fragment><dt>底本</dt><dd className="horosa-script-keep">{book.edition}</dd></React.Fragment> : null}
									<dt>阅读层</dt><dd>{layout ? layout.long : ''}</dd>
									{book.source ? <React.Fragment><dt>数字文本</dt><dd>{book.source.name}{book.source.retrieved ? `(${book.source.retrieved} 取)` : ''} · {book.source.license}</dd></React.Fragment> : null}
								</dl>
								{book.editionNote ? <p className="dianji-note horosa-script-keep">{book.editionNote}</p> : null}
								{(book.caveats || []).length ? <ul className="dianji-caveats horosa-script-keep">{book.caveats.map((c, i)=><li key={i}>{c}</li>)}</ul> : null}
								{book.source && book.source.url ? <div className="dianji-source-url"><span>来源地址</span><code>{readableUrl(book.source.url)}</code></div> : null}
							</section>
						) : null}
					</React.Fragment>
				) : null}
			</div>
		</aside>
	);
}
