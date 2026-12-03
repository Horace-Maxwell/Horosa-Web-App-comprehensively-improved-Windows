import React from 'react';
import { message } from 'antd';
import { XQButton, XQInput, XQSelect, XQSegmented } from '../xq-ui';
import { UserTermList } from './reader/DianJiEntityCard';
import { listUserTerms, subscribeUserTerms } from '../../utils/dianjiEntities';
import DianJiNotesPanel from './reader/DianJiNotesPanel';
import { listDianjiNotes, saveDianjiNote, removeDianjiNote, subscribeDianjiNotes, notesToMarkdown, notesCountText } from '../../utils/dianjiNotes';
import { sendNotesToAiAnalysis, citeErrorText } from '../../utils/dianjiCite';
import { downloadTextFile, describeSaveResult } from '../../utils/fileSave';
import { matchesUserQuery, ensureScriptConverter } from '../../utils/scriptMode';
import { pushDianjiUndo } from '../../utils/dianjiUndo';

// 典籍「笔记」页:所有书的划线、批注、存回的 AI 解释与整段收藏,一处看全。
// 可按书、颜色、标签筛,按字找;点一条回到书里原处;导出 Markdown;筛出的一组整组发给 AI 分析当参考。
// 做法参照主流阅读器「笔记与标注」的汇总页。
export default function DianJiNotebook({ marks, onOpenNote, onOpenMark, onDropMark, keep }){
	const [notes, setNotes] = React.useState(()=>listDianjiNotes());
	React.useEffect(()=>subscribeDianjiNotes(()=>setNotes(listDianjiNotes())), []);
	// 筛选留在页面外的记忆里:进书再「返回笔记」时原样还在(与检索页、书架同一做法)
	const kept = (keep && keep.current && keep.current.notebook) || {};
	const [q, setQ] = React.useState(kept.q || '');
	const [book, setBook] = React.useState(kept.book || '');
	const [tab, setTab] = React.useState(kept.tab === 'terms' ? 'terms' : 'notes');   // 批注与收藏 | 我的词表(跨书的读者数据,与笔记放在一处)
	React.useEffect(()=>{ if(keep && keep.current){ keep.current.notebook = { q, book, tab }; } }, [q, book, tab, keep]);
	const [terms, setTerms] = React.useState(()=>listUserTerms());
	React.useEffect(()=>subscribeUserTerms(()=>setTerms(listUserTerms())), []);
	const books = React.useMemo(()=>{
		const m = {};
		notes.forEach((n)=>{ const k = `${n.mine ? 'm' : 'b'}:${n.book}`; m[k] = m[k] || { key: k, title: n.title || n.book, n: 0 }; m[k].n += 1; });
		(marks || []).forEach((x)=>{ const k = `${x.mine ? 'm' : 'b'}:${x.book}`; m[k] = m[k] || { key: k, title: x.title || x.book, n: 0 }; m[k].n += 1; });
		return Object.values(m).sort((a, b)=>b.n - a.n);
	}, [notes, marks]);
	// 简繁互认:批注里多是古籍繁体,检索词可能是简体 —— 先载入简繁对照(载入后重画一次)
	const [, setConvReady] = React.useState(false);
	React.useEffect(()=>{ let dead = false; ensureScriptConverter().then(()=>{ if(!dead){ setConvReady(true); } }).catch(()=>{}); return ()=>{ dead = true; }; }, []);
	const word = q.trim();
	const inBook = (x)=>!book || `${x.mine ? 'm' : 'b'}:${x.book}` === book;
	const hasWord = (parts)=>!word || parts.some((p)=>matchesUserQuery(`${p || ''}`, word, { anyScript: true }));
	const shownNotes = notes.filter((n)=>inBook(n) && hasWord([n.anchor && n.anchor.exact, n.note, n.title, n.chapterTitle, n.tags.join(' '), n.ai && n.ai.excerpt]));
	const shownMarks = (marks || []).filter((m)=>inBook(m) && hasWord([m.text, m.title, m.chapterTitle]));
	const save = (n)=>{ const r = saveDianjiNote(n); if(!r.ok){ message.error('没能保存:本机存储写不进(多半是磁盘空间不足;打的字还在编辑框里)'); } return r; };
	const remove = (n)=>{
		const r = removeDianjiNote(n.id);
		if(!r.ok){ message.error('没能删除:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); return; }
		const key = `dianji-undo-${n.id}`;
		const undo = pushDianjiUndo({ label: '删掉的批注', undo: ()=>saveDianjiNote(n) });
		message.open({ key, type: 'success', duration: 8, content: <span>已删掉这条批注 <XQButton size="small" type="link" onClick={()=>{ undo(); message.destroy(key); }}>撤销(⌘Z)</XQButton></span> });
	};
	const title = book ? `《${(books.find((b)=>b.key === book) || {}).title || ''}》笔记` : '典籍笔记';
	// 导出:存成了 / 取消了 / 没存成都如实说(桌面版走系统的存储对话框)
	const exportAll = async (list, mk)=>{
		const r = await downloadTextFile(`${title.replace(/[《》\\/:*?"<>|]/g, '')}.md`, notesToMarkdown(list, { title, marks: mk }), 'text/markdown;charset=utf-8');
		const d = describeSaveResult(r, `已导出 ${list.length} 条批注${mk && mk.length ? `、${mk.length} 段收藏` : ''}`);
		message[d.type](d.text);
	};
	// 发给 AI:发的就是面板上看得见的那些(筛了颜色 / 标签时整段收藏不显示,也不发)
	const send = async (list, mk)=>{
		try{
			const r = await sendNotesToAiAnalysis(list, { title, marks: mk || [] });
			message.success(`已加入 AI 分析的参考(现在共 ${r.total} 项);到「AI分析」提问时会带上`);
		}catch(e){ message.error(citeErrorText(e)); }
	};
	return (
		<div className="dianji-main">
			<header className="dianji-head">
				<div><h1 className="dianji-h1">笔记</h1><div className="dianji-sub">{notesCountText(notes, marks)}</div></div>
				<XQSegmented name="dianji-notebook-tab" aria-label="笔记页" value={tab} options={[{ value: 'notes', label: '批注与收藏' }, { value: 'terms', label: `我的词表 ${terms.length}` }]} onChange={(e)=>setTab(e.target.value)} />
			</header>
			{tab === 'terms' ? (
				<div className="dianji-scroll">
					<p className="dianji-side-hint">自己加的人名 / 书名 / 术语,以及「不要标」的词;全书库读到都按这里标。加词:读书时选中几个字点「⋯ → 加进词表」,或点正文里的标注。</p>
					<UserTermList terms={terms} />
				</div>
			) : null}
			{tab === 'terms' ? null : <React.Fragment>{!notes.length && !(marks || []).length ? null : <div className="dianji-filters dianji-notebook-filters">
				<XQInput allowClear value={q} onChange={(e)=>setQ(e.target.value)} placeholder="在笔记里找(原文、批注、标签、书名)" aria-label="在笔记里找" style={{ flex: '1 1 220px', maxWidth: 360 }} />
				<XQSelect value={book} onChange={(v)=>setBook(v || '')} style={{ minWidth: 200 }} aria-label="只看哪本书" dropdownMatchSelectWidth={false}
					options={[{ value: '', label: `全部书(${books.length})` }].concat(books.map((b)=>({ value: b.key, label: `《${b.title}》 ${b.n}` })))} />
			</div>}
			<div className="dianji-scroll">
				{!notes.length && !(marks || []).length ? <div className="dianji-empty"><p>还没有笔记</p><ul><li>读书时选中几个字,选区旁的工具条可以划线、写批注、问 AI。</li><li>整段收藏:鼠标移到段落上,点右侧的「⋯」→「整段收藏」(或按 B)。</li></ul></div> : (
					<div className="dianji-notebook">
						<DianJiNotesPanel notes={shownNotes} marks={shownMarks} chapter={-1} lost={[]} showBook onOpen={onOpenNote} onSave={save} onRemove={remove}
							onOpenMark={onOpenMark} onDropMark={onDropMark} onExport={exportAll} onSendToAi={send} />
					</div>
				)}
			</div></React.Fragment>}
		</div>
	);
}
