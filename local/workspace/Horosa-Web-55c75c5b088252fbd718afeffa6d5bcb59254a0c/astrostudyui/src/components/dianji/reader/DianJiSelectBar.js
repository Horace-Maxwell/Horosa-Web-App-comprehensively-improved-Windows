import React from 'react';
import { message } from 'antd';
import { XQButton, XQInput, XQSegmented, XQDropdown } from '../../xq-ui';
import XQIcon from '../../xq-icons';
import { DIANJI_ENTITY_KIND_LABELS, DIANJI_TERM_NOTE_MAX } from '../../../utils/dianjiEntities';
import { DIANJI_ASK_QUESTIONS } from '../../../utils/dianjiAsk';
import { DIANJI_NOTE_COLORS, DIANJI_NOTE_COLOR_LABELS, DIANJI_NOTE_TEXT_MAX, DIANJI_NOTE_EXACT_MAX, normalizeTags } from '../../../utils/dianjiNotes';

const TERM_KINDS = ['term', 'person', 'book'].map((k)=>({ value: k, label: DIANJI_ENTITY_KIND_LABELS[k] }));

// 选中正文后,贴着选区浮出一行工具条(选区上方 8px;上方放不下就翻到下方):四色划线 · 批注 · 问 AI · 验证这句 · 复制带出处 · ⋯
// (⋯ 里是加进词表、删除批注;两样都用不上时不出 ⋯)。批注 / 词表展开成工具条下面的小编辑框。
// 做法同主流标注 / 阅读工具的选区小条:离选区近(费茨定律)、只放最常用的几样。
// anchor = 选区在正文容器里的位置(已换算掉整体缩放);没有 anchor(算不出选区位置)时退回钉在正文区底边。
// 键盘:整条工具条只占一个 Tab 位,左右方向键 / Home / End 在按钮间移动(W3C ARIA APG「Toolbar」模式);Esc 收起。
// autoFocus = 从段旁「⋯ → 划线 · 批注 · 问 AI」打开时,焦点直接落到第一个按钮上
// 写到一半的批注草稿:按这几个字的位置(或那条批注)记在内存里 —— Esc 收起、点到别处、换了选区都不丢,
// 再选中同一处(或点开那条划线)接着写;存成了就清掉。只在本次打开软件期间有效(可用性启发式「防错」;主流标注工具也留未提交的草稿)
const DRAFTS = new Map();
const DRAFTS_MAX = 50;
export function __dianjiNoteDraftsForTests(){ return DRAFTS; }

export default function DianJiSelectBar({ text, clipped = false, draftKey = '', existing, anchor, onColor, onSaveNote, onAsk, onVerify, onAddTerm, onCopy, onClose, onDelete, autoFocus = false }){
	const barRef = React.useRef(null);
	const rowRef = React.useRef(null);
	const [active, setActive] = React.useState(0);
	const [size, setSize] = React.useState({ w: 420, h: 40 });
	const noteBtnRef = React.useRef(null);
	const items = ()=>(rowRef.current ? Array.from(rowRef.current.querySelectorAll('button')).filter((b)=>!b.disabled) : []);
	React.useEffect(()=>{ items().forEach((b, i)=>{ b.tabIndex = i === active ? 0 : -1; }); });
	React.useEffect(()=>{ if(autoFocus){ const b = items()[0]; if(b && b.focus){ b.focus(); } } }, [autoFocus, text]); // eslint-disable-line react-hooks/exhaustive-deps
	const onRowKey = (e)=>{
		const list = items();
		const at = list.indexOf(document.activeElement);
		if(at < 0){ return; }
		let next = -1;
		if(e.key === 'ArrowRight'){ next = (at + 1) % list.length; }
		else if(e.key === 'ArrowLeft'){ next = (at - 1 + list.length) % list.length; }
		else if(e.key === 'Home'){ next = 0; }
		else if(e.key === 'End'){ next = list.length - 1; }
		if(next < 0){ return; }
		e.preventDefault();
		e.stopPropagation();   // 方向键归工具条:不让阅读器拿去翻卷
		setActive(next);
		list[next].focus();
	};
	const [editing, setEditing] = React.useState(false);
	const [termEdit, setTermEdit] = React.useState(false);
	const [termKind, setTermKind] = React.useState('term');
	const [termNote, setTermNote] = React.useState('');
	const draft0 = draftKey ? DRAFTS.get(draftKey) : null;
	const [note, setNote] = React.useState(draft0 ? draft0.note : (existing ? existing.note : ''));
	const [tags, setTags] = React.useState(draft0 ? draft0.tags : (existing ? existing.tags.join(' ') : ''));
	const [fromDraft, setFromDraft] = React.useState(!!draft0);
	const areaRef = React.useRef(null);
	React.useEffect(()=>{
		const d = draftKey ? DRAFTS.get(draftKey) : null;
		setNote(d ? d.note : (existing ? existing.note : '')); setTags(d ? d.tags : (existing ? existing.tags.join(' ') : ''));
		setFromDraft(!!d); setEditing(!!d); setTermEdit(false); setTermNote('');
	}, [existing, text, draftKey]);
	// 打的字一变就记进草稿(与已存的批注一样时不算草稿)
	const keepDraft = (n, tg)=>{
		if(!draftKey){ return; }
		const same = existing ? (n === existing.note && tg === existing.tags.join(' ')) : (!n.trim() && !tg.trim());
		if(same){ DRAFTS.delete(draftKey); return; }
		DRAFTS.delete(draftKey); DRAFTS.set(draftKey, { note: n, tags: tg });
		if(DRAFTS.size > DRAFTS_MAX){ DRAFTS.delete(DRAFTS.keys().next().value); }
	};
	const termOk = Array.from(text.trim()).length >= 2 && Array.from(text.trim()).length <= 24;
	React.useEffect(()=>{ if(editing && areaRef.current && areaRef.current.focus){ areaRef.current.focus(); } }, [editing]);
	// 量一下自己多宽多高(展开批注框后变高),据此摆到选区上方或下方
	React.useLayoutEffect(()=>{
		const el = barRef.current;
		if(!el){ return; }
		const w = el.offsetWidth; const h = el.offsetHeight;
		setSize((s)=>(s.w === w && s.h === h ? s : { w, h }));
	}, [editing, termEdit, text, existing, anchor, clipped]);
	// 存成了才清草稿、收起编辑框;没存成(满了 / 写不进)打的字照旧留着
	const save = ()=>{
		const r = onSaveNote({ note: note.trim(), tags: normalizeTags(tags) });
		if(r && (r.ok === false || r.full)){ return; }
		if(draftKey){ DRAFTS.delete(draftKey); }
		setFromDraft(false); setEditing(false);
		// 收起编辑框后焦点交回工具条上的「批注」钮(此前焦点随输入框一起消失,落到页面上)
		setTimeout(()=>{ const b = noteBtnRef.current; if(b && b.isConnected && typeof b.focus === 'function'){ b.focus(); } }, 0);
	};
	let style;
	if(anchor){
		// 跨行选区(anchor.below)放在末端下方;一行内放在上方,上方放不下才翻到下方
		// 下方放不下(选区在可见区底边)就翻回上方,反之亦然 —— 工具条总在看得见的地方
		const fitsAbove = anchor.top - size.h - 8 >= anchor.viewTop;
		const fitsBelow = anchor.viewBottom === undefined || anchor.bottom + 8 + size.h <= anchor.viewBottom;
		const below = anchor.below ? (fitsBelow || !fitsAbove) : (!fitsAbove && fitsBelow);
		// 夹在正文可见区里:竖排时内容横向滚过 shiftX(为负),绝对定位的坐标跟着内容走,可见区的左右边界要一起挪(离屏实测:不挪时右端出界约 60px)
		const sx = Number(anchor.shiftX) || 0;
		const left = Math.max(8 + sx, Math.min(anchor.hostW - size.w - 8 + sx, anchor.cx - size.w / 2));
		style = { top: below ? anchor.bottom + 8 : anchor.top - size.h - 8, left };
	}
	const moreItems = [];
	if(onAddTerm && termOk){ moreItems.push({ key: 'term', label: '加进词表…' }); }
	if(existing && onDelete){ moreItems.push(...(moreItems.length ? [{ type: 'divider' }] : []), { key: 'del', danger: true, label: '删除批注' }); }
	const onMore = ({ key })=>{
		if(key === 'term'){ setTermEdit(true); setEditing(false); }
		else if(key === 'del'){ onDelete(); }
	};
	return (
		<div ref={barRef} className={`dianji-selbar${anchor ? ' is-floating' : ''}`} style={style} role="toolbar" aria-label={`对选中的字:「${text.slice(0, 30)}」`} onKeyDown={(e)=>{ if(e.key === 'Escape' && !((e.nativeEvent && e.nativeEvent.isComposing) || e.keyCode === 229)){ e.stopPropagation(); if(draftKey && DRAFTS.has(draftKey)){ message.info('批注没存:草稿留着,再选中这几个字就能接着写'); } onClose(); } }}>
			<div className="dianji-selbar-row" ref={rowRef} onKeyDown={onRowKey} onFocus={(e)=>{ const i = items().indexOf(e.target); if(i >= 0 && i !== active){ setActive(i); } }}>
				<span className="dianji-selbar-colors" role="group" aria-label="划线颜色">
					{DIANJI_NOTE_COLORS.map((c)=>(
						<button key={c} type="button" className={`dianji-swatch is-${c}${existing && existing.color === c ? ' is-on' : ''}`} onClick={()=>onColor(c)} aria-label={`划${DIANJI_NOTE_COLOR_LABELS[c]}线`} aria-pressed={!!(existing && existing.color === c)} title={`划${DIANJI_NOTE_COLOR_LABELS[c]}线`} />
					))}
				</span>
				<span className="dianji-selbar-sep" aria-hidden="true" />
				<XQButton ref={noteBtnRef} size="small" type="text" onClick={()=>{ setEditing((v)=>!v); setTermEdit(false); }} aria-expanded={editing}>{existing && existing.note ? '编辑批注' : '批注'}</XQButton>
				{onAsk ? (
					<XQDropdown trigger={['click']} menu={{ items: DIANJI_ASK_QUESTIONS.map((q)=>({ key: q.key, label: q.label })).concat([{ type: 'divider' }, { key: 'free', label: '自己问(只带上这段原文)' }]), onClick: ({ key })=>onAsk(key) }}>
						<XQButton size="small" type="text" aria-haspopup="menu">问 AI <XQIcon name="chevronDown" /></XQButton>
					</XQDropdown>
				) : null}
				{onVerify ? <XQButton size="small" type="text" onClick={onVerify} aria-label="验证这句:起一条断语,切到「验证」页" title="用这句起一条断语(带出处),切到「验证」页补判据;回来时书还停在这里">验证这句 ↗</XQButton> : null}
				<XQButton size="small" type="text" onClick={onCopy} title="复制这几个字,后面带上出处(写法在右栏「引用」或「Aa → 显示」里改)">复制带出处</XQButton>
				{moreItems.length ? (
					<XQDropdown trigger={['click']} menu={{ items: moreItems, onClick: onMore }}>
						<XQButton size="small" type="text" aria-haspopup="menu" aria-label={`更多:${moreItems.filter((x)=>x.label).map((x)=>x.label.replace('…', '')).join('、')}`} title="更多"><XQIcon name="more" /></XQButton>
					</XQDropdown>
				) : null}
				<XQButton size="small" type="text" onClick={onClose} aria-label="收起工具条" title="收起(Esc)"><XQIcon name="close" /></XQButton>
			</div>
			{clipped ? <p className="dianji-type-hint dianji-selbar-clip" role="status">选得较长:划线、批注只记开头 {DIANJI_NOTE_EXACT_MAX} 字</p> : null}
			{termEdit ? (
				<div className="dianji-selbar-edit">
					<XQSegmented name="dianji-term-kind" aria-label="这个词是" value={termKind} options={TERM_KINDS} onChange={(e)=>setTermKind(e.target.value)} />
					<XQInput.TextArea value={termNote} onChange={(e)=>setTermNote(e.target.value)} maxLength={DIANJI_TERM_NOTE_MAX} autoSize={{ minRows: 1, maxRows: 4 }} placeholder="一句说明(可空)" aria-label="词的说明" />
					<div className="dianji-selbar-row"><span className="dianji-type-hint">以后全书库读到「{text.trim().slice(0, 12)}」都会标出来</span><XQButton size="small" type="primary" onClick={()=>{ onAddTerm({ word: text.trim(), kind: termKind, note: termNote.trim() }); setTermEdit(false); }}>加进词表</XQButton></div>
				</div>
			) : null}
			{editing && fromDraft ? <p className="dianji-type-hint dianji-selbar-clip" role="status">接着写上次没存的批注</p> : null}
			{editing ? (
				<div className="dianji-selbar-edit">
					<XQInput.TextArea ref={areaRef} value={note} onChange={(e)=>{ setNote(e.target.value); keepDraft(e.target.value, tags); }} maxLength={DIANJI_NOTE_TEXT_MAX} autoSize={{ minRows: 2, maxRows: 6 }} placeholder="写下你的批注(⌘ + 回车保存)" aria-label="批注"
						onKeyDown={(e)=>{ if(e.key === 'Enter' && (e.metaKey || e.ctrlKey)){ e.preventDefault(); save(); } }} />
					<div className="dianji-selbar-row">
						<XQInput size="small" value={tags} onChange={(e)=>{ setTags(e.target.value); keepDraft(note, e.target.value); }} placeholder="标签(空格隔开,如 羊刃 七政)" aria-label="标签" style={{ flex: '1 1 160px' }} />
						<XQButton size="small" type="primary" onClick={save}>保存批注</XQButton>
					</div>
				</div>
			) : null}
		</div>
	);
}
