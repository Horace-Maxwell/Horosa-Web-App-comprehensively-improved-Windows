import React from 'react';
import DianJiNotesPanel from './DianJiNotesPanel';
import { XQButton, XQSegmented, XQInput, XQState } from '../../xq-ui';
import { searchDianji, dianjiErrorText } from '../../../services/dianji';
import { bookSizeText, readableUrl } from '../../../utils/dianjiText';

// 阅读器右栏:三页 —— 本书(这本书是什么、可不可靠、从哪来,整卷引用)· 书内检索(只在这本书里找,按卷列出处)· 笔记(划线、批注、整段收藏)。

// 「笔记」页的键沿用 marks(老状态照认):划线、批注与整段收藏都在这一页
const TABS = [{ value: 'about', label: '本书' }, { value: 'find', label: '书内检索' }, { value: 'marks', label: '笔记' }];
export const SIDE_TABS = TABS.map((t)=>t.value);
const READING_TEXT = {
	columns: '按原书行款还原了篇名、段落与双行小注(小字夹注),页边标原书页码;句读由机器初步插入,只加标点、不改字。',
	segments: '来源自带标点,按来源的分段排。',
	flow: '来源自带标点,按来源的段落排;歌诀、四柱等按行排。',
	scan: '只有影印本:翻看原书页,正文尚未录入。',
};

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
								<span>…{h.before.slice(-14)}<mark>{h.match}</mark>{h.after.slice(0, 18)}…</span>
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

export default function DianJiSide({ book, mine, tab, onTab, float, chapterTitle, wholeCited, onCiteWhole, citeDisabled, bookMarks, onOpenMark, notesPanel }){
	const t = SIDE_TABS.indexOf(tab) >= 0 ? tab : 'about';
	const tabs = mine ? TABS.filter((x)=>x.value !== 'find') : (book && book.layout === 'scan' ? TABS.filter((x)=>x.value === 'about') : TABS);
	return (
		<aside className={`dianji-reader-side${float ? ' is-float' : ''}`} aria-label="侧栏:本书资料 · 书内检索 · 笔记">
			<div className="dianji-side-tabs"><XQSegmented name="dianji-side-tab" aria-label="侧栏页" value={t === 'find' && mine ? 'about' : t} options={tabs.map((x)=>{ const n = bookMarks.length + (notesPanel ? notesPanel.notes.length : 0); return x.value === 'marks' && n ? { ...x, label: `笔记 ${n}` } : x; })} onChange={(e)=>onTab(e.target.value)} /></div>
			<div className="dianji-side-scroll">
				{t === 'about' || (t === 'find' && mine) ? (
					<React.Fragment>
						{book && book.layout === 'scan' ? null : <section>
							<h3>这一卷</h3>
							<XQButton onClick={onCiteWhole} disabled={citeDisabled} aria-pressed={wholeCited}>{wholeCited ? '整卷已在参考里 · 移出' : '整卷加入 AI 分析的参考'}</XQButton>
							<p className="dianji-side-hint">加入后到「AI分析」提问,模型会按这段原文作答并标注出处。只引一段:段落右侧「⋯」→「加入 AI 分析的参考」(或按 Q)。</p>
						</section>}
						{mine ? <section><h3>出处</h3><p className="dianji-side-hint">这是你自己加的书,只存在这台电脑上。</p></section> : null}
						{book && !mine ? (
							<section>
								<h3 className="horosa-script-keep">{book.title}</h3>
								<p className="dianji-side-by horosa-script-keep">{[book.dynasty, book.author].filter(Boolean).join(' · ') || '佚名'}</p>
								<dl className="dianji-facts">
									<dt>门类</dt><dd>{book.category}{book.era ? ` · ${book.era}` : ''}</dd>
									<dt>完整程度</dt><dd>{book.completenessLabel}</dd>
									<dt>篇幅</dt><dd>{bookSizeText(book)}{book.headCount ? ` · ${book.headCount} 篇` : ''}</dd>
									{book.edition ? <React.Fragment><dt>底本</dt><dd className="horosa-script-keep">{book.edition}</dd></React.Fragment> : null}
									<dt>阅读层</dt><dd>{READING_TEXT[book.layout] || '在底本上加了句读与分段。'}</dd>
									{book.source ? <React.Fragment><dt>数字文本</dt><dd>{book.source.name}{book.source.retrieved ? `(${book.source.retrieved} 取)` : ''} · {book.source.license}</dd></React.Fragment> : null}
								</dl>
								{book.editionNote ? <p className="dianji-note horosa-script-keep">{book.editionNote}</p> : null}
								{(book.caveats || []).length ? <ul className="dianji-caveats horosa-script-keep">{book.caveats.map((c, i)=><li key={i}>{c}</li>)}</ul> : null}
								{book.source && book.source.url ? <div className="dianji-source-url"><span>来源地址</span><code>{readableUrl(book.source.url)}</code></div> : null}
							</section>
						) : null}
					</React.Fragment>
				) : null}
				{t === 'find' && !mine && book ? <BookFind book={book} onOpenHit={(h, queries)=>onOpenMark({ chapter: h.chapter, paragraph: h.paragraph, queries })} /> : null}
				{t === 'marks' && notesPanel ? <DianJiNotesPanel {...notesPanel} marks={bookMarks} onOpenMark={onOpenMark} /> : null}
			</div>
		</aside>
	);
}
