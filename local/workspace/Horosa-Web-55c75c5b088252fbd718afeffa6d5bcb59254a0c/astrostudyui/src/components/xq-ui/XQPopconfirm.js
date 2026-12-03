// 全站确认气泡统一件(删除 / 清空 / 重置 / 合并之类的二次确认)—— 键盘与读屏用得了,各处调用照 antd Popconfirm 写法不变。
// 依据:WCAG 2.2 SC 2.1.1 键盘、SC 2.4.3 焦点次序;WAI-ARIA APG 对话框模式(打开把焦点放进去、Esc 关、关掉回到打开它的控件)。
//   ① 打开时焦点落在「取消」(破坏性操作缺省停在不破坏的那一项),而且每次打开都落 —— 气泡每次打开重新挂载
//      (antd 缺省关掉只藏不卸,autoFocus 只在第一次挂载时生效,第二次打开焦点就不进气泡了)。
//   ② 焦点在气泡里时 Tab / Shift+Tab 只在气泡的几个按钮间打转(APG 警示对话框:焦点不出对话框)。气泡照 antd 缺省挂 body
//      (不挂进弹窗面板:统一弹窗的面板为圆角裁边是 overflow:hidden,挂进去靠边的气泡会被裁掉);调用方给了 getPopupContainer 的照调用方的。
//   ③ 关掉(取消 / 确定 / Esc / 点外面)后焦点若在气泡里或丢了,交回触发控件;触发控件也没了(确定后整块卸掉),
//      交给所在弹窗 / 抽屉(Tab 仍在弹窗里转、Esc 仍关得掉弹窗)。焦点已被用户放到别处的不动。
//   ④ 开着时按 Esc 只关气泡,不连带关掉外层弹窗 / 抽屉 / 自绘浮层:打开期间登记进全站 Esc 层栈(utils/useEscapeClose,
//      window 捕获阶段、后开的在栈顶)—— 与自绘弹层同一套机制,不看焦点在哪(鼠标点开时 WebKit 不把焦点给按钮)。
//   ⑥ antd 4 的 Popconfirm 不认 description(那是 5.x 的属性,传了也不显示):统一件把它排在标题下面。
//   ⑤ 触发控件是不可聚焦的 <a>(无 href)/ <span> 之类的,补成 Tab 停得上、回车 / 空格打得开。
import React from 'react';
import { Popconfirm } from 'antd';
import { focusIsLost, focusSoft, hasLayoutBox, focusablesIn } from '../../utils/focusReturn';
import { useEscapeClose } from '../../utils/useEscapeClose';

const SCOPE_SELECTOR = '.ant-modal-content, .ant-drawer-content';
const SCOPE_RETURN_SELECTOR = '.ant-modal-wrap, .ant-drawer-content';
const NATIVE_FOCUSABLE = { button: 1, input: 1, select: 1, textarea: 1 };
let seq = 0;

function needsKeyboardTrigger(child){
	if(!React.isValidElement(child) || typeof child.type !== 'string'){ return false; }
	const p = child.props || {};
	if(p.tabIndex !== undefined || p.disabled){ return false; }
	if(NATIVE_FOCUSABLE[child.type]){ return false; }
	if(child.type === 'a' && p.href){ return false; }
	return true;
}

export function XQPopconfirm({ getPopupContainer, cancelButtonProps, open, visible, onOpenChange, onVisibleChange, overlayClassName, title, description, children, ...rest }){
	const idRef = React.useRef(null);
	if(idRef.current === null){ seq += 1; idRef.current = `xq-popconfirm-${seq}`; }
	const popCls = idRef.current;
	const triggerRef = React.useRef(null);
	const scopeRef = React.useRef(null);
	const controlledValue = open !== undefined ? open : visible;
	const [innerOpen, setInnerOpen] = React.useState(false);
	const isOpen = controlledValue !== undefined ? !!controlledValue : innerOpen;
	const openRef = React.useRef(isOpen);
	openRef.current = isOpen;

	const popupEl = ()=>(typeof document === 'undefined' ? null : document.querySelector(`.${popCls}`));
	const restoreFocus = ()=>{
		const pop = popupEl();
		const t = triggerRef.current;
		const scope = scopeRef.current;
		setTimeout(()=>{
			if(typeof document === 'undefined'){ return; }
			const a = document.activeElement;
			const inPop = !!(pop && a && pop.contains(a));
			const onAncestor = !!(t && a && a !== t && a.contains && a.contains(t));   // WebKit 鼠标点按钮:焦点落到最近的可聚焦祖先(抽屉根 / 弹窗壳)
			if(!inPop && !onAncestor && !focusIsLost()){ return; }
			if(t && t.isConnected && hasLayoutBox(t) && focusSoft(t)){ return; }
			const back = scope && scope.isConnected ? (scope.closest ? (scope.closest(SCOPE_RETURN_SELECTOR) || scope) : scope) : null;
			if(back){
				if(!back.hasAttribute('tabindex')){ back.setAttribute('tabindex', '-1'); }
				focusSoft(back);
			}
		}, 0);
	};
	const changeOpen = (v, e)=>{
		if(controlledValue === undefined){ setInnerOpen(!!v); }
		if(typeof onOpenChange === 'function'){ onOpenChange(v, e); }
		if(typeof onVisibleChange === 'function'){ onVisibleChange(v, e); }
		if(!v){ restoreFocus(); }
	};
	const changeOpenRef = React.useRef(changeOpen);
	changeOpenRef.current = changeOpen;

	// ④ Esc:登记进全站 Esc 层栈(开着才登记);交回焦点由关闭时的 restoreFocus 统一处理
	useEscapeClose((e)=>changeOpenRef.current(false, e), isOpen);
	// ② Tab 在气泡里打转:document 捕获阶段,只管焦点在气泡里时的首尾两头
	React.useEffect(()=>{
		if(!isOpen || typeof document === 'undefined'){ return undefined; }
		const onKey = (e)=>{
			if(e.key !== 'Tab'){ return; }
			const a = document.activeElement;
			const pop = popupEl();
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
		return ()=>document.removeEventListener('keydown', onKey, true);
	}, [isOpen]);   // eslint-disable-line react-hooks/exhaustive-deps

	// 开着的时候整块被卸掉(确定后所在行 / 面板消失):照样把焦点交回所在弹窗
	React.useEffect(()=>()=>{ if(openRef.current){ restoreFocus(); } }, []);   // eslint-disable-line react-hooks/exhaustive-deps

	const container = (node)=>{
		triggerRef.current = node || null;
		const scope = node && node.closest ? node.closest(SCOPE_SELECTOR) : null;
		scopeRef.current = scope;
		if(typeof getPopupContainer === 'function'){ return getPopupContainer(node); }
		return typeof document !== 'undefined' ? document.body : node;
	};

	let trigger = children;
	if(needsKeyboardTrigger(children)){
		const p = children.props || {};
		trigger = React.cloneElement(children, {
			tabIndex: 0,
			role: p.role || 'button',
			onKeyDown: (e)=>{
				if(typeof p.onKeyDown === 'function'){ p.onKeyDown(e); }
				if(e.defaultPrevented || e.target !== e.currentTarget){ return; }
				if(e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar'){ e.preventDefault(); e.currentTarget.click(); }
			},
		});
	}

	return (
		<Popconfirm
			{...rest}
			title={description ? <div className="xq-popconfirm-title"><div>{title}</div><div className="xq-popconfirm-desc">{description}</div></div> : title}
			open={isOpen}
			onOpenChange={changeOpen}
			destroyTooltipOnHide
			getPopupContainer={container}
			overlayClassName={`${popCls}${overlayClassName ? ` ${overlayClassName}` : ''}`}
			cancelButtonProps={{ autoFocus: true, ...(cancelButtonProps || {}) }}
		>
			{trigger}
		</Popconfirm>
	);
}

export default XQPopconfirm;
