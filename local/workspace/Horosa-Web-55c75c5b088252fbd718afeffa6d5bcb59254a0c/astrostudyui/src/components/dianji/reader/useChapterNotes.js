import React from 'react';
import { listDianjiNotes, notesOf, resolveAnchor, saveDianjiNote, removeDianjiNote, subscribeDianjiNotes } from '../../../utils/dianjiNotes';
import { sourceText } from './blocks';

// 阅读器用的批注:这本书全部批注 + 这一卷的按段落挂好的划线(锚点按原文找回原处,找不回的单列)。
// 存取都经 utils/dianjiNotes(单一出处);别处改了(笔记本页、别的窗口)这里跟着重读。
export default function useChapterNotes({ bookId, mine, chapter, blocks }){
	const [all, setAll] = React.useState(()=>listDianjiNotes());
	React.useEffect(()=>subscribeDianjiNotes(()=>setAll(listDianjiNotes())), []);
	const bookNotes = React.useMemo(()=>notesOf(all, { book: bookId, mine }), [all, bookId, mine]);
	const texts = React.useMemo(()=>(blocks || []).map(sourceText), [blocks]);
	const resolved = React.useMemo(()=>bookNotes.filter((n)=>n.chapter === chapter).map((n)=>({ note: n, at: n.anchor ? resolveAnchor(n.anchor, texts) : null })), [bookNotes, chapter, texts]);
	const byPara = React.useMemo(()=>{
		const m = {};
		resolved.forEach(({ note, at })=>{
			if(!at || at.status === 'lost'){ return; }
			(m[at.para] = m[at.para] || []).push({ id: note.id, start: at.start, end: at.end, color: note.color, note: note.note, moved: at.status === 'moved' });
		});
		return m;
	}, [resolved]);
	const lost = React.useMemo(()=>resolved.filter((x)=>x.note.anchor && x.at && x.at.status === 'lost').map((x)=>x.note.id), [resolved]);
	// 书库更新后按原文在别处找回的:照样画出来,但标「请核对」(找回不等于一定对)
	const moved = React.useMemo(()=>resolved.filter((x)=>x.at && x.at.status === 'moved').map((x)=>x.note.id), [resolved]);
	// 批注 id → 现在在第几段:先建好表(此前每次查都从头找一遍,按段查 AI 解释时成了段数 × 批注数)
	const paraIndex = React.useMemo(()=>{ const m = new Map(); resolved.forEach((x)=>{ if(x.at && x.at.status !== 'lost'){ m.set(x.note.id, x.at.para); } }); return m; }, [resolved]);
	const paraOf = React.useCallback((id)=>(paraIndex.has(id) ? paraIndex.get(id) : null), [paraIndex]);
	const save = React.useCallback((entry)=>saveDianjiNote(entry), []);
	const remove = React.useCallback((id)=>removeDianjiNote(id), []);
	return { bookNotes, byPara, lost, moved, texts, paraOf, save, remove };
}
