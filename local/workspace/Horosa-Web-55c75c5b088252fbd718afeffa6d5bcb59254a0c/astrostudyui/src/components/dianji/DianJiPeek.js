import React from 'react';
import { message } from 'antd';
import { XQButton, XQDrawer, XQSearch, XQState, XQSegmented } from '../xq-ui';
import { fetchDianjiBook, fetchDianjiChapter, searchDianji, dianjiErrorText } from '../../services/dianji';
import { AI_ANALYSIS_STORES, getStoreRecord } from '../../utils/aiAnalysisStore';
import { rareSafeText } from '../../utils/rareChars';
import { splitUserBook, splitParagraphs, snippetTail, snippetHead } from '../../utils/dianjiText';
import { formatDianjiCitation, DIANJI_CITE_FORMATS, DIANJI_CITE_FORMAT_LABELS } from '../../utils/dianjiCiteFormat';
import { copyTextSmart } from '../../utils/clipboardText';
import { BlockView, blocksFromParagraphs, blockPlain, blockPages, pageAtOffset, displayNumbers } from './reader/blocks';
import { reanchorByHead } from '../../utils/dianjiReanchor';
import { selectionPlainWithin } from './reader/selection';

// 要落到的那一段:带着引文原文开头的,段号对不上时按原文找回(书库重建后段号会变)
export function peekParagraph(at, blocks){
	if(!at || !Number.isInteger(at.paragraph)){ return -1; }
	if(!at.text || !Array.isArray(blocks) || !blocks.length){ return at.paragraph; }
	const r = reanchorByHead(blocks.map(blockPlain), at.paragraph, at.text);
	return r.status === 'moved' ? r.para : at.paragraph;
}

// AI 分析页右边的「典籍」抽屉:点回答里的引文芯片 / 书名,不离开对话就能看原文那一卷、落到那一段;
// 也能在这里搜典籍、读、把句子拖进输入框(浏览器原生拖放:选中文字拖到输入框即成引文的文字)。
// 来源与对话并排:引用点了,来源面板翻到那一段。
// at = { book, mine, chapter, paragraph } | null
export default function DianJiPeek({ open, at, onClose, onOpenFull, onAt, onInsertQuote }){
	const [book, setBook] = React.useState(null);
	const [data, setData] = React.useState(null);
	const [err, setErr] = React.useState('');
	const [busy, setBusy] = React.useState(false);
	const [q, setQ] = React.useState('');
	const [hits, setHits] = React.useState(null);
	const [fmt, setFmt] = React.useState('short');
	const seq = React.useRef(0);
	const boxRef = React.useRef(null);
	const load = React.useCallback(()=>{
		if(!at || !at.book){ return; }
		const my = (seq.current += 1);
		setErr(''); setBusy(true); setData(null); setHits(null);
		const done = (b, d)=>{ if(my !== seq.current){ return; } setBook(b); setData(d); setBusy(false); };
		const fail = (e)=>{ if(my !== seq.current){ return; } setErr(dianjiErrorText(e)); setBusy(false); };
		if(at.mine){
			getStoreRecord(AI_ANALYSIS_STORES.materials, at.book).then((m)=>{
				if(!m){ throw new Error('dianji.mine.missing'); }
				const chs = splitUserBook(m.extractedText || '');
				const c = chs[at.chapter] || chs[0];
				done({ id: m.id, title: m.name || '未命名', mine: true }, c ? { idx: at.chapter, title: c.title, blocks: blocksFromParagraphs(splitParagraphs(c.text)) } : null);
			}).catch(fail);
			return;
		}
		Promise.all([fetchDianjiBook(at.book), fetchDianjiChapter(at.book, at.chapter || 0, 'reading')]).then(([b, d])=>done(b, d)).catch(fail);
	}, [at]);
	React.useEffect(()=>{ if(open){ load(); } }, [open, load]);
	// 落到那一段:取回正文后滚过去
	React.useEffect(()=>{
		if(!data || !at || !Number.isInteger(at.paragraph) || !boxRef.current){ return undefined; }
		const target = peekParagraph(at, data.blocks);
		const t = setTimeout(()=>{ const el = boxRef.current && boxRef.current.querySelector(`[data-peek-p="${target}"]`); if(el && boxRef.current){ boxRef.current.scrollTop = Math.max(0, el.offsetTop - 60); } }, 30);
		return ()=>clearTimeout(t);
	}, [data, at]);
	const blocks = React.useMemo(()=>(data && Array.isArray(data.blocks) ? data.blocks : []), [data]);
	const pages = React.useMemo(()=>blockPages(blocks, data && data.firstPage), [blocks, data]);
	const nums = React.useMemo(()=>displayNumbers(blocks), [blocks]);   // 段号与阅读器、引文同一口径(篇名、题署、图不编号)
	const p = React.useMemo(()=>peekParagraph(at, blocks), [at, blocks]);
	const src = book ? { title: book.title, author: book.author, dynasty: book.dynasty, chapterTitle: data ? data.title : '', edition: book.edition, page: p >= 0 && blocks[p] ? pageAtOffset(blocks[p], pages[p], 0) : '', sourceName: book.source ? book.source.name : '', license: book.source ? book.source.license : '', mine: !!(at && at.mine) } : null;
	const copy = async ()=>{
		if(!src){ return; }
		const text = p >= 0 && blocks[p] ? `「${blockPlain(blocks[p])}」\n—— ${formatDianjiCitation(src, fmt)}` : formatDianjiCitation(src, fmt);
		const ok = await copyTextSmart(text);
		if(ok){ message.success('已复制(带出处)'); }else{ message.error('没能复制'); }
	};
	// 连着搜几次:只认最后一次的回包(先发后回的不盖掉后来的);清空搜索框也作废在途的
	const searchSeq = React.useRef(0);
	// 引到输入框(拖放之外的点按做法,WCAG 2.2 SC 2.5.7):抽屉正文里选中了字就引选中的,没选就引定位的那一段;
	// 先把那一段存成引文(拿到永久编号〔典N〕),再把「原文」〔典N〕接到输入框末尾
	const insertQuote = ()=>{
		if(!onInsertQuote || !book || !data){ return; }
		let para = p; let quote = '';
		try{
			const s = window.getSelection();
			const node = s && s.rangeCount ? s.getRangeAt(0).startContainer : null;
			const el = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
			const pe = el && el.closest ? el.closest('[data-peek-p]') : null;
			if(pe && boxRef.current && boxRef.current.contains(pe)){ para = Number(pe.getAttribute('data-peek-p')); quote = selectionPlainWithin(pe).replace(/\s+/g, ''); }
		}catch(e){ quote = ''; }
		if(!(para >= 0) || !blocks[para]){ message.info('先在下面的原文里选几个字,或从回答里点开某一段'); return; }
		const paraText = blockPlain(blocks[para]);
		onInsertQuote({ at: { book: book.id, mine: !!(at && at.mine), chapter: at ? at.chapter : 0, paragraph: para }, quote: (quote || paraText).slice(0, 300), paraText, no: nums[para] || para + 1,
			src: { title: book.title, author: book.author, dynasty: book.dynasty, chapterTitle: data.title, sourceName: book.source ? book.source.name : '', mine: !!(at && at.mine) } });
	};
	const search = (v)=>{
		const w = `${v || ''}`.trim();
		setQ(v);
		const mySeq = (searchSeq.current += 1);
		if(!w){ setHits(null); return; }
		searchDianji({ q: w, limit: 30 }).then((r)=>{ if(mySeq === searchSeq.current){ setHits(r); } }).catch((e)=>{ if(mySeq === searchSeq.current){ message.error(dianjiErrorText(e)); } });
	};
	return (
		<XQDrawer title="典籍" width={460} placement="right" open={!!open} onClose={onClose} mask={false} className="dianji-peek" destroyOnClose={false}>
			<div className="dianji-peek-body">
				<XQSearch allowClear placeholder="在典籍里找(繁简都认)" value={q} onChange={(e)=>{ setQ(e.target.value); if(!e.target.value){ searchSeq.current += 1; setHits(null); } }} onSearch={search} aria-label="在典籍里找" />
				{hits ? (
					<ul className="dianji-peek-hits">
						{!hits.hits.length ? <li className="dianji-side-hint">没有找到</li> : null}
						{hits.hits.map((h, i)=>(
							<li key={i}><button type="button" className="horosa-script-keep" onClick={()=>{ setHits(null); onAt({ book: h.bookId, mine: false, chapter: h.chapter, paragraph: h.paragraph }); }}>
								<b>《{h.bookTitle}》{h.chapterTitle}</b><span>…{snippetTail(h.before, 12)}<mark>{rareSafeText(h.match)}</mark>{snippetHead(h.after, 16)}…</span>
							</button></li>
						))}
					</ul>
				) : null}
				{!hits && busy ? <XQState status="loading" title="正在取原文…" layout="inline" /> : null}
				{!hits && err ? <XQState status="error" title="原文没取到" error={err} onRetry={load} layout="inline" /> : null}
				{!hits && !busy && !err && book && data ? (
					<React.Fragment>
						<div className="dianji-peek-head horosa-script-keep"><b>《{book.title}》</b><span>{data.title}{p >= 0 && nums[p] ? ` · 第 ${nums[p]} 段` : ''}</span></div>
						<div className="dianji-peek-acts">
							<XQSegmented name="dianji-peek-fmt" aria-label="复制出处写法" value={fmt} options={DIANJI_CITE_FORMATS.map((k)=>({ value: k, label: DIANJI_CITE_FORMAT_LABELS[k] }))} onChange={(e)=>setFmt(e.target.value)} />
							<XQButton size="small" onClick={copy}>复制这段带出处</XQButton>
							{onInsertQuote ? <XQButton size="small" onClick={insertQuote} title="选中的字(没选就是定位的那一段)连同〔典N〕接到输入框末尾">引到输入框</XQButton> : null}
							<XQButton size="small" type="primary" onClick={()=>onOpenFull(at)}>在典籍里打开</XQButton>
						</div>
						{src ? <p className="dianji-peek-cite horosa-script-keep">{formatDianjiCitation(src, fmt)}</p> : null}
						<p className="dianji-side-hint dianji-peek-tip">选中几个字点「引到输入框」(也可以直接拖进去),就能拿这段原文提问。</p>
						<div className="dianji-peek-text horosa-script-keep" ref={boxRef}>
							{blocks.map((b, i)=>(
								<div key={i} data-peek-p={i} className={`dianji-peek-p${i === p ? ' is-target' : ''}`}><BlockView block={b} /></div>
							))}
						</div>
					</React.Fragment>
				) : null}
			</div>
		</XQDrawer>
	);
}
