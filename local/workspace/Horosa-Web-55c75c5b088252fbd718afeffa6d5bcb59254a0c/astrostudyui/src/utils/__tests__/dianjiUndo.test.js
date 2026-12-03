// 典籍页的撤销栈:⌘Z 一件一件往回撤;提示里的「撤销」撤的是那一件(撤过就从栈里拿掉,⌘Z 不会再撤一次);最多记 20 件
import { pushDianjiUndo, undoLastDianji, dianjiUndoCount, __resetDianjiUndoForTests, DIANJI_UNDO_MAX } from '../dianjiUndo';
import { saveDianjiNote, removeDianjiNote, listDianjiNotes } from '../dianjiNotes';

beforeEach(()=>{ window.localStorage.clear(); __resetDianjiUndoForTests(); });

test('🔴 删批注后 ⌘Z 放回;一件一件往回撤;栈空回 null', ()=>{
	const a = saveDianjiNote({ book: 'b', chapter: 0, title: '书', anchor: { para: 1, start: 0, end: 2, exact: '甲乙', prefix: '', suffix: '' }, color: 'yellow', note: '一' }).note;
	const b = saveDianjiNote({ book: 'b', chapter: 0, title: '书', anchor: { para: 2, start: 0, end: 2, exact: '丙丁', prefix: '', suffix: '' }, color: 'red', note: '二' }).note;
	removeDianjiNote(a.id); pushDianjiUndo({ label: '删掉的批注', undo: ()=>saveDianjiNote(a) });
	removeDianjiNote(b.id); pushDianjiUndo({ label: '删掉的批注', undo: ()=>saveDianjiNote(b) });
	expect(listDianjiNotes().length).toBe(0);
	expect(undoLastDianji()).toEqual({ ok: true, label: '删掉的批注' });
	expect(listDianjiNotes().map((n)=>n.note)).toEqual(['二']);
	undoLastDianji();
	expect(listDianjiNotes().map((n)=>n.note).sort()).toEqual(['一', '二']);
	expect(undoLastDianji()).toBe(null);
});

test('提示里点「撤销」撤那一件并从栈里拿掉;超过上限丢最早的;撤销写不进如实回 ok:false', ()=>{
	const done = [];
	const u1 = pushDianjiUndo({ label: '一', undo: ()=>{ done.push(1); return { ok: true }; } });
	pushDianjiUndo({ label: '二', undo: ()=>{ done.push(2); return { ok: true }; } });
	expect(u1().ok).toBe(true);
	expect(u1().gone).toBe(true);   // 再点一次:已经撤过
	expect(dianjiUndoCount()).toBe(1);
	expect(undoLastDianji().label).toBe('二');
	expect(done).toEqual([1, 2]);
	for(let i = 0; i < DIANJI_UNDO_MAX + 5; i += 1){ pushDianjiUndo({ label: `${i}`, undo: ()=>({ ok: true }) }); }
	expect(dianjiUndoCount()).toBe(DIANJI_UNDO_MAX);
	__resetDianjiUndoForTests();
	pushDianjiUndo({ label: '坏', undo: ()=>({ ok: false }) });
	expect(undoLastDianji()).toEqual({ ok: false, label: '坏' });
});
