// 「验证」页没存的改动(草稿)、编辑历史与本页撤销栈。(已锁定断语的草稿现写盘:verifyStore.putDraft;下面的内存草稿只留作兼容)
//
// 草稿跟着断语走:离开本页(切到别的页签再回来)不丢 —— 存在内存里、这次开机内有效;不写盘(存不存由人决定,
// 「保存」或运行时才写进断语库)。每条断语一份,最多 DRAFTS_MAX 条,多了丢最早放下的那条。
// 编辑历史:每改一次命题记一步,⌘Z 撤销、⇧⌘Z 重做(桌面应用撤销 / 重做的通行规范:撤销要覆盖用户做的每一步编辑,
// 不只文本框里的字)。一步 = 改之前的草稿(null = 已存的那份,即没有改动)。
export const DRAFTS_MAX = 20;
export const HISTORY_MAX = 50;

const DRAFTS = new Map();
export function rememberDraft(id, draft){
	if(!id){ return; }
	DRAFTS.delete(id);
	if(!draft){ return; }
	DRAFTS.set(id, draft);
	while(DRAFTS.size > DRAFTS_MAX){ DRAFTS.delete(DRAFTS.keys().next().value); }
}
export function recallDraft(id){ return (id && DRAFTS.get(id)) || null; }
export function forgetDraft(id){ if(id){ DRAFTS.delete(id); } }
export function __resetDraftsForTests(){ DRAFTS.clear(); }

export const emptyHistory = ()=>({ past: [], future: [] });
// 记一步:改之前是 prev;新的一步清掉重做栈
export function historyPush(h, prev){ return { past: (h ? h.past : []).concat([prev === undefined ? null : prev]).slice(-HISTORY_MAX), future: [] }; }
// 撤销:回到上一步;cur = 现在的草稿(进重做栈)。没得撤 = null
export function historyUndo(h, cur){
	if(!h || !h.past.length){ return null; }
	return { history: { past: h.past.slice(0, -1), future: [cur === undefined ? null : cur].concat(h.future).slice(0, HISTORY_MAX) }, value: h.past[h.past.length - 1] };
}
export function historyRedo(h, cur){
	if(!h || !h.future.length){ return null; }
	return { history: { past: h.past.concat([cur === undefined ? null : cur]).slice(-HISTORY_MAX), future: h.future.slice(1) }, value: h.future[0] };
}

// ── 本页的撤销栈(验证页):改命题、放弃、排除、删除、改名、新建都记一步;⌘Z 撤回、⇧⌘Z 重做 ──
// 一步 = { id(哪条断语), label(给人看), undo(), redo(), key(可合并的同一处改动), at };
// 同一处(key 相同)连着改、间隔不到 COALESCE_MS 的合成一步(在同一个输入框里打字不会每个字一步):留最早那步的撤回、换成最新的重做
export const UNDO_MAX = 100;
export const COALESCE_MS = 1500;
export const emptyUndo = ()=>({ past: [], future: [] });
export function undoPush(stack, entry, now){
	const s = stack || emptyUndo();
	const t = Number.isFinite(now) ? now : Date.now();
	const top = s.past[s.past.length - 1];
	if(entry.key && top && top.key === entry.key && t - top.at < COALESCE_MS){
		const merged = { ...top, redo: entry.redo, at: t };
		return { past: s.past.slice(0, -1).concat([merged]), future: [] };
	}
	return { past: s.past.concat([{ ...entry, at: t }]).slice(-UNDO_MAX), future: [] };
}
// 撤回最近一步:回 { stack, entry };没有可撤的 = null
export function undoTake(stack){
	if(!stack || !stack.past.length){ return null; }
	const entry = stack.past[stack.past.length - 1];
	return { stack: { past: stack.past.slice(0, -1), future: [entry].concat(stack.future).slice(0, UNDO_MAX) }, entry };
}
export function redoTake(stack){
	if(!stack || !stack.future.length){ return null; }
	const entry = stack.future[0];
	return { stack: { past: stack.past.concat([entry]).slice(-UNDO_MAX), future: stack.future.slice(1) }, entry };
}
// 撤回指定的那一步(提示里点「撤销」:撤的是那一件,不一定是最近一件)
export function undoTakeEntry(stack, entry){
	if(!stack){ return null; }
	const i = stack.past.indexOf(entry);
	if(i < 0){ return null; }
	return { stack: { past: stack.past.slice(0, i).concat(stack.past.slice(i + 1)), future: [entry].concat(stack.future).slice(0, UNDO_MAX) }, entry };
}
