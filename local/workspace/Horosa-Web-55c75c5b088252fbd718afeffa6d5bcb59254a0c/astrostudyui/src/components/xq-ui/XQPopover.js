// 键盘可达的点击浮层(antd Popover 外包一层;对话框式浮层的单一实现):
//   ① 打开:焦点放进浮层里第一个可聚焦的控件;② Tab / Shift+Tab 在浮层里转,不跑到页面上;
//   ③ Esc 关(登记进全站 Esc 层栈:antd 4 的 Popover 自己不认 Esc;鼠标点开时 WebKit 不把焦点给触发按钮,所以不看焦点在哪);
//      浮层里某个下拉正展开时,这一下 Esc 只收起那个下拉;
//   ④ 关掉后焦点若在浮层里或丢了,交回触发按钮;焦点已被用户放到别处的不动。点外面关的行为照旧(antd 判)。
// 依据:WAI-ARIA APG《Dialog (Modal) Pattern》键盘交互、WCAG 2.1.2 无键盘陷阱 / 2.4.3 焦点顺序。
// 可受控(open + onOpenChange)也可不受控;ariaLabel = 浮层的可读名(role=dialog)。
// 两种 Tab 走法(都按 APG):缺省 = Tab 在浮层里转(浮层挂在页尾,放出去焦点会掉到页面最后);
//   tabOut = 非模态走法:在最后一个控件上按 Tab 收起、焦点走到触发按钮后面的下一个控件,在第一个上按 ⇧Tab 收起、回到触发按钮
//   (一句话里的词块、工具条上的面板这类「顺手改一下接着往下走」的浮层用它)。
// initialFocus(浮层根) → 元素:打开时先给谁(如当前选中的那一档);缺省 = 第一个 Tab 停得上的控件;浮层里一个都没有时给浮层本身(读屏念得到内容)。
// Tab 停顿只认真停得上的:tabindex=-1(漫游焦点组里没选中的)与同组已有选中项时没选中的单选不算。
import React from 'react';
import { Popover } from 'antd';
import { useEscapeClose, dispatchPassThroughEscape, ESCAPE_PASS_THROUGH } from '../../utils/useEscapeClose';
import { focusIsLost, focusSoft, hasLayoutBox, focusablesIn } from '../../utils/focusReturn';

// 容器里按 Tab 真会停的控件(文档次序)
export function tabStopsIn(root){
	return focusablesIn(root).filter((x)=>{
		if(x.tabIndex < 0){ return false; }
		if(x.type === 'radio' && !x.checked && x.name){
			const group = Array.from(root.querySelectorAll('input[type="radio"]')).filter((r)=>r.name === x.name);
			if(group.some((r)=>r.checked)){ return false; }
		}
		return true;
	});
}
// 挂在页尾的浮层 / 下拉 / 收起后仍挂着的抽屉:都不是「页面上的下一个控件」
const BODY_OVERLAYS = '.ant-popover, .ant-dropdown, .ant-select-dropdown, .ant-picker-dropdown, .ant-tooltip, .ant-drawer:not(.ant-drawer-open)';
// 页面上(浮层之外)文档次序里紧跟 el 的下一个 Tab 停顿(Tab 停顿口径同 tabStopsIn,另去掉看不见的)
function nextStopAfter(el){
	if(!el || typeof document === 'undefined' || !document.body){ return null; }
	const list = tabStopsIn(document.body).filter((x)=>!(x.closest && x.closest(BODY_OVERLAYS))
		&& !(typeof window !== 'undefined' && window.getComputedStyle && window.getComputedStyle(x).visibility === 'hidden'));
	return list.find((x)=>x !== el && !el.contains(x) && (el.compareDocumentPosition(x) & 4)) || null;
}
// 走出浮层落到页面上的控件:照原生 Tab 滚进视野(浮层里的程序聚焦不滚,浮层本就看得见)
function focusIntoView(el){
	if(!el || typeof el.focus !== 'function'){ return; }
	try{ el.focus(); }catch(e){ /* noop */ }
}

let popSeq = 0;
export function XQPopover({ content, ariaLabel, open: openProp, onOpenChange, overlayClassName, children, trigger: triggerKind, tabOut, initialFocus, ...rest }){
	const idRef = React.useRef(null);
	if(idRef.current === null){ popSeq += 1; idRef.current = `horosa-xq-pop-${popSeq}`; }
	const popCls = idRef.current;
	const controlled = openProp !== undefined;
	const [openSelf, setOpenSelf] = React.useState(false);
	const open = controlled ? !!openProp : openSelf;
	const triggerRef = React.useRef(null);
	const popEl = ()=>(typeof document === 'undefined' ? null : document.querySelector(`.${popCls}`));
	const restoreFocus = ()=>{
		const pop = popEl();
		setTimeout(()=>{
			if(typeof document === 'undefined'){ return; }
			const a = document.activeElement;
			if(!(pop && a && pop.contains(a)) && !focusIsLost()){ return; }
			const t = triggerRef.current;
			if(t && t.isConnected && hasLayoutBox(t)){ focusSoft(t); }
		}, 0);
	};
	const change = (v)=>{
		if(!controlled){ setOpenSelf(!!v); }
		if(typeof onOpenChange === 'function'){ onOpenChange(!!v); }
		if(!v){ restoreFocus(); }
	};
	const changeRef = React.useRef(change);
	changeRef.current = change;
	const optRef = React.useRef({ tabOut, initialFocus });
	optRef.current = { tabOut, initialFocus };
	const anchorRef = React.useRef(null);   // 浮层里最近一次按下鼠标的位置(从那里接着 Tab)
	// 层根给触发按钮:所在页签切走(整页 display:none、组件只冻结不卸载)时这一层不吞别页的 Esc
	useEscapeClose(()=>{
		const pop = popEl();
		const openSel = pop ? pop.querySelector('.ant-select-open input') : null;
		if(openSel){
			// 交给这个下拉自己收(rc-select 收到 Esc 即收起并止住冒泡);定向放行,层栈不拦这一下
			dispatchPassThroughEscape(openSel);
			return;
		}
		changeRef.current(false);
	}, open, triggerRef);
	React.useEffect(()=>{
		if(!open || typeof document === 'undefined'){ return undefined; }
		anchorRef.current = null;
		const onDown = (e)=>{
			const pop = popEl();
			anchorRef.current = (pop && e.target && pop.contains(e.target)) ? e.target : null;
		};
		const t = setTimeout(()=>{
			const pop = popEl();
			if(!pop || pop.contains(document.activeElement)){ return; }
			const want = typeof optRef.current.initialFocus === 'function' ? optRef.current.initialFocus(pop) : null;
			const f = want || tabStopsIn(pop)[0] || pop.querySelector('[role="dialog"]');
			if(f){ focusSoft(f); }
		}, 0);
		const onKey = (e)=>{
			if(e.key !== 'Tab' || e.isComposing || e.keyCode === 229){ return; }
			const a = document.activeElement;
			const pop = popEl();
			if(!(pop && a && pop.contains(a))){ return; }
			const items = tabStopsIn(pop);
			const atDialog = a.getAttribute && a.getAttribute('role') === 'dialog';   // 焦点在浮层本身
			if(!items.length && !atDialog){ return; }
			if(atDialog && items.length){
				// 焦点在浮层本身、里面却有控件:多半是点了浮层里的字或按钮(macOS WebKit 点按钮不把焦点给按钮,落到最近的可聚焦祖先 = 浮层)。
				// 照原生「从点的位置接着走」:点过的位置之后 / 之前最近的控件;没点过就从第一个起(⇧Tab 按走到头处理)
				let anchor = anchorRef.current && anchorRef.current.isConnected && pop.contains(anchorRef.current) ? anchorRef.current : null;
				if(anchor){ const owner = items.find((x)=>x.contains(anchor)); if(owner){ anchor = owner; } }
				let target = null;
				if(anchor){
					target = e.shiftKey
						? items.filter((x)=>x !== anchor && !x.contains(anchor) && (anchor.compareDocumentPosition(x) & 2)).pop() || null
						: items.find((x)=>x !== anchor && (anchor.compareDocumentPosition(x) & 4)) || null;
				}else if(!e.shiftKey){
					target = items[0];
				}
				if(target){
					e.preventDefault();
					e.stopPropagation();
					focusSoft(target);
					return;
				}
			}else if(!atDialog){
				const edge = e.shiftKey ? items[0] : items[items.length - 1];
				if(a !== edge){ return; }
			}
			// 走到头(或浮层里没有控件)
			e.preventDefault();
			e.stopPropagation();
			if(optRef.current.tabOut){
				const t0 = triggerRef.current;
				const next = e.shiftKey ? null : nextStopAfter(t0);
				changeRef.current(false);
				if(next){ focusIntoView(next); }else if(t0){ focusSoft(t0); }
				return;
			}
			if(items.length){ focusSoft(e.shiftKey ? items[items.length - 1] : items[0]); }
		};
		document.addEventListener('keydown', onKey, true);
		document.addEventListener('mousedown', onDown, true);
		return ()=>{ clearTimeout(t); document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onDown, true); };
	}, [open]);   // eslint-disable-line react-hooks/exhaustive-deps
	const childRef = React.isValidElement(children) ? children.ref : null;
	const trigger = React.isValidElement(children) ? React.cloneElement(children, {
		ref: (node)=>{
			triggerRef.current = node || null;
			if(typeof childRef === 'function'){ childRef(node); }
			else if(childRef && typeof childRef === 'object'){ childRef.current = node; }
		},
		'aria-haspopup': 'dialog',
		'aria-expanded': open ? 'true' : 'false',
	}) : children;
	return (
		<Popover {...rest}
			content={<div role="dialog" tabIndex={-1} aria-label={ariaLabel || undefined} onKeyDown={(e)=>{ if(e.nativeEvent && e.nativeEvent[ESCAPE_PASS_THROUGH]){ e.stopPropagation(); } }}>{content}</div>}
			trigger={triggerKind || 'click'} open={open} onOpenChange={change}
			overlayClassName={`${overlayClassName || ''} ${popCls}`.trim()}>
			{trigger}
		</Popover>
	);
}

export default XQPopover;
