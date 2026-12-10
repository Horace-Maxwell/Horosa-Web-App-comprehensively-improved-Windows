import React from 'react';
import { message } from 'antd';
import { XQButton, XQInput, XQSegmented } from '../../xq-ui';
import { searchDianji } from '../../../services/dianji';
import { DIANJI_ENTITY_KIND_LABELS, DIANJI_TERM_NOTE_MAX, saveUserTerm, removeUserTerm, listUserTerms } from '../../../utils/dianjiEntities';
import { pushDianjiUndo } from '../../../utils/dianjiUndo';
import { rareSafeText } from '../../../utils/rareChars';

const KIND_OPTIONS = ['term', 'person', 'book'].map((k)=>({ value: k, label: DIANJI_ENTITY_KIND_LABELS[k] }));

// 点开一处标注(人名 / 书名 / 术语)出的小卡:钉在正文区底边(同选中工具条,缩放时不错位),Esc 收起。
// 写:是谁 / 什么、出处(哪份名录)、一句说明;本库出现几处、在几本书里(现查);全库分布(按书 / 按时代,同一次现查的分面);
// 全库检索 · 打开这本书 · 这里不要标 · 改 / 删(自己加的)。
// 检索页的关系图谱里也用这张卡(同一个部件):另给 actions(以它检索 / 并进这次检索 / 只看这本里的)、relation(原文怎么说它和检索词)、
// facts(这次检索里的数)、distOpen(分布默认展开)、editable = false(不是正文里认出的词,不给词表 / 不要标)。
const DIST_BOOKS = 6;
export function CardDist({ facets }){
	const books = (facets && facets.book) || [];
	const eras = (facets && facets.era) || [];
	if(!books.length && !eras.length){ return <p className="dianji-entcard-count">本库没有出现。</p>; }
	const max = Math.max(1, ...books.map((b)=>b.count));
	return (
		<div className="dianji-entcard-dist">
			<div>
				<div className="dianji-entcard-dist-h">按书(段)</div>
				<ul className="dianji-entcard-dist-bars">
					{books.slice(0, DIST_BOOKS).map((b)=>(
						<li key={b.id} title={`《${b.title}》${b.count} 段`}><span className="horosa-script-keep">{rareSafeText(b.title)}</span><span aria-hidden="true"><span style={{ width: `${Math.max(4, Math.round((b.count / max) * 100))}%` }} /></span><i>{b.count}</i></li>
					))}
				</ul>
				{books.length > DIST_BOOKS ? <div className="dianji-entcard-dist-more">其余 {books.length - DIST_BOOKS} 本</div> : null}
			</div>
			<div>
				<div className="dianji-entcard-dist-h">按时代(段)</div>
				<ul className="dianji-entcard-dist-eras">{eras.map((e)=><li key={e.name}><span>{e.name}</span><i>{e.count}</i></li>)}</ul>
			</div>
		</div>
	);
}

export default function DianJiEntityCard({ hit, onClose, onSearchAll, onOpenBook, actions, relation, facts, distOpen, editable = true, className }){
	const ent = hit.ent;
	const word = ent.surface || ent.label;
	const [count, setCount] = React.useState(null);
	const [editing, setEditing] = React.useState(false);
	const [kind, setKind] = React.useState(ent.kind);
	const [note, setNote] = React.useState(ent.note || '');
	const [dist, setDist] = React.useState(!!distOpen);
	React.useEffect(()=>{
		let dead = false;
		setCount(null);
		searchDianji({ q: word, limit: 1, exact: true }).then((r)=>{ if(!dead){ setCount({ hits: Number(r.totalHits) || 0, books: Number(r.bookHits) || 0, facets: r.facets || null }); } }).catch(()=>{ if(!dead){ setCount({ err: true }); } });
		return ()=>{ dead = true; };
	}, [word]);
	React.useEffect(()=>{ setEditing(false); setKind(ent.kind); setNote(ent.note || ''); }, [ent]);
	// 打开 → 焦点进卡(键盘用户接着 Tab 就是卡里的按钮);收起 → 焦点回到点开它的那个词(WAI-ARIA APG Dialog:关闭后焦点回触发处)
	const rootRef = React.useRef(null);
	React.useEffect(()=>{
		const opener = typeof document !== 'undefined' ? document.activeElement : null;
		const el = rootRef.current;
		if(el && el.focus){ el.focus({ preventScroll: true }); }
		return ()=>{
			const now = document.activeElement;
			if(opener && opener.isConnected && opener.focus && (!now || now === document.body || (el && el.contains(now)))){ opener.focus({ preventScroll: true }); }
		};
	}, []);
	const mute = ()=>{
		const prev = listUserTerms().find((x)=>x.word === word) || null;
		const r = saveUserTerm({ word, kind: 'mute', note: '' });
		if(r.full){ message.warning('词表已满:先删掉一些'); return; }
		if(!r.ok){ message.error('没能记下:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); return; }
		onClose();
		// 可撤回:原来词表里有这个词 → 放回原样;原来没有 → 删掉刚加的「不要标」
		pushDianjiUndo({ label: `「${word}」不要标`, undo: ()=>(prev ? saveUserTerm(prev) : (r.entry ? removeUserTerm(r.entry.id) : { ok: false })) });
		message.success(`「${word}」以后不标了(⌘Z 可撤回;「我的词表」里也能恢复)`);
	};
	const save = ()=>{
		const r = saveUserTerm({ id: ent.user || undefined, word, kind, note: note.trim() });
		if(r.full){ message.warning('词表已满:先删掉一些'); return; }
		if(!r.ok){ message.error('没能存:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); return; }
		setEditing(false);
		message.success(ent.user ? '已改' : '已加进我的词表(以我的说明为准)');
	};
	const remove = ()=>{
		const prev = listUserTerms().find((x)=>x.id === ent.user);
		const r = removeUserTerm(ent.user);
		if(!r.ok){ message.error('没能删:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); return; }
		onClose();
		if(prev){ pushDianjiUndo({ label: `词表里的「${prev.word}」`, undo: ()=>saveUserTerm(prev) }); }
		message.success('已从我的词表删除(⌘Z 可撤回)');
	};
	return (
		<div ref={rootRef} tabIndex={-1} className={`dianji-selbar dianji-entcard${className ? ` ${className}` : ''}`} role="dialog" aria-label={`${DIANJI_ENTITY_KIND_LABELS[ent.kind] || ''}:${ent.label}`} onKeyDown={(e)=>{ if(e.key === 'Escape' && !((e.nativeEvent && e.nativeEvent.isComposing) || e.keyCode === 229)){ e.stopPropagation(); onClose(); } }}>
			<div className="dianji-entcard-head">
				<b className="horosa-script-keep">{word}</b>
				{ent.label && ent.label !== word && ent.kind !== 'book' ? <span className="dianji-entcard-sub">名录作「{ent.label}」</span> : null}
				<span className={`dianji-entcard-kind is-${ent.kind}`}>{DIANJI_ENTITY_KIND_LABELS[ent.kind]}</span>
				{ent.sub ? <span className="dianji-entcard-sub">{ent.sub}</span> : null}
			</div>
			{ent.note ? <p className="dianji-entcard-note">{ent.note}</p> : null}
			{relation && relation.clause ? (
				<p className="dianji-entcard-rel">原文:「<span className="horosa-script-keep">{rareSafeText(relation.clause)}</span>」{relation.where ? (relation.onOpen ? <button type="button" className="dianji-link horosa-script-keep" onClick={relation.onOpen} title="打开这一段">{relation.where}</button> : <span className="horosa-script-keep">{relation.where}</span>) : null}</p>
			) : null}
			{(facts || []).map((t)=><p key={t} className="dianji-entcard-fact">{t}</p>)}
			<div className="dianji-entcard-countrow">
				<p className="dianji-entcard-count" role="status">{!count ? '正在数本库里出现几处…' : (count.err ? '没数出来(检索服务没有回应)' : `「${word}」本库出现 ${count.hits} 处 · 在 ${count.books} 本书里`)}</p>
				{count && !count.err && count.hits ? <button type="button" className="dianji-link" aria-expanded={dist} onClick={()=>setDist((v)=>!v)}>{dist ? '收起分布' : '全库分布'}</button> : null}
			</div>
			{dist && count && !count.err && count.hits ? <CardDist facets={count.facets} /> : null}
			<div className="dianji-selbar-row">
				{actions && actions.length ? actions.map((a)=><XQButton key={a.label} size="small" type={a.primary ? 'primary' : 'default'} onClick={a.onClick}>{a.label}</XQButton>) : <XQButton size="small" type="primary" onClick={()=>onSearchAll(word)}>全库检索</XQButton>}
				{ent.bookId && onOpenBook ? <XQButton size="small" onClick={()=>onOpenBook(ent.bookId)}>打开这本书</XQButton> : null}
				{editable ? <XQButton size="small" onClick={()=>setEditing((v)=>!v)} aria-expanded={editing}>{ent.user ? '改说明' : '加进我的词表'}</XQButton> : null}
				{!editable ? null : (ent.user ? <XQButton size="small" danger onClick={remove}>从词表删除</XQButton> : <XQButton size="small" onClick={mute} title="这个词以后不再标出(标错了就点它)">标错了 · 不要标</XQButton>)}
				<XQButton size="small" type="text" onClick={onClose} aria-label="收起">收起</XQButton>
			</div>
			{editing && editable ? (
				<div className="dianji-selbar-edit">
					<XQSegmented name="dianji-ent-kind" aria-label="这个词是" value={kind} options={KIND_OPTIONS} onChange={(e)=>setKind(e.target.value)} />
					<XQInput.TextArea value={note} onChange={(e)=>setNote(e.target.value)} maxLength={DIANJI_TERM_NOTE_MAX} autoSize={{ minRows: 2, maxRows: 5 }} placeholder="一句说明(可空)" aria-label="说明" />
					<div className="dianji-selbar-row"><XQButton size="small" type="primary" onClick={save}>保存</XQButton></div>
				</div>
			) : null}
		</div>
	);
}

// 「Aa」里的「我的词表」:自己加的人名 / 书名 / 术语,和说过「不要标」的词;不要标的点「恢复」= 删掉这一条
export function UserTermList({ terms }){
	if(!terms.length){ return <div className="dianji-type-hint">还没有。点正文里的标注「加进我的词表」,或选中几个字点「加进词表」。</div>; }
	return (
		<ul className="dianji-termlist">
			{terms.map((t)=>(
				<li key={t.id}>
					<b className="horosa-script-keep">{t.word}</b>
					<span className={`dianji-entcard-kind is-${t.kind}`}>{t.kind === 'mute' ? '不标' : DIANJI_ENTITY_KIND_LABELS[t.kind]}</span>
					{t.note ? <span className="dianji-termlist-note" title={t.note}>{t.note}</span> : null}
					<XQButton size="small" type="link" onClick={()=>{ const r = removeUserTerm(t.id); if(!r.ok){ message.error('没能删:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); return; } pushDianjiUndo({ label: `词表里的「${t.word}」`, undo: ()=>saveUserTerm(t) }); message.success(`${t.kind === 'mute' ? `「${t.word}」恢复标注了` : `已删「${t.word}」`}(⌘Z 可撤回)`); }}>{t.kind === 'mute' ? '恢复标注' : '删除'}</XQButton>
				</li>
			))}
		</ul>
	);
}
