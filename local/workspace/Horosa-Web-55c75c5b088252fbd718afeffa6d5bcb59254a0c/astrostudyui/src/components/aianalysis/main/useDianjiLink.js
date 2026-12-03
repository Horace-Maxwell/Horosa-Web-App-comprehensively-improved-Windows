import React from 'react';
import { message } from 'antd';
import { registerWorkspaceUi, getWorkspaceUi } from '../../../utils/aiTools/workspaceBridge';
import { parseCiteKey, requestOpenDianjiAt } from '../../../utils/dianjiCiteLinks';
import { saveAiAnswerToNote, restoreAiAnswerLink, citeToAiAnalysis, citeKeyOf } from '../../../utils/dianjiCite';
import { citationName, buildCitationText } from '../../../utils/dianjiText';
import { takePendingDianjiAsk, DIANJI_ASK_EVENT } from '../../../utils/dianjiAsk';
import { ensureScriptConverter, scriptMatchKey } from '../../../utils/scriptMode';
import { citeHeadOf } from '../../../utils/dianjiReanchor';

// AI 分析页与典籍的双向打通(放在一处,主页只接几个值):
//   · citeNos:用户引过的古籍原文按永久编号〔典N〕列好,回答里的编号据此变成可点的引文芯片、逐字核对;
//   · peek:右侧「典籍」抽屉看到哪一卷哪一段(点芯片 / 书名打开,不离开对话);
//   · 书上「问 AI」带来的问题预填进输入框(不替用户发出);
//   · askCites:这次对话挂着的、从书上「问 AI」来的引文 —— 回答可以「存到典籍笔记」,存回书上那一处。
export default function useDianjiLink({ materials, referenceIds, setPrompt }){
	const [peek, setPeek] = React.useState(null);
	const [foldReady, setFoldReady] = React.useState(false);
	React.useEffect(()=>{
		let dead = false;
		Promise.resolve().then(()=>ensureScriptConverter()).then(()=>{ if(!dead){ setFoldReady(true); } }).catch(()=>{});
		return ()=>{ dead = true; };
	}, []);
	const fold = React.useMemo(()=>(foldReady ? (s)=>scriptMatchKey(s, { anyScript: true }) : null), [foldReady]);
	const citeNos = React.useMemo(()=>{
		const out = {};
		(materials || []).forEach((m)=>{ if(m && Number.isInteger(m.citeNo) && m.citeKey){ out[m.citeNo] = { key: m.citeKey, name: m.name || '', text: m.extractedText || '' }; } });
		return out;
	}, [materials]);
	const askCites = React.useMemo(()=>{
		const refs = new Set(referenceIds || []);
		return (materials || []).filter((m)=>m && m.noteAnchor && refs.has(`material:${m.id}`));
	}, [materials, referenceIds]);
	// 点芯片 / 书名:在抽屉里打开(主页登记这个能力;别的页面没有它时退回切到典籍页)。
	// 带上引文原文的开头:书库重建后段号变了,抽屉 / 阅读页按原文找回那一段
	const matRef = React.useRef(materials);
	matRef.current = materials;
	React.useEffect(()=>registerWorkspaceUi({
		openDianjiPeek: (key)=>{
			const at = parseCiteKey(key);
			if(!at){ return false; }
			const m = (matRef.current || []).find((x)=>x && x.citeKey === key);
			const head = m ? citeHeadOf(m.extractedText) : '';
			setPeek(head ? { ...at, text: head } : at);
			return true;
		},
	}), []);
	// 书上「问 AI」的问题:页面开着当场填;没开时打开后取
	React.useEffect(()=>{
		// 接在输入框已有的字后面(不覆盖用户打了一半的问题;与抽屉「引到输入框」同一做法)
		const take = ()=>{ const p = takePendingDianjiAsk(); if(p && p.prompt){ setPrompt((prev)=>(prev && `${prev}`.trim() ? `${prev}${/\s$/.test(prev) ? '' : '\n'}${p.prompt}` : p.prompt)); } };
		take();
		window.addEventListener(DIANJI_ASK_EVENT, take);
		return ()=>window.removeEventListener(DIANJI_ASK_EVENT, take);
	}, [setPrompt]);
	// 抽屉里「引到输入框」:那一段先存成引文(拿永久编号),再把「原文」〔典N〕接到输入框末尾(不替用户发出)
	// 页面卸载后回包不再写输入框(每次引用都是接在末尾,先后两次都要,不按「只认最新」丢弃)
	const liveRef = React.useRef(true);
	React.useEffect(()=>()=>{ liveRef.current = false; }, []);
	const insertQuote = React.useCallback(async ({ at, quote, paraText, no, src })=>{
		try{
			const r = await citeToAiAnalysis({
				key: citeKeyOf({ book: at.book, mine: at.mine, chapter: at.chapter, from: at.paragraph, to: at.paragraph }),
				name: citationName({ title: src.title, chapterTitle: `${src.chapterTitle} 第 ${no} 段` }),
				text: buildCitationText({ ...src, paragraphs: [paraText], from: no - 1 }),
			});
			const dead = !liveRef.current;
			if(dead){ return; }
			setPrompt((prev)=>`${prev ? `${prev}${/\s$/.test(prev) ? '' : '\n'}` : ''}「${quote}」〔典${r.citeNo}〕`);
			message.success(`已引到输入框(〔典${r.citeNo}〕)`);
		}catch(e){ message.error('没能引:本机存储写不进'); }
	}, [setPrompt]);
	const openFull = React.useCallback((at)=>{
		const ui = getWorkspaceUi() || {};
		setPeek(null);
		requestOpenDianjiAt(at, typeof ui.navigate === 'function' ? (k)=>ui.navigate(k) : null);
	}, []);
	// 回答存回书上那一处的批注;question = 这条回答前面那条提问
	const saveAnswer = React.useCallback(async (answer, question, cite)=>{
		try{
			const r = await saveAiAnswerToNote({ answer, question, cite });
			const { title: bookTitle = '' } = cite.noteAnchor || {};
			if(r.duplicate){ message.info(`《${bookTitle || ''}》那一处已经存着这一条解释了`); return r; }
			if(r.replaced){
				// 那一处原来挂着另一条解释:换成这一条,给撤销(原来那条的全文一直在资料库里)
				const key = `dianji-ai-replace-${r.note.id}`;
				message.open({ key, type: 'success', duration: 8, content: <span>已存到《{bookTitle || ''}》那一处,换掉了原来挂着的那条解释(原来那条仍在资料库里) <a href="#" role="button" onClick={(e)=>{ e.preventDefault(); const u = restoreAiAnswerLink(r.note.id, r.replaced); message.destroy(key); if(u.ok){ message.success('已换回原来那条解释'); }else{ message.error('没能换回:本机存储写不进'); } }}>撤销</a></span> });
				return r;
			}
			message.success(`已存到《${bookTitle || ''}》那一处的批注;到典籍「笔记」里看`);
			return r;
		}catch(e){
			const code = e && e.message;
			message.error(code === 'dianji.note.full' ? '批注已满 3000 条:先到典籍「笔记」里删掉一些' : '没能存:本机存储写不进');
			return null;
		}
	}, []);
	return { citeNos, fold, peek, setPeek, openFull, askCites, saveAnswer, insertQuote };
}
