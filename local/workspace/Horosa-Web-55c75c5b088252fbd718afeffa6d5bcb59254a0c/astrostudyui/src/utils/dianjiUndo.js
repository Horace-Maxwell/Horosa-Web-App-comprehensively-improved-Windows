// 典籍页的「撤销」:删批注、移出整段收藏、从词表删一个词 —— 除了提示里的「撤销」(几秒就消失,键盘也来不及点到),
// 在典籍页任何时候按 ⌘Z 撤回最近一件(一件一件往回撤,最多记 20 件;只在本次打开软件期间有效)。
// WCAG 2.2.1(时间可调)/ 3.3.4(防错:可撤回);可用性启发式「用户控制与自由」。
export const DIANJI_UNDO_MAX = 20;
const stack = [];

// entry = { label: '删掉的批注', undo: ()=>({ ok }) };回撤销函数(给提示里的按钮用:点了也从栈里拿掉这一件)
export function pushDianjiUndo(entry){
	if(!entry || typeof entry.undo !== 'function'){ return ()=>({ ok: false }); }
	const item = { label: `${entry.label || ''}`, undo: entry.undo };
	stack.push(item);
	if(stack.length > DIANJI_UNDO_MAX){ stack.shift(); }
	return ()=>{
		const i = stack.indexOf(item);
		if(i < 0){ return { ok: false, gone: true }; }
		stack.splice(i, 1);
		return runOne(item);
	};
}
function runOne(item){
	let r;
	try{ r = item.undo(); }catch(e){ r = { ok: false }; }
	return { ok: !(r && r.ok === false), label: item.label };
}
// ⌘Z:撤回最近一件;没有可撤的回 null
export function undoLastDianji(){
	const item = stack.pop();
	return item ? runOne(item) : null;
}
export function dianjiUndoCount(){ return stack.length; }
export function __resetDianjiUndoForTests(){ stack.length = 0; }
