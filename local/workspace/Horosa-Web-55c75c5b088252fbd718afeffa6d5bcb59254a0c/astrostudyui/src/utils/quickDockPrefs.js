// 本盘动作栏(底栏)的自定义:中间区放哪些常用按钮(按页面类:命 / 卜 / 工具各一份,同类页同一组、位置一致)。
//   依据 桌面应用工具栏的通行规范:中间区让人自己加、删、排(左端的当前对象与主动作、右端的固定动作不可改);
//   给一组合理的缺省(各组导航里排在最前的几页),「恢复默认」回到它。
//   存法:一把设置键(随备份走,见 storageKeyRegistry);条目是「页:键」或「页:星运|子页签」或「抽屉:键」。
import { safeLocalStorageGet, safeLocalStorageSet } from './safeStorage';

export const QUICK_DOCK_PREFS_KEY = 'horosa.quickdock.prefs.v1';
export const QUICK_DOCK_PREFS_EVENT = 'horosa:quickdock-prefs';
export const QUICK_DOCK_MAX_PINS = 6;
export const QUICK_DOCK_KINDS = Object.freeze(['ming', 'bu', 'tool']);

// 缺省只放左端菜单里没有的(命类的技法都已在「同盘看」里、命盘 / 事盘列表都已在「当前盘 ▾」里,再放一遍是占位重复):
//   命类 = 黄历 / 典籍 / 验证(查日子、翻原文、拿自己的命盘验断语);卜类 = 黄历 / 择日 / 典籍;工具类 = 黄历 / 典籍
export const QUICK_DOCK_DEFAULT_PINS = Object.freeze({
	ming: Object.freeze(['nav:calendar', 'nav:dianji', 'nav:verify']),
	bu: Object.freeze(['nav:calendar', 'nav:zeri', 'nav:dianji']),
	tool: Object.freeze(['nav:calendar', 'nav:dianji']),
});

const PIN_RE = /^(nav|drawer):[a-zA-Z0-9_|-]{1,40}$/;

function readAll(){
	try{
		const v = JSON.parse(safeLocalStorageGet(QUICK_DOCK_PREFS_KEY) || 'null');
		return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
	}catch(e){
		return {};
	}
}

function cleanPins(list){
	const out = [];
	(Array.isArray(list) ? list : []).forEach((x)=>{
		const id = `${x || ''}`;
		if(PIN_RE.test(id) && out.indexOf(id) < 0 && out.length < QUICK_DOCK_MAX_PINS){ out.push(id); }
	});
	return out;
}

// 这一类页的常用按钮(没改过 = 缺省)
export function getDockPins(kind){
	const k = QUICK_DOCK_KINDS.indexOf(kind) >= 0 ? kind : 'ming';
	const all = readAll();
	const mine = all[k] && Array.isArray(all[k].pins) ? cleanPins(all[k].pins) : null;
	return mine || QUICK_DOCK_DEFAULT_PINS[k].slice();
}

export function isDefaultPins(kind){
	const all = readAll();
	return !(all[kind] && Array.isArray(all[kind].pins));
}

function emit(){
	try{ window.dispatchEvent(new CustomEvent(QUICK_DOCK_PREFS_EVENT)); }catch(e){ /* 无窗口(测试 / 无头)不广播 */ }
}

// 写入;null = 恢复默认。返回是否真写进了本机
export function setDockPins(kind, pins){
	if(QUICK_DOCK_KINDS.indexOf(kind) < 0){ return false; }
	const all = readAll();
	const next = { ...all, v: 1 };
	if(pins === null){ delete next[kind]; }else{ next[kind] = { pins: cleanPins(pins) }; }
	const ok = safeLocalStorageSet(QUICK_DOCK_PREFS_KEY, JSON.stringify(next));
	emit();
	return ok !== false;
}

// 订阅:任一处改了,所有底栏一起换
export function subscribeDockPins(fn){
	if(typeof window === 'undefined'){ return ()=>{}; }
	const h = ()=>fn();
	const onStorage = (e)=>{ if(!e || e.key === QUICK_DOCK_PREFS_KEY){ fn(); } };
	window.addEventListener(QUICK_DOCK_PREFS_EVENT, h);
	window.addEventListener('storage', onStorage);
	return ()=>{ window.removeEventListener(QUICK_DOCK_PREFS_EVENT, h); window.removeEventListener('storage', onStorage); };
}
