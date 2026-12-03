// 键盘可达的点击浮层(antd Popover 外包一层;对话框式浮层的单一实现):
//   ① 打开:焦点放进浮层里第一个可聚焦的控件;② Tab / Shift+Tab 在浮层里转,不跑到页面上;
//   ③ Esc 关(登记进全站 Esc 层栈:antd 4 的 Popover 自己不认 Esc;鼠标点开时 WebKit 不把焦点给触发按钮,所以不看焦点在哪);
//      浮层里某个下拉正展开时,这一下 Esc 只收起那个下拉;
//   ④ 关掉后焦点若在浮层里或丢了,交回触发按钮;焦点已被用户放到别处的不动。点外面关的行为照旧(antd 判)。
// 依据:WAI-ARIA APG《Dialog (Modal) Pattern》键盘交互、WCAG 2.1.2 无键盘陷阱 / 2.4.3 焦点顺序。
// 可受控(open + onOpenChange)也可不受控;ariaLabel = 浮层的可读名(role=dialog)。
import React from 'react';
import { Popover } from 'antd';
import { useEscapeClose, dispatchPassThroughEscape, ESCAPE_PASS_THROUGH } from '../../utils/useEscapeClose';
import { focusIsLost, focusSoft, hasLayoutBox, focusablesIn, firstFocusableIn } from '../../utils/focusReturn';

let popSeq = 0;
export function XQPopover({ content, ariaLabel, open: openProp, onOpenChange, overlayClassName, children, trigger: triggerKind, ...rest }){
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
		const t = setTimeout(()=>{ const f = firstFocusableIn(popEl()); if(f){ focusSoft(f); } }, 0);
		const onKey = (e)=>{
			if(e.key !== 'Tab'){ return; }
			const a = document.activeElement;
			const pop = popEl();
			if(!(pop && a && pop.contains(a))){ return; }
			const items = focusablesIn(pop);
			if(!items.length){ return; }
			const edge = e.shiftKey ? items[0] : items[items.length - 1];
			if(a !== edge){ return; }
			e.preventDefault();
			e.stopPropagation();
			focusSoft(e.shiftKey ? items[items.length - 1] : items[0]);
		};
		document.addEventListener('keydown', onKey, true);
		return ()=>{ clearTimeout(t); document.removeEventListener('keydown', onKey, true); };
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
			content={<div role="dialog" aria-label={ariaLabel || undefined} onKeyDown={(e)=>{ if(e.nativeEvent && e.nativeEvent[ESCAPE_PASS_THROUGH]){ e.stopPropagation(); } }}>{content}</div>}
			trigger={triggerKind || 'click'} open={open} onOpenChange={change}
			overlayClassName={`${overlayClassName || ''} ${popCls}`.trim()}>
			{trigger}
		</Popover>
	);
}

export default XQPopover;
