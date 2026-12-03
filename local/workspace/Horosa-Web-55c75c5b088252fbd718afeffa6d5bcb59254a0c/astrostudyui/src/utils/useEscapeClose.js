// 自绘弹层(点遮罩关闭的那种 / 择日概览浮窗)的键盘关闭:按 Esc 关「最上面那一层」。
// 层栈:每个开着的自绘弹层登记一层,后开的在栈顶;Esc 在捕获阶段(window,先于 React 与 antd 的监听)只交给栈顶那层,
// 交出去就 stopPropagation —— 包着它的 antd Modal(如择日工作台)不会跟着整台关掉(此前冒泡阶段监听、不拦截,
// 按 Esc 想关日卡 / 概览浮窗,工作台一起关了)。栈空时不拦,Esc 照常给 antd 弹窗。输入法组字中的 Esc 不算(那是取消组字)。
import { useEffect, useRef } from 'react';

const layers = [];
let installed = false;

// 这一层现在看得见吗:登记时给了根节点的,根节点没有盒子(所在页签切走后整页 display:none、组件只冻结不卸载)= 看不见,
// Esc 不交给它 —— 否则别的页里藏着的浮窗会吞掉这一页的 Esc。没给根节点的照旧算看得见
function layerVisible(entry){
	const root = entry.root && entry.root.current;
	if(!entry.root){ return true; }
	if(!root){ return false; }
	return typeof root.getClientRects !== 'function' || root.getClientRects().length > 0;
}
// 定向放行:某一层要把这一下 Esc 交给自己里面的控件处理(如弹层里正展开的下拉自己收起),
// 就派发一个带这个记号的 Esc 到那个控件上,层栈不拦它
export const ESCAPE_PASS_THROUGH = '__horosaEscPassThrough';
export function dispatchPassThroughEscape(target){
	if(!target || typeof target.dispatchEvent !== 'function' || typeof KeyboardEvent === 'undefined'){ return false; }
	const ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true });
	try{ Object.defineProperty(ev, ESCAPE_PASS_THROUGH, { value: true }); }catch(err){ ev[ESCAPE_PASS_THROUGH] = true; }
	target.dispatchEvent(ev);
	return true;
}
function onKeyDown(e){
	// 组字中:isComposing;系统内核在结束组字的那一下按键上 isComposing 已是 false、keyCode 是 229,两条一起判
	if(e.key !== 'Escape' || e.isComposing || e.keyCode === 229 || e.defaultPrevented || e[ESCAPE_PASS_THROUGH]){ return; }
	let top = null;
	for(let i = layers.length - 1; i >= 0; i -= 1){ if(layerVisible(layers[i])){ top = layers[i]; break; } }
	if(!top || typeof top.ref.current !== 'function'){ return; }
	e.preventDefault();
	e.stopPropagation();
	if(typeof e.stopImmediatePropagation === 'function'){ e.stopImmediatePropagation(); }
	top.ref.current(e);
}

// rootRef(可选):这一层的根节点(ref);给了就只在它看得见时接 Esc
export function useEscapeClose(onClose, active = true, rootRef){
	const ref = useRef(onClose);
	ref.current = onClose;
	useEffect(()=>{
		if(!active || typeof window === 'undefined'){ return undefined; }
		if(!installed){ window.addEventListener('keydown', onKeyDown, true); installed = true; }
		const entry = { ref, root: rootRef || null };
		layers.push(entry);
		return ()=>{
			const i = layers.indexOf(entry);
			if(i >= 0){ layers.splice(i, 1); }
		};
	}, [active, rootRef]);   // rootRef 是 ref 对象(引用不变):列进依赖不会多登记
}

// 测试用:当前登记的层数
export function __escapeLayerCountForTests(){ return layers.length; }
