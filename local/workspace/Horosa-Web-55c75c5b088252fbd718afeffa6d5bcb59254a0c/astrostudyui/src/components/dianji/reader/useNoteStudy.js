import React from 'react';
import { message } from 'antd';
import { fetchDianjiChapter } from '../../../services/dianji';
import { saveClaim, matchClaimFromSource, VERIFY_CLAIMS_MAX } from '../../../utils/verify/verifyStore';
import { draftFromQuote, statementForKind, withQuoteCriteria } from '../../../utils/verify/claimDraft';
import { resolveAnchor } from '../../../utils/dianjiNotes';
import { splitParagraphs, buildCitationText, citationName } from '../../../utils/dianjiText';
import { citeToAiAnalysis, citeKeyOf, saveAiAnswerToNote, restoreAiAnswerLink, citeErrorText } from '../../../utils/dianjiCite';
import { quoteWithCitation } from '../../../utils/dianjiCiteFormat';
import { checkQuote } from '../../../utils/dianjiQuoteCheck';
import { copyTextSmart } from '../../../utils/clipboardText';
import { requestDianjiAsk, DIANJI_ASK_QUESTIONS } from '../../../utils/dianjiAsk';
import { askInPlace, inPlaceQuestion, inPlaceAnswerParas } from '../../../utils/dianjiAskInPlace';
import { ensureScriptConverter, scriptMatchKey } from '../../../utils/scriptMode';
import { getWorkspaceUi } from '../../../utils/aiTools/workspaceBridge';
import { blockLabel, blockPlain, blocksFromParagraphs, displayNumbers, sourceText } from './blocks';

// 研读笔记本:右栏「笔记」里每张摘句卡上的「拿去验证 / 问 AI / 复制带出处」。
// 起断语与选中工具条「验证这句」同一条路(同一处原文已有断语就打开那条,不重复建);问法三种与验证页同一份。
// 问 AI:就地答的(这句怎么理解 / 转成可验证的命题 / 自己问)只带这一处所在的那一段原文,用 AI 分析页选中的模型;
// 要命盘或全库的(套到当前命盘 / 各书怎么说)照旧把引文挂进 AI 分析的参考、预填问题切过去(不替用户发出)。
// 别的卷的笔记:按需取那一卷的正文、按原文找回那一段(找不回就说找不回,不拿别的段顶替)。
// ready = 阅读器手里的正文就是这一卷的(换卷途中新数据还没到时为假:这时一律按别的卷走、按需取,不拿上一卷的正文解析)。
// 不是 React 钩子(里面不调钩子):阅读器每次渲染现做一份,函数都按当时的参数算。

const EMPTY = [];
// 断语按「书 · 是否我的藏书 · 卷」分组:每张卡只在自己那一卷的几条里找,不必每次都扫一遍整个断语库
const CLAIM_INDEX = new WeakMap();
function claimIndex(list){
	if(!Array.isArray(list)){ return null; }
	let idx = CLAIM_INDEX.get(list);
	if(!idx){
		idx = new Map();
		list.forEach((c)=>{
			const s = c && c.source;
			if(!s || !s.book){ return; }
			const k = `${s.book}|${s.mine ? 1 : 0}|${s.chapter}`;
			if(!idx.has(k)){ idx.set(k, []); }
			idx.get(k).push(c);
		});
		CLAIM_INDEX.set(list, idx);
	}
	return idx;
}
const claimKey = (n)=>`${n.book}|${n.mine ? 1 : 0}|${n.chapter}`;
// 取卷失败分两种:这一卷已经不在了(书库更新后卷目变了,再试也不会好)/ 一时没取到
const fetchFailCode = (e)=>(/not_found/.test(`${(e && e.message) || ''}`) ? 'gone' : 'chapter');

export default function useNoteStudy({ book, mine, idx, ready = true, chapterTitle, notesApi, blocks, nums, plainTexts, localChapters, verifyClaims, citeBase, citeSrc, citeFormat, openClaim }){
	const title = (n)=>n.title || (book ? book.title : '');
	const sourceOfNote = (n)=>({ book: n.book, mine: !!n.mine, chapter: n.chapter, title: title(n), chapterTitle: n.chapterTitle || '', page: n.page || '', anchor: n.anchor });
	const here = (n)=>!!(n && ready && n.chapter === idx);
	const inChapter = (n)=>{ const m = claimIndex(verifyClaims); return (m && m.get(claimKey(n))) || EMPTY; };
	// 用一句原文起一条断语;go = 起好了就切到「验证」页;crit = 卡上就地填的判据(见 withQuoteCriteria,可空)。回 { ok, existed, id }
	// texts = 这一卷各段原文(给了就按原文找回两边的锚点再认是不是同一处)。
	// 同一处已有断语:不另起,打开那一条;从起断语表单来的(带 crit)即使点的是「先存着」也打开,并说明刚填的没写进去
	const startClaim = (source, quote, kind, go = true, crit = null, texts = null)=>{
		const had = matchClaimFromSource(verifyClaims, source, quote, texts);
		if(had){
			if(go || crit){ message.info(crit ? '这一句已经有断语了:刚填的没写进去,打开那一条,在那里改' : '这一句已经有断语了,打开那一条'); openClaim(had.id); }
			return { ok: true, existed: true, id: had.id };
		}
		const claim = crit ? withQuoteCriteria(draftFromQuote({ quote, source }), crit) : draftFromQuote({ quote, source });
		if(kind && kind !== 'association'){ claim.statements = [statementForKind(claim.statements[0], kind)]; }
		const r = saveClaim({ title: claim.title, claim, source, quote });
		if(r.full){ message.warning(`断语库已满 ${VERIFY_CLAIMS_MAX} 条:先到「验证」页删掉一些`); return { ok: false }; }
		if(!r.ok || !r.entry){ message.error('没能起断语:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); return { ok: false }; }
		if(go){ openClaim(r.entry.id); }else{ message.success('已存成断语:到「验证」页补条件、结果再跑'); }
		return { ok: true, existed: false, id: r.entry.id };
	};
	const claimNote = (n, kind, go, crit)=>(n && n.anchor && n.anchor.exact ? startClaim(sourceOfNote(n), n.anchor.exact, kind, go, crit, here(n) ? notesApi.texts : null) : { ok: false });
	// 这一卷(笔记所在那一卷)已经起过的断语:起新的之前看一眼,免得同一个意思起两条
	const chapterClaims = (n)=>(n ? inChapter(n) : EMPTY);
	const claimFor = (n)=>{
		if(!n || !n.anchor || !n.anchor.exact){ return null; }
		const list = inChapter(n);
		return list.length ? matchClaimFromSource(list, sourceOfNote(n), n.anchor.exact, here(n) ? notesApi.texts : null) : null;
	};

	// 这条笔记所在的那一块:{ para, start, end(在那一块原文里的字位), paragraph(整理后的纯文字), texts(这一卷各块纯文字),
	// paraNo(段号;篇名 / 题署为 0), label(「第 3 段」/「篇名」), labels(这一卷各块怎么叫), head(所在那一篇的篇名), chapterTitle }。
	// 找不回 → null;那一卷取不到 → 抛 Error('gone' | 'chapter')
	const passageOf = async (n)=>{
		if(!n || !n.anchor){ return null; }
		let bl;
		let texts;
		let plain;
		let ct = n.chapterTitle || '';
		if(here(n)){
			bl = blocks || EMPTY;
			texts = notesApi.texts;
			plain = plainTexts;
			ct = chapterTitle;
		}else{
			if(mine){
				const c = (localChapters || [])[n.chapter];
				if(!c){ throw new Error('gone'); }
				bl = blocksFromParagraphs(splitParagraphs(c.text));
			}else{
				let d = null;
				try{ d = await fetchDianjiChapter(book.id, n.chapter, 'reading'); }catch(e){ throw new Error(fetchFailCode(e)); }
				bl = d && Array.isArray(d.blocks) ? d.blocks : EMPTY;
			}
			texts = bl.map(sourceText);
			plain = bl.map(blockPlain);
		}
		const at = resolveAnchor(n.anchor, texts);
		if(!at || at.status === 'lost'){ return null; }
		const no = displayNumbers(bl);
		const labels = bl.map((b, i)=>blockLabel(b, no[i]));
		let h = -1;
		bl.forEach((b, i)=>{ if(b.k === 'h' && i <= at.para){ h = i; } });
		return { para: at.para, start: at.start, end: at.end, paragraph: plain[at.para] || '', texts: plain, paraNo: no[at.para] || 0, label: labels[at.para] || '', labels, head: h >= 0 ? plain[h] : '', chapterTitle: ct };
	};
	// 别的卷(或换卷途中)的出处:与本卷同一套字段(版本、数字文本许可、篇名都带上),不因为不在这一卷就缺项
	const srcOf = (n, p)=>({ ...citeBase, chapterTitle: (p && p.chapterTitle) || n.chapterTitle || '', head: p ? p.head : '', edition: book ? book.edition : '', page: n.page || '', license: book && book.source ? book.source.license : '' });
	const ask = async (n, key, free, signal)=>{
		const exact = n && n.anchor ? n.anchor.exact : '';
		const question = inPlaceQuestion(key, exact, free);
		let p = null;
		try{ p = await passageOf(n); }catch(e){ return { ok: false, error: e && e.message === 'gone' ? 'gone' : 'chapter', question }; }
		if(!p){ return { ok: false, error: 'lost', question }; }
		let fold = null;
		try{ await ensureScriptConverter(); fold = (s)=>scriptMatchKey(s, { anyScript: true }); }catch(e){ fold = null; }
		let r;
		try{
			r = await askInPlace({ title: title(n), chapterTitle: p.chapterTitle, paraNo: p.paraNo, label: p.label, paragraph: p.paragraph, exact, question, para: p.para, texts: p.texts, fold, signal });
		}catch(e){ r = { ok: false, answer: '', model: '', error: (e && e.message) || 'error', checks: [] }; }
		return { ...r, question, label: p.label, labels: p.labels };
	};
	// 回答里核对过的一句,点了跳回本卷那一处:按原文现找(书库 / 藏书变过,记下的块序可能已经不对),先看记下的那一块,对不上再逐段找
	const locate = (n, text, para)=>{
		if(!here(n)){ return -1; }
		let fold = null;
		try{ fold = (s)=>scriptMatchKey(s, { anyScript: true }); }catch(e){ fold = null; }
		const list = plainTexts || EMPTY;
		const hit = (t)=>{ try{ return !!checkQuote(text, t || '', fold).ok; }catch(e){ return false; } };
		if(para >= 0 && hit(list[para])){ return para; }
		return list.findIndex(hit);
	};
	// 回答存回书上:挂到这条笔记上(按笔记 id 找;那一处原来挂着别的解释就换成这一条,给撤销)
	const saveAnswer = async (n, answer, question)=>{
		const cite = { noteAnchor: { book: n.book, mine: !!n.mine, chapter: n.chapter, title: title(n), chapterTitle: n.chapterTitle, page: n.page, anchor: n.anchor }, name: citationName({ title: title(n), chapterTitle: n.chapterTitle }), citeKey: '' };
		try{
			// 存去掉 Markdown 记号的那份(与面板上显示的同一份):卡上「AI 解释」的摘录不露 ### 与 **
			const clean = inPlaceAnswerParas(answer).join('\n\n') || `${answer || ''}`;
			const r = await saveAiAnswerToNote({ answer: clean, question, cite, noteId: n.id });
			if(r.duplicate){ message.info('这条笔记上已经存着这一条解释了'); return true; }
			if(r.replaced){
				const k = `dianji-study-replace-${r.note.id}`;
				message.open({ key: k, type: 'success', duration: 8, content: <span>已存回书上,换掉了这条笔记原来挂着的解释(原来那条仍在资料库里) <a href="#" role="button" onClick={(e)=>{ e.preventDefault(); const u = restoreAiAnswerLink(r.note.id, r.replaced); message.destroy(k); if(u.ok){ message.success('已换回原来那条解释'); }else{ message.error('没能换回:本机存储写不进'); } }}>撤销</a></span> });
				return true;
			}
			message.success('已存回书上:卡上写着「AI 解释」,正文里这几个字下面带虚线');
			return true;
		}catch(e){
			const code = e && e.message;
			message.error(code === 'dianji.note.full' ? '批注已满 3000 条:先删掉一些' : (code === 'dianji.note.gone' ? '这条笔记已经删了,回答没存(要留就重新划线再存)' : '没能存:本机存储写不进'));
			return false;
		}
	};
	// 到 AI 分析页问(要命盘 / 全库的问法,或就地答完了想接着聊):引文挂进参考,预填问题切过去(不替用户发出)。
	// carry = { question, answer }:就地问过的那一次连问带答写进预填,到那边是接着问、不是从头问(自己问的问题也不丢)
	const askElsewhere = async (n, key, carry)=>{
		let p = null;
		try{ p = await passageOf(n); }catch(e){ message.error(e && e.message === 'gone' ? '这一卷已经不在书里了(书库更新后卷目变了)' : '没取到那一卷的正文:稍后再试'); return; }
		if(!p){ message.error('原处找不到这段原文了:书库更新后段落变了'); return; }
		const exact = n.anchor.exact;
		const span = [p.start, p.end];
		const t = title(n);
		const noteAnchor = { book: n.book, mine: !!n.mine, chapter: n.chapter, title: t, chapterTitle: p.chapterTitle, page: n.page, anchor: n.anchor, paraNo: p.paraNo };
		try{
			const r = await citeToAiAnalysis({
				key: citeKeyOf({ book: n.book, mine: n.mine, chapter: n.chapter, from: p.para, to: p.para, span }),
				name: citationName({ title: t, chapterTitle: `${p.chapterTitle} ${p.label}` }),
				text: `${buildCitationText({ ...citeBase, chapterTitle: p.chapterTitle, paragraphs: [p.paragraph], ...(p.paraNo > 0 ? { from: p.paraNo - 1 } : {}) })}\n\n【问到的是这几个字】「${exact}」`,
				noteAnchor,
				citeSrc: here(n) ? citeSrc(p.para, p.start) : srcOf(n, p),
			});
			const quote = `「${exact}」〔典${r.citeNo}〕(《${t}》${p.chapterTitle} ${p.label})`;
			const ui = getWorkspaceUi() || {};
			const nav = typeof ui.navigate === 'function' ? (k)=>ui.navigate(k) : null;
			if(carry && carry.answer){
				const ans = `${carry.answer}`.trim();
				requestDianjiAsk(`关于${quote},刚才在典籍里就地问过一次(只带了这一段原文):\n问:${`${carry.question || ''}`.trim()}\n答:${ans.length > 1200 ? `${ans.slice(0, 1200)}…` : ans}\n\n接着问:`, nav);
				return;
			}
			const q = DIANJI_ASK_QUESTIONS.find((x)=>x.key === key);
			requestDianjiAsk(q ? q.text(quote) : `关于这段原文:${quote}\n`, nav);
		}catch(e){ message.error(citeErrorText(e, '这段原文')); }
	};
	const copy = async (n)=>{
		if(!n || !n.anchor){ return; }
		const at = here(n) ? resolveAnchor(n.anchor, notesApi.texts) : null;
		let src;
		if(at && at.status !== 'lost'){ src = citeSrc(at.para, at.start); }else{
			let p = null;
			try{ p = await passageOf(n); }catch(e){ p = null; }
			src = srcOf(n, p);
		}
		const ok = await copyTextSmart(quoteWithCitation(n.anchor.exact, src, citeFormat));
		if(ok){ message.success('已复制(带出处)'); }else{ message.error('没能复制'); }
	};
	// here(n) = 这条笔记在阅读器手里这一卷(换卷途中为假);category = 这本书的门类(起断语表单按它给默认技法)
	return { startClaim, claimNote, claimFor, chapterClaims, ask, locate, saveAnswer, askElsewhere, copy, openClaim, here, category: book ? book.category || '' : '' };
}
