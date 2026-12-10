import React from 'react';
import { message } from 'antd';
import { XQButton, XQDropdown, XQInput, XQSegmented, XQSelect, XQState } from '../../xq-ui';
import XQIcon from '../../xq-icons';
import { CLAIM_KINDS, SAMPLE_PRESETS, EVENT_SELECT_OPTIONS, VERDICT_TONE, claimVerdict, claimVerdictText } from '../../../utils/verify/claimDraft';
import { listAnalysisTechniqueOptions } from '../../../utils/aiAnalysisContext';
import { DIANJI_INPLACE_QUESTIONS, DIANJI_ELSEWHERE_QUESTIONS, DIANJI_INPLACE_FREE_MAX, inPlaceErrorText, inPlaceAnswerParas } from '../../../utils/dianjiAskInPlace';
import { copyTextSmart } from '../../../utils/clipboardText';
import { getWorkspaceUi } from '../../../utils/aiTools/workspaceBridge';
import { rareSafeText } from '../../../utils/rareChars';
import { focusIsLost, focusSoft } from '../../../utils/focusReturn';

// 研读笔记本:摘句卡上的「拿去验证 ↗ · 问 AI ▾ · 复制带出处」,以及点开后就地展开在卡下的两块 ——
// 起断语(怎么问 + 条件 / 结果 / 样本,与验证页同一份选项;都可空,空着的到验证页再填 —— 软件不替人把古文翻成判据)与就地问 AI 的回答
// (答里「」引的原文逐字核对,标「逐字一致」/「原文里没有」;可存回书上、到 AI 分析接着问、复制)。
// 就地问的回答在这次打开软件期间记在内存里,每条笔记的每种问法各记一份(切页签、换卷、换问法再换回来都还在);要留下来就「存回书上」。
// 只有读者点了问法(菜单 / 换问法 / 「问 AI 帮我拆」)的那一下才发请求:每次点给一个新号(nextAskNonce)放进展开状态,
// 面板接到号就认掉(onConsumed:展开状态里的号清零)—— 卡片被筛选藏起再显示、换页签回来,面板重新挂上时号已是 0,
// 不会在读者什么都没点的时候又问一次(每问一次都花钱);面板开着时再点同一种问法,号变了照样认(上次超时 / 取消了就重问)。

const ANSWERS = new Map();   // 「笔记 id|问法」→ { free, res }
let ASK_NONCE = 0;
export function nextAskNonce(){ ASK_NONCE += 1; return ASK_NONCE; }
export function __resetNoteStudyAnswers(){ ANSWERS.clear(); ASK_NONCE = 0; }
const answerKey = (n, qkey)=>`${n.id}|${qkey}`;

export function NoteStudyBar({ n, study, open, onOpen }){
	const claim = study.claimFor(n);
	const [menuOpen, setMenuOpen] = React.useState(false);
	const askItems = [
		{ type: 'group', key: 'here', label: '就在这里答(只带这一段)', children: DIANJI_INPLACE_QUESTIONS.map((q)=>({ key: q.key, label: q.label })).concat([{ key: 'free', label: '自己问…' }]) },
		{ type: 'group', key: 'go', label: '到 AI 分析问(要命盘 / 全库)', children: DIANJI_ELSEWHERE_QUESTIONS.map((q)=>({ key: `go:${q.key}`, label: `${q.label} ↗` })) },
	];
	const onAsk = ({ key })=>{
		if(key.indexOf('go:') === 0){ study.askElsewhere(n, key.slice(3)); return; }
		onOpen({ id: n.id, mode: 'ask', key, ask: nextAskNonce() });
	};
	const panelId = `dj-study-${n.id}`;
	return (
		<div className="dianji-notecard-study" role="group" aria-label="研读">
			{claim ? (
				<XQButton size="small" data-study="claim" onClick={()=>study.openClaim(claim.id)} title="这一句已经起过断语:打开那一条">断语 · {claimVerdictText(claim)} ↗</XQButton>
			) : (
				<XQButton size="small" data-study="claim" aria-expanded={!!(open && open.mode === 'claim')} aria-controls={open && open.mode === 'claim' ? panelId : undefined} onClick={()=>onOpen(open && open.mode === 'claim' ? null : { id: n.id, mode: 'claim' })} title="用这句起一条断语(带出处),到「验证」页补条件和结果再跑">拿去验证</XQButton>
			)}
			{/* aria-expanded 跟着菜单开合(菜单按钮的标准读法);就地展开的回答面板用 aria-controls 关联 */}
			<XQDropdown trigger={['click']} menu={{ items: askItems, onClick: onAsk }} onOpenChange={setMenuOpen}>
				<XQButton size="small" data-study="ask" aria-haspopup="menu" aria-expanded={menuOpen} aria-controls={open && open.mode === 'ask' ? panelId : undefined}>问 AI <XQIcon name="chevronDown" /></XQButton>
			</XQDropdown>
			<XQButton size="small" type="text" onClick={()=>study.copy(n)} title="复制这几个字,后面带上出处(写法在右栏「引用」里改)">复制带出处</XQButton>
		</div>
	);
}

// 一组断语:结论(与验证页同一说法与色调)+ 原句 + 在哪一卷;点了打开那一条
export function ClaimList({ claims, onOpen, showChapter = false, label }){
	if(!claims || !claims.length){ return null; }
	return (
		<ul className="dianji-claims" aria-label={label}>
			{claims.map((c)=>{
				const v = claimVerdict(c);
				const tone = v === 'none' || v === 'partial' ? 'muted' : (VERDICT_TONE[v] || 'muted');
				return (
					<li key={c.id}>
						<button type="button" onClick={()=>onOpen(c.id)} title="在「验证」页打开这一条">
							<span className={`dianji-claims-v is-${tone}`}>{claimVerdictText(c)}</span>
							<span className="dianji-claims-q horosa-script-keep">{rareSafeText(c.quote ? `「${c.quote}」` : c.title)}</span>
							{showChapter && c.source && c.source.chapterTitle ? <i className="horosa-script-keep">{c.source.chapterTitle}</i> : null}
						</button>
					</li>
				);
			})}
		</ul>
	);
}

// 起一条断语:怎么问 + 条件 / 结果 / 样本(都可空,空着的到验证页再填;软件不替人把古文翻成判据)
// 条件默认看哪个技法:按这本书的门类(八字书看八字、紫微书看紫微、七政书看七政);别的门类没有对应的命盘,默认八字
const firstEvent = (v)=>(v ? v : undefined);
const CATEGORY_TECHNIQUE = { 八字: 'bazi', 紫微斗数: 'ziwei', 七政四余: 'guolao' };
export function defaultTechnique(category, options){
	const want = CATEGORY_TECHNIQUE[`${category || ''}`] || 'bazi';
	return (options || []).some((o)=>o.value === want) ? want : 'bazi';
}
// draft = 上次填到一半的(切去「问 AI 帮我拆」再回来接着填);onDraft(d) = 每改一项交给笔记页记着
// onClose(left) = 收起;left = 已经切到「验证」页去了(不必把焦点交回这张卡)
export function NoteClaimForm({ n, study, onClose, onAskSplit, where, draft = null, onDraft = null }){
	const techOptions = React.useMemo(()=>listAnalysisTechniqueOptions(), []);
	const d = draft || {};
	const [kind, setKind] = React.useState(d.kind || CLAIM_KINDS[0].value);
	const [technique, setTechnique] = React.useState(()=>d.technique || defaultTechnique(study.category, techOptions));
	const [contains, setContains] = React.useState(d.contains || '');
	const [eventType, setEventType] = React.useState(d.eventType || '');
	const [sample, setSample] = React.useState(d.sample || SAMPLE_PRESETS[0].key);
	React.useEffect(()=>{ if(onDraft){ onDraft({ kind, technique, contains, eventType, sample }); } }, [kind, technique, contains, eventType, sample]);   // eslint-disable-line react-hooks/exhaustive-deps
	const hint = (CLAIM_KINDS.find((k)=>k.value === kind) || CLAIM_KINDS[0]).hint;
	const others = study.chapterClaims(n);
	const go = (open)=>{ const r = study.claimNote(n, kind, open, { technique, contains, eventType, sample }); if(r.ok){ onClose(!!(open || r.existed)); } };
	const id = `dj-claim-${n.id}`;
	return (
		<section className="dianji-study" id={`dj-study-${n.id}`} aria-label="起一条断语">
			<header className="dianji-study-h"><b>起一条断语</b><XQButton size="small" type="text" onClick={()=>onClose(false)} aria-label="收起起断语">收起</XQButton></header>
			{where ? <p className="dianji-study-crumb horosa-script-keep">{where}</p> : null}
			<p className="dianji-study-cite horosa-script-keep">「{rareSafeText(n.anchor.exact)}」</p>
			<div className="dianji-study-row">
				<span className="dianji-study-l" id={`${id}-kind`}>怎么问</span>
				<XQSegmented name={`${id}-kind`} aria-label="怎么问" value={kind} onChange={(e)=>setKind(e.target.value)} options={CLAIM_KINDS.map((k)=>({ value: k.value, label: k.label }))} />
				<small>{hint}{/[吗呢]$/.test(hint) ? '?' : ''}</small>
			</div>
			<div className="dianji-study-row">
				<span className="dianji-study-l">条件<i>书上说的条件</i></span>
				<XQSelect value={technique} onChange={setTechnique} options={techOptions} showSearch optionFilterProp="label" aria-label="条件看哪个技法的盘面" style={{ width: '100%' }} />
				<XQInput value={contains} onChange={(e)=>setContains(e.target.value)} maxLength={120} placeholder="盘面里含的词,如:七杀" aria-label="条件:盘面里含的词" />
				<small>几个词用空格隔开 = 都要含;要只看某一段,到「验证」页再细调</small>
			</div>
			<div className="dianji-study-row">
				<span className="dianji-study-l">结果<i>书上说会怎样</i></span>
				<XQSelect value={firstEvent(eventType)} onChange={(v)=>setEventType(v || '')} options={EVENT_SELECT_OPTIONS} showSearch allowClear optionFilterProp="label" placeholder="选一种生平事件(可输入搜)" aria-label="结果:哪种生平事件" style={{ width: '100%' }} />
			</div>
			<div className="dianji-study-row">
				<span className="dianji-study-l">样本<i>在哪些人里看</i></span>
				<XQSelect value={sample} onChange={setSample} options={SAMPLE_PRESETS.map((p)=>({ value: p.key, label: p.label }))} aria-label="样本:在哪些人里看" style={{ width: '100%' }} />
			</div>
			<p className="dianji-side-hint">软件不替你把古文翻成判据:条件、结果要你自己定;空着也能先存,到「验证」页再补(要在我的命盘里看,也到那里换样本)。拿不准就先 <XQButton size="small" type="link" data-study="split" onClick={onAskSplit}>问 AI 帮我拆</XQButton>,看它怎么拆,再自己定(这张表填的留着,收起回答回到这里)。</p>
			<div className="dianji-study-acts">
				<XQButton size="small" type="primary" onClick={()=>go(true)}>存成断语,去「验证」页 ↗</XQButton>
				<XQButton size="small" onClick={()=>go(false)}>先存着</XQButton>
			</div>
			{others.length ? (
				<React.Fragment>
					<h5 className="dianji-study-sub">这一卷已有的断语 · {others.length}</h5>
					<ClaimList claims={others} onOpen={study.openClaim} label="这一卷已有的断语" />
				</React.Fragment>
			) : null}
		</section>
	);
}

const CHECK_TEXT = { ok: '逐字一致', bad: '原文里没找到', short: '太短,没核' };
const CHECK_TIP = { ok: '这几个字在原文里一字不差(繁简写法不同的按同一个字算)', bad: '这一卷原文里没找到这几个字:可能是模型改写了、记错了,或是别处的话 —— 照抄原文的才该用「」', short: '引号里的字太少,没法核' };
const INPLACE_CHIPS = DIANJI_INPLACE_QUESTIONS.map((q)=>({ key: q.key, label: q.label })).concat([{ key: 'free', label: '自己问' }]);

// autoAsk = 读者这一下点了问法给的号(见 nextAskNonce;0 = 没有要问的):接到就认掉(onConsumed),这种问法已有回答就直接显示、没有才问;
// 重新挂上(号已清零)只显示记着的回答或「问」按钮。focusChip = 经问题条 / 「问 AI 帮我拆」打开的:挂上后焦点给选中的那个问法
export function NoteAskPanel({ n, study, qkey, autoAsk = 0, onConsumed, focusChip = false, onClose, onOpenPara, onSwitch }){
	const cached = ANSWERS.get(answerKey(n, qkey));
	const [free, setFree] = React.useState(cached ? cached.free || '' : '');
	const [st, setSt] = React.useState(()=>(cached && cached.res ? { res: cached.res } : {}));
	const rootRef = React.useRef(null);
	const [saving, setSaving] = React.useState(false);
	const ctl = React.useRef(null);
	const askSeq = React.useRef(0);   // 每问一次加一;回包时不是最新那次(又问了 / 取消了 / 收起了)就不写
	const saveSeq = React.useRef(0);   // 存回那一下的号:卸掉后(号变了)回来不再写按钮状态
	const label = qkey === 'free' ? '自己问' : (DIANJI_INPLACE_QUESTIONS.find((q)=>q.key === qkey) || {}).label || '';
	React.useEffect(()=>()=>{ askSeq.current += 1; saveSeq.current += 1; if(ctl.current){ ctl.current.abort(); } }, []);
	const run = React.useCallback(async (text)=>{
		if(ctl.current){ ctl.current.abort(); }
		const c = typeof AbortController === 'function' ? new AbortController() : null;
		ctl.current = c;
		const seq = ++askSeq.current;
		setSt({ loading: true });
		let res;
		try{ res = await study.ask(n, qkey, text, c ? c.signal : undefined); }catch(e){ res = { ok: false, error: (e && e.message) || 'error' }; }
		if(seq !== askSeq.current){ return; }
		ctl.current = null;
		if(res && res.ok){ ANSWERS.set(answerKey(n, qkey), { free: text, res }); }
		setSt({ res: res || { ok: false, error: 'empty' } });
	}, [n, qkey, study]);
	// 读者点了问法(带号来)就认掉;预设问法:已有回答就显示、正在问就不重发、没有(或上次出错 / 取消)才问;自己问的等写好再点「问」
	React.useEffect(()=>{
		if(!autoAsk){ return; }
		if(onConsumed){ onConsumed(autoAsk); }
		if(qkey === 'free' || st.loading){ return; }
		if(st.res && st.res.ok){ return; }
		run('');
	}, [qkey, autoAsk]);   // eslint-disable-line react-hooks/exhaustive-deps
	// 经问题条换问法 / 从起断语表单过来:原来点的那个按钮随旧面板卸掉了,焦点交给这一块里选中的问法(读者没点到别处时)
	React.useEffect(()=>{
		if(!focusChip){ return; }
		const t = rootRef.current && rootRef.current.querySelector('.dianji-study-qs [aria-pressed="true"]');
		if(t && focusIsLost()){ focusSoft(t); }
	}, []);   // eslint-disable-line react-hooks/exhaustive-deps
	const res = st.res;
	const stop = ()=>{ askSeq.current += 1; if(ctl.current){ ctl.current.abort(); ctl.current = null; } setSt({ res: { ok: false, error: 'aborted' } }); };
	const copy = ()=>copyTextSmart(res.answer).then((ok)=>(ok === false ? message.error('没能复制') : message.success('已复制'))).catch(()=>message.error('没能复制'));
	const goSettings = ()=>{ const ui = getWorkspaceUi() || {}; if(typeof ui.navigate === 'function'){ ui.navigate('aianalysis'); } };
	// 存回书上:存的那一下按钮不可再点(连点两下会各建一份资料、后一份把前一份挤成没人挂的孤儿)
	const save = async ()=>{
		if(saving){ return; }
		const seq = ++saveSeq.current;
		setSaving(true);
		try{ await study.saveAnswer(n, res.answer, res.question); }catch(e){ /* 存不进的提示 saveAnswer 自己给 */ }
		if(seq !== saveSeq.current){ return; }
		setSaving(false);
	};
	const jump = (c)=>{
		const at = study.locate ? study.locate(n, c.text, c.para) : c.para;
		if(at >= 0){ onOpenPara(at); }else{ message.info('这一卷里现在找不到这几个字了(书库或藏书变过)'); }
	};
	const idle = !st.loading && !res && qkey !== 'free';
	const err = res && !res.ok ? res : null;
	return (
		<section className="dianji-study" id={`dj-study-${n.id}`} aria-label={`问 AI:${label}`} ref={rootRef}>
			<header className="dianji-study-h"><b>问 AI</b><span className="dianji-study-meta" title="只把这几个字所在的那一段原文发给模型;用的是 AI 分析左栏选中的模型">只带这一段原文 · 用 AI 分析左栏选中的模型</span><XQButton size="small" type="text" onClick={onClose} aria-label="收起问 AI">收起</XQButton></header>
			<div className="dianji-study-qs" role="group" aria-label="问什么(就在这里答)">
				{INPLACE_CHIPS.map((c)=>(
					<button key={c.key} type="button" className={`dianji-chipbtn${c.key === qkey ? ' is-on' : ''}`} aria-pressed={c.key === qkey} onClick={()=>{ if(c.key !== qkey && onSwitch){ onSwitch(c.key); } }}>{c.label}</button>
				))}
			</div>
			<p className="dianji-study-go">要看命盘、翻全库的到 AI 分析问:{DIANJI_ELSEWHERE_QUESTIONS.map((q)=><XQButton key={q.key} size="small" type="link" onClick={()=>study.askElsewhere(n, q.key)}>{q.label} ↗</XQButton>)}</p>
			{qkey === 'free' ? (
				<div className="dianji-study-free">
					<XQInput.TextArea value={free} onChange={(e)=>setFree(e.target.value)} maxLength={DIANJI_INPLACE_FREE_MAX} autoSize={{ minRows: 2, maxRows: 6 }} aria-label="想问什么" placeholder="想问这句的什么(只带上这一段原文)" />
					<XQButton size="small" type="primary" disabled={!free.trim() || !!st.loading} onClick={()=>run(free)}>问</XQButton>
				</div>
			) : null}
			{idle ? (
				<div className="dianji-study-acts"><XQButton size="small" type="primary" onClick={()=>run('')}>问</XQButton><span className="dianji-side-hint">点了才问(只带这一段原文)</span></div>
			) : null}
			{/* 播报区只放文字(等待 / 出错 / 回答到了),读屏逐次念出;按钮放在区外(不连按钮名一起念),外层也不标忙(标忙时读屏会压着不念) */}
			<div role="status" aria-live="polite" className="dianji-study-live">
				{st.loading ? <span className="dianji-sr-only">正在问…</span> : null}
				{err ? <p className="dianji-warn">{inPlaceErrorText(err.error, err.timeoutMs)}</p> : null}
				{res && res.ok ? <span className="dianji-sr-only">回答到了,在下面</span> : null}
			</div>
			{/* 转圈(带它自己的忙标记)与「取消」在播报区外 */}
			{st.loading ? <div className="dianji-study-wait"><XQState status="loading" title="正在问…" layout="inline" /><XQButton size="small" type="text" onClick={stop}>取消</XQButton></div> : null}
			{err && (err.error === 'no_model' || (err.error !== 'lost' && err.error !== 'gone' && qkey !== 'free')) ? (
				<div className="dianji-study-err">
					{err.error === 'no_model' ? <XQButton size="small" onClick={goSettings}>去「AI分析」配模型 ↗</XQButton> : <XQButton size="small" onClick={()=>run('')}>再问一次</XQButton>}
				</div>
			) : null}
			{res && res.ok ? (
				<React.Fragment>
					<div className="dianji-study-ans" role="region" tabIndex={0} aria-label="回答">
						{inPlaceAnswerParas(res.answer).map((p, i)=><p key={i}>{p}</p>)}
					</div>
					{res.checks.length ? (
						<ul className="dianji-study-checks" aria-label="引文核对">
							{res.checks.map((c)=>{
								const tone = c.ok === true ? 'ok' : (c.ok === false ? 'bad' : 'short');
								const where = c.ok && c.para >= 0 && res.labels ? res.labels[c.para] || '' : '';
								return (
									<li key={c.text} className={`is-${tone}`}>
										<span className="dianji-study-quote horosa-script-keep">「{rareSafeText(c.text)}」</span>
										<span className="dianji-study-tag" title={CHECK_TIP[tone]}>{CHECK_TEXT[tone]}</span>
										{where ? (onOpenPara ? <XQButton size="small" type="link" onClick={()=>jump(c)}>{where}</XQButton> : <span className="dianji-study-at">{where}</span>) : null}
									</li>
								);
							})}
						</ul>
					) : null}
					<p className="dianji-side-hint">用的是 {res.model};只带上了{res.label ? `${res.label}的` : '这一段'}原文。核对只看原文里有没有这几个字,解释说得对不对要自己判断。</p>
					<div className="dianji-study-acts">
						<XQButton size="small" type="primary" disabled={saving} onClick={save}>{saving ? '正在存…' : '存回书上'}</XQButton>
						<XQButton size="small" onClick={()=>study.askElsewhere(n, qkey, { question: res.question, answer: res.answer })} title="引文挂进 AI 分析的参考,刚才的问与答写进输入框,到那边接着问">到 AI 分析接着问 ↗</XQButton>
						{qkey !== 'free' ? <XQButton size="small" type="text" onClick={()=>run('')}>再问一次</XQButton> : null}
						<XQButton size="small" type="text" onClick={copy}>复制</XQButton>
					</div>
				</React.Fragment>
			) : null}
		</section>
	);
}
