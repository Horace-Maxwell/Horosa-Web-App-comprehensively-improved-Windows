import React from 'react';
import { message } from 'antd';
import { XQButton, XQInput, XQModal, XQSegmented, XQState } from '../../xq-ui';
import { AI_ANALYSIS_STORES, getStoreRecord } from '../../../utils/aiAnalysisStore';
import { copyTextSmart } from '../../../utils/clipboardText';
import { DIANJI_NOTE_COLORS, DIANJI_NOTE_COLOR_LABELS, DIANJI_NOTE_TEXT_MAX, noteTagCounts, normalizeTags } from '../../../utils/dianjiNotes';
import { leafText } from '../../../utils/dianjiCiteFormat';
import { NoteStudyBar, NoteClaimForm, NoteAskPanel, ClaimList, nextAskNonce } from './DianJiNoteStudy';
import { focusIsLost, focusSoft } from '../../../utils/focusReturn';
import { matchesUserQuery } from '../../../utils/scriptMode';
import { revealInScroller } from '../../../utils/revealInScroller';

// 阅读器右栏「笔记」页:这本书的划线、批注(含存回的 AI 解释)与整段收藏(摘句)。
// 按颜色 / 标签筛;点一条跳回原处;批注就地改;原处找不到了(书库更新后段落变了且原文也找不到)的单列、照样可读可删。
// 做法同文献管理软件阅读器常见的批注侧栏(按颜色 / 标签过滤,点击跳转)。
// showBook = 跨书的笔记本(卡片写书名、按最近改动排);否则是一本书的(写卷名、按书里的先后排)
// paraNoOf(n) = 这条批注现在在页边第几段(阅读器按当前卷的段号现算;笔记页没有正文,用记下时的段号)
// study = 研读笔记本(阅读器给):有原文的卡多一行「拿去验证 · 问 AI · 复制带出处」,点开的那一块就地展开在卡下(一次只开一张卡的一块)
// onOpenPara(para) = 跳到本卷第几块(AI 回答里核对过的引文,点了跳过去)
// 阅读器里(给了 study)多三样:看「本卷 / 本书」、在笔记里找(简繁互认,与笔记页同一判法)、这本书起过的断语(claims;点了到验证页打开)
export const NOTES_MARKS_PAGE = 60;

// 存回书上的 AI 解释:卡上只摘 300 字,「看全文」从资料库读那份完整回答(就地弹出,不离开阅读)
function AiAnswerModal({ note, onClose }){
	const [st, setSt] = React.useState({ loading: true });
	const id = note && note.ai ? note.ai.materialId : '';
	React.useEffect(()=>{
		let dead = false;
		if(!id){ return undefined; }
		setSt({ loading: true });
		getStoreRecord(AI_ANALYSIS_STORES.materials, id).then((m)=>{ if(!dead){ setSt({ text: m ? `${m.extractedText || ''}` : null, name: m ? m.name : '' }); } })
			.catch(()=>{ if(!dead){ setSt({ err: true }); } });
		return ()=>{ dead = true; };
	}, [id]);
	const q = note && note.ai ? note.ai.question : '';
	return (
		<XQModal open={!!note} title="AI 解释 · 全文" onCancel={onClose} width={680} destroyOnClose
			footer={[st.text ? <XQButton key="copy" onClick={()=>copyTextSmart(st.text).then((ok)=>(ok === false ? message.error('没能复制') : message.success('已复制'))).catch(()=>message.error('没能复制'))}>复制全文</XQButton> : null, <XQButton key="ok" type="primary" onClick={onClose}>关闭</XQButton>].filter(Boolean)}>
			<div className="dianji-draft">
				{q ? <p className="dianji-draft-hint">问:{q}</p> : null}
				{st.loading ? <XQState status="loading" title="正在读…" layout="inline" /> : null}
				{st.err ? <XQState status="error" title="没读到" error="本机存储不可用" layout="inline" /> : null}
				{!st.loading && !st.err && st.text === null ? <p className="dianji-warn" role="status">这份 AI 解释的全文已经不在资料库里了(可能在 AI 分析的「资料」里删掉了);卡上的摘录照旧保留。</p> : null}
				{st.text ? <div className="dianji-ai-full horosa-script-keep" tabIndex={0} aria-label="AI 解释全文">{st.text}</div> : null}
			</div>
		</XQModal>
	);
}

export default function DianJiNotesPanel({ notes, marks, chapter, lost, moved, activeId, onOpen, onSave, onRemove, onOpenMark, onDropMark, onExport, onSendToAi, onOpenAiAnswer, paraNoOf, showBook = false, study = null, onOpenPara = null, claims = null, focusClaims = 0, onClaimsFocused = null }){
	const [color, setColor] = React.useState('');
	const [tag, setTag] = React.useState('');
	const [editId, setEditId] = React.useState('');
	const [draft, setDraft] = React.useState({ note: '', tags: '' });
	const [aiNote, setAiNote] = React.useState(null);
	const [allMarks, setAllMarks] = React.useState(false);
	// { id, mode: 'claim' | 'ask', key, ask(这一下点问法给的号;面板认掉后清零), focusChip(经问题条 / 帮我拆打开), back('claim' = 从起断语表单来的) }
	const [studyOpen, setStudyOpen] = React.useState(null);
	const listRef = React.useRef(null);
	// 起断语表单填到一半的(按笔记 id):切去「问 AI 帮我拆」再回来接着填;收起或存好了就丢
	const claimDrafts = React.useRef(new Map());
	const focusInCard = (id, sel)=>{
		setTimeout(()=>{
			const root = listRef.current;
			if(!root || !focusIsLost()){ return; }
			const card = Array.from(root.querySelectorAll('[data-note]')).find((el)=>el.getAttribute('data-note') === id);
			const t = card && (card.querySelector(sel) || card.querySelector('.dianji-notecard-study button'));
			if(t){ focusSoft(t); }
		}, 0);
	};
	// 收起 / 存好断语:展开的那块卸掉后焦点掉到页面上 —— 交回这张卡研读行里的那个按钮(起好断语后是换上来的「断语 · …」);
	// 读者已经点到别处去了(焦点没丢)、或已经切到「验证」页(left)就不动。从起断语表单去问的,收起回答回到表单、焦点回「问 AI 帮我拆」
	const closeStudy = (id, mode, left = false)=>{
		const cur = studyOpen;
		if(mode === 'ask' && cur && cur.id === id && cur.back === 'claim'){
			setStudyOpen({ id, mode: 'claim' });
			focusInCard(id, '[data-study="split"]');
			return;
		}
		if(mode === 'claim'){ claimDrafts.current.delete(id); }
		setStudyOpen(null);
		if(!left){ focusInCard(id, `[data-study="${mode}"]`); }
	};
	const openAsk = (id, key, extra)=>setStudyOpen((cur)=>({ id, mode: 'ask', key, ask: nextAskNonce(), back: cur && cur.id === id ? cur.back : undefined, ...(extra || {}) }));
	// 面板接到号就认掉:之后卡片藏起再露出、面板重新挂上,不会再拿这个号自己问一次;「焦点给选中的问法」也只用这一次
	// (卡被筛掉再露出时不再把焦点从筛选条上拉走)
	const consumeAsk = (nonce)=>setStudyOpen((o)=>(o && o.ask === nonce ? { ...o, ask: 0, focusChip: false } : o));
	// 起断语表单的草稿只在「去问 AI 帮我拆、再回来」这一来回里留着:表单以任何方式收起(表头收起、研读行再点、去开别的卡)就丢
	React.useEffect(()=>{
		const keep = studyOpen && (studyOpen.mode === 'claim' || studyOpen.back === 'claim') ? studyOpen.id : null;
		Array.from(claimDrafts.current.keys()).forEach((id)=>{ if(id !== keep){ claimDrafts.current.delete(id); } });
	}, [studyOpen]);
	const openAi = onOpenAiAnswer || setAiNote;
	const reader = !showBook && !!study;
	// 看本卷还是本书:打开时本卷有笔记就先看本卷(读着这一卷),没有就看本书
	const [scope, setScope] = React.useState(()=>(reader && ((notes || []).some((n)=>n.chapter === chapter) || (marks || []).some((m)=>m.chapter === chapter)) ? 'chapter' : 'book'));
	const [q, setQ] = React.useState('');
	const word = q.trim();
	// 状态栏「本书断语」点进来:看本书、清掉筛选,画好后滚到断语那一节
	const claimsHead = React.useRef(null);
	const [wantClaims, setWantClaims] = React.useState(0);
	React.useEffect(()=>{
		if(!focusClaims){ return; }
		setScope('book'); setColor(''); setTag(''); setQ('');
		setWantClaims((x)=>x + 1);
		if(onClaimsFocused){ onClaimsFocused(); }
	}, [focusClaims, onClaimsFocused]);
	// 只滚侧栏自己(不用 scrollIntoView:它会把工作区外层一起滚走,窄布局下整页被带偏)
	React.useEffect(()=>{ const h = claimsHead.current; if(wantClaims && h){ revealInScroller(h, h.closest ? h.closest('.dianji-app') : null, { align: 'start' }); } }, [wantClaims]);
	const inScope = (x)=>!reader || scope !== 'chapter' || x.chapter === chapter;
	const hasWord = (parts)=>!word || parts.some((p)=>matchesUserQuery(`${p || ''}`, word, { anyScript: true }));
	const scopeNotes = (notes || []).filter(inScope);
	const scopeMarks = (marks || []).filter(inScope);
	const tags = noteTagCounts(scopeNotes);
	const lostSet = React.useMemo(()=>new Set(lost || []), [lost]);
	const movedSet = React.useMemo(()=>new Set(moved || []), [moved]);
	const shown = scopeNotes.filter((n)=>(!color || n.color === color) && (!tag || n.tags.indexOf(tag) >= 0) && hasWord([n.anchor && n.anchor.exact, n.note, n.chapterTitle, n.tags.join(' '), n.ai && n.ai.excerpt]))
		.sort(showBook ? ((a, b)=>b.updatedAt - a.updatedAt) : ((a, b)=>(a.chapter - b.chapter) || ((a.anchor ? a.anchor.para : 0) - (b.anchor ? b.anchor.para : 0)) || ((a.anchor ? a.anchor.start : 0) - (b.anchor ? b.anchor.start : 0))));
	const counts = {};
	scopeNotes.forEach((n)=>{ if(n.color){ counts[n.color] = (counts[n.color] || 0) + 1; } });
	// 换看本卷 / 本书后,选着的颜色或标签在这一范围里没有了(筛选芯片不画)→ 一并取消,否则列表空着、也看不出筛着什么
	const colorGone = !!color && !counts[color];
	// 标签芯片只列前 12 个;正在筛的标签排到 12 名以外(如改了某条笔记的标签后排名变动)仍补列出来、筛选不丢。
	// 范围里已没有这个标签(换了范围 / 删了标签)才取消 —— 看不见的筛选状态一律不留
	const activeTag = tag ? tags.find((t)=>t.tag === tag) : null;
	const tagChips = activeTag && tags.slice(0, 12).indexOf(activeTag) < 0 ? [...tags.slice(0, 12), activeTag] : tags.slice(0, 12);
	const tagGone = !!tag && !activeTag;
	React.useEffect(()=>{ if(colorGone){ setColor(''); } if(tagGone){ setTag(''); } }, [colorGone, tagGone]);
	const startEdit = (n)=>{ setEditId(n.id); setDraft({ note: n.note, tags: n.tags.join(' ') }); };
	// 存不进时编辑框留着、打的字不丢(onSave 回 false / { ok:false } 算没存成)
	const commit = (n)=>{
		const r = onSave({ ...n, note: draft.note.trim(), tags: normalizeTags(draft.tags) });
		if(r === false || (r && r.ok === false)){ return; }
		setEditId('');
	};
	const filtered = !!(color || tag);
	const shownMarks = filtered ? [] : scopeMarks.filter((m)=>hasWord([m.text, m.chapterTitle]));
	const shownClaims = reader && claims && !filtered ? claims.filter((c)=>(scope !== 'chapter' || (c.source && c.source.chapter === chapter)) && hasWord([c.quote, c.title, c.source && c.source.chapterTitle])) : [];
	const narrowed = filtered || !!word;
	const sendLabel = narrowed ? '把筛出的这些发给 AI' : (showBook ? '把这些笔记发给 AI' : (reader && scope === 'chapter' ? '把本卷笔记发给 AI' : '把本书笔记发给 AI'));
	// 导出也写明导出的是哪些(本卷 / 本书 / 筛出的),文件名与标题跟着写
	const exportScope = narrowed ? 'filtered' : (reader && scope === 'chapter' ? 'chapter' : 'book');
	const exportLabel = narrowed ? '导出筛出的(Markdown)' : (showBook ? '导出 Markdown' : (exportScope === 'chapter' ? '导出本卷笔记(Markdown)' : '导出本书笔记(Markdown)'));
	const where = (n)=>{ const pn = paraNoOf ? paraNoOf(n) : n.paraNo; return `《${n.title || n.book}》${n.chapterTitle ? ` ${n.chapterTitle}` : ''}${pn ? ` · 第 ${pn} 段` : ''}`; };
	const bookN = (notes || []).length + (marks || []).length;
	const chapterN = (notes || []).filter((n)=>n.chapter === chapter).length + (marks || []).filter((m)=>m.chapter === chapter).length;
	return (
		<section className="dianji-notes" aria-label="本书笔记">
			{reader && bookN ? (
				<div className="dianji-notes-top">
					<XQSegmented name="dianji-notes-scope" aria-label="看哪些笔记" value={scope} onChange={(e)=>setScope(e.target.value)} options={[{ value: 'chapter', label: `本卷 ${chapterN}` }, { value: 'book', label: `本书 ${bookN}` }]} />
					<XQInput size="small" allowClear value={q} onChange={(e)=>setQ(e.target.value)} placeholder="在笔记里找" aria-label="在笔记里找(原句、批注、标签、AI 解释;简繁都认)" />
				</div>
			) : null}
			<div className="dianji-notes-filter" role="group" aria-label="筛选笔记">
				<button type="button" className={`dianji-chipbtn${!filtered ? ' is-on' : ''}`} aria-pressed={!filtered} onClick={()=>{ setColor(''); setTag(''); }}>全部 {scopeNotes.length}</button>
				{DIANJI_NOTE_COLORS.filter((c)=>counts[c]).map((c)=>(
					<button key={c} type="button" className={`dianji-chipbtn${color === c ? ' is-on' : ''}`} aria-pressed={color === c} onClick={()=>setColor(color === c ? '' : c)}><i className={`dianji-dot is-${c}`} aria-hidden="true" />{DIANJI_NOTE_COLOR_LABELS[c]} {counts[c]}</button>
				))}
				{tagChips.map((t)=>(
					<button key={t.tag} type="button" className={`dianji-chipbtn${tag === t.tag ? ' is-on' : ''}`} aria-pressed={tag === t.tag} onClick={()=>setTag(tag === t.tag ? '' : t.tag)}>#{t.tag} {t.count}</button>
				))}
			</div>
			{reader && scope === 'chapter' && !chapterN && bookN ? <p className="dianji-side-hint">这一卷还没有笔记。<XQButton size="small" type="link" onClick={()=>setScope('book')}>看本书的 {bookN} 条</XQButton></p> : null}
			{word && !shown.length && !shownMarks.length && !shownClaims.length ? <p className="dianji-side-hint" role="status">{scope === 'chapter' && reader ? '本卷' : '这里'}的笔记里没有「{word}」。</p> : null}
			{!notes.length && !marks.length ? <p className="dianji-side-hint">在正文里选中几个字(键盘:段落右侧「⋯」→「选中整段」,或按 H),选区旁会出工具条:划线、写批注、问 AI、验证这句、加进词表、复制带出处。整段收藏:段落右侧「⋯」→「整段收藏」(或按 B)。</p> : null}
			<ul className="dianji-notes-list" ref={listRef}>
				{shown.map((n)=>{
					const isLost = lostSet.has(n.id);
					const here = !showBook && n.chapter === chapter;
					// 能不能跳回正文里那一段:还要阅读器手里的正文就是这一卷(换卷途中新一卷没到时不给跳)
					const jumpable = here && (!study || !study.here || study.here(n));
					const open = study && studyOpen && studyOpen.id === n.id && !isLost ? studyOpen : null;
					return (
						<li key={n.id} data-note={n.id} className={`dianji-notecard${n.id === activeId ? ' is-active' : ''}`}>
							<button type="button" className="dianji-notecard-quote horosa-script-keep" onClick={()=>onOpen(n)} disabled={isLost && here} title={isLost ? '书库更新后,原处找不到这段原文了' : '跳到原处'}>
								{n.color ? <i className={`dianji-dot is-${n.color}`} aria-hidden="true" /> : null}
								{n.anchor && n.anchor.exact ? `「${n.anchor.exact.length > 60 ? `${n.anchor.exact.slice(0, 60)}…` : n.anchor.exact}」` : '(整段)'}
							</button>
							{editId === n.id ? (
								<div className="dianji-notecard-edit">
									<XQInput.TextArea value={draft.note} onChange={(e)=>setDraft({ ...draft, note: e.target.value })} maxLength={DIANJI_NOTE_TEXT_MAX} autoSize={{ minRows: 2, maxRows: 8 }} aria-label="批注" />
									<XQInput size="small" value={draft.tags} onChange={(e)=>setDraft({ ...draft, tags: e.target.value })} placeholder="标签(空格隔开)" aria-label="标签" />
									<div className="dianji-notecard-acts"><XQButton size="small" type="primary" onClick={()=>commit(n)}>保存</XQButton><XQButton size="small" onClick={()=>setEditId('')}>取消</XQButton></div>
								</div>
							) : (n.note ? <p className="dianji-notecard-note">{n.note}</p> : null)}
							{n.ai ? (
								<div className="dianji-notecard-ai">
									<b>AI 解释</b>{n.ai.question ? <span>问:{n.ai.question}</span> : null}
									<p>{n.ai.excerpt}{n.ai.excerpt.length >= 300 ? '…' : ''}</p>
									{n.ai.materialId ? <XQButton size="small" type="link" onClick={()=>openAi(n)}>看全文</XQButton> : null}
								</div>
							) : null}
							<div className="dianji-notecard-meta">
								<span className="horosa-script-keep">{showBook ? `《${n.title || n.book}》${n.chapterTitle ? ` ${n.chapterTitle}` : ''}${n.mine ? ' · 我的藏书' : ''}` : (here ? '本卷' : n.chapterTitle)}{n.page ? ` · ${leafText(n.page)}` : ''}{(paraNoOf ? paraNoOf(n) : n.paraNo) ? ` · 第 ${paraNoOf ? paraNoOf(n) : n.paraNo} 段` : ''}</span>
								{isLost ? <span className="is-warn">原处找不到了</span> : null}
								{here && movedSet.has(n.id) ? <span className="is-warn" title="书库更新后,这段原文换了位置:按原文与前后文找回到现在这里">位置按原文找回,请核对</span> : null}
								{n.tags.map((t)=><span key={t} className="dianji-tag">#{t}</span>)}
							</div>
							{study && n.anchor && n.anchor.exact && !isLost && editId !== n.id ? <NoteStudyBar n={n} study={study} open={open} onOpen={setStudyOpen} /> : null}
							{open && open.mode === 'claim' ? <NoteClaimForm n={n} study={study} where={where(n)} draft={claimDrafts.current.get(n.id) || null} onDraft={(d)=>claimDrafts.current.set(n.id, d)} onClose={(left)=>closeStudy(n.id, 'claim', left)} onAskSplit={()=>openAsk(n.id, 'claim', { back: 'claim', focusChip: true })} /> : null}
							{open && open.mode === 'ask' ? <NoteAskPanel key={open.key} n={n} study={study} qkey={open.key} autoAsk={open.ask || 0} onConsumed={consumeAsk} focusChip={!!open.focusChip} onClose={()=>closeStudy(n.id, 'ask')} onOpenPara={jumpable ? onOpenPara : null} onSwitch={(k)=>openAsk(n.id, k, { focusChip: true })} /> : null}
							{editId === n.id ? null : (
								<div className="dianji-notecard-acts">
									<XQButton size="small" type="text" onClick={()=>startEdit(n)}>{n.note ? '编辑批注' : '写批注'}</XQButton>
									<XQButton size="small" type="text" danger onClick={()=>onRemove(n)}>删除</XQButton>
								</div>
							)}
						</li>
					);
				})}
			</ul>
			{shownClaims.length ? (
				<React.Fragment>
					<h4 className="dianji-notes-sub" ref={claimsHead}>{scope === 'chapter' ? '本卷' : '本书'}起过的断语 {shownClaims.length}</h4>
					<ClaimList claims={shownClaims} onOpen={study.openClaim} showChapter={scope !== 'chapter'} label="起过的断语" />
				</React.Fragment>
			) : null}
			{shownMarks.length ? (
				<React.Fragment>
					<h4 className="dianji-notes-sub">整段收藏 {shownMarks.length}</h4>
					<ul className="dianji-side-marks">
						{(allMarks ? shownMarks : shownMarks.slice(0, NOTES_MARKS_PAGE)).map((m)=>(
							<li key={`${m.mine ? 'm' : 'b'}:${m.book}:${m.chapter}:${m.paragraph}`}><button type="button" onClick={()=>onOpenMark(showBook ? m : { chapter: m.chapter, paragraph: m.paragraph, text: m.text })}><span className="horosa-script-keep">{m.text}</span><i className="horosa-script-keep">{showBook ? `《${m.title}》${m.chapterTitle ? ` ${m.chapterTitle}` : ''}` : (m.chapter === chapter ? '本卷' : m.chapterTitle)}</i></button>{onDropMark ? <XQButton size="small" type="text" onClick={()=>onDropMark(m)} aria-label="移出整段收藏">移出</XQButton> : null}</li>
						))}
					</ul>
					{shownMarks.length > NOTES_MARKS_PAGE ? <XQButton size="small" type="link" onClick={()=>setAllMarks((v)=>!v)}>{allMarks ? `只看前 ${NOTES_MARKS_PAGE} 条` : `显示全部 ${shownMarks.length} 条`}</XQButton> : null}
				</React.Fragment>
			) : null}
			{notes.length || marks.length ? (
				<div className="dianji-notes-foot">
					{onSendToAi ? <XQButton size="small" onClick={()=>onSendToAi(shown, shownMarks)} disabled={!shown.length && !shownMarks.length}>{sendLabel}</XQButton> : null}
					<XQButton size="small" onClick={()=>onExport(shown, shownMarks, { scope: exportScope })} disabled={!shown.length && !shownMarks.length}>{exportLabel}</XQButton>
				</div>
			) : null}
			{onOpenAiAnswer ? null : <AiAnswerModal note={aiNote} onClose={()=>setAiNote(null)} />}
		</section>
	);
}
