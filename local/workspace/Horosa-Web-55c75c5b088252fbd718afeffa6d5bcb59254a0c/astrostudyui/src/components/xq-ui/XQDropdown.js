// 全站下拉菜单统一件(写法同 antd Dropdown:menu / overlay / trigger / placement …)—— 键盘用得了。
// 依据:WAI-ARIA APG 菜单按钮模式(Esc 关菜单、焦点回到菜单按钮;执行菜单项后焦点回到菜单按钮);WCAG 2.2 SC 2.1.1 / 2.4.3。
// 真 WebKit 离屏实测的两处毛病(antd 4 + rc-menu 9 自带的):
//   ① 菜单里按 Esc:下拉先把焦点交回按钮,菜单组件随后(下一帧)又把焦点挪到菜单最后一项(它把「没有选中项时的 Esc」当成
//      「往前一项」从末尾绕回);菜单收起后那一项看不见,焦点落到 body。
//   ② 弹窗 / 抽屉里的下拉按 Esc:同一个按键沿组件树冒到外层,弹窗 / 抽屉整个关掉,菜单反倒留在原处。
// 统一件:开着时登记进全站 Esc 层栈(utils/useEscapeClose:window 捕获阶段、后开的在栈顶、接到即拦下)—— 菜单组件、
// 外层弹窗 / 抽屉、先开的自绘浮层都收不到,只把这一个菜单收起。不看焦点在哪:鼠标点开时 WebKit 不把焦点给按钮
// (落到最近的可聚焦祖先,如抽屉根),键盘进了子菜单时焦点在另挂的子菜单弹层里 —— 这些情形都照样只收菜单。
// 焦点在菜单 / 子菜单里、丢了、或停在按钮的祖先上时交回按钮;用户正在别处(悬停展开的菜单、焦点在输入框)的不动。点了菜单项:收起,下一拍焦点若在菜单里或丢了就交回按钮(处理函数当拍照常执行,不推迟)。
// 开合由统一件管(调用方给了 open 的照调用方的,Esc / 选中时回调 onOpenChange(false))。打开时焦点进不进菜单照调用方的 autoFocus,
// 不替调用方打开:下拉库的 autoFocus 是隔三帧去聚焦,菜单在这之前已收起(快速选中 / 关掉)会抛未捕获的错。
import React from 'react';
import { Dropdown, Menu } from 'antd';
import { focusIsLost, focusSoft, hasLayoutBox } from '../../utils/focusReturn';
import { useEscapeClose } from '../../utils/useEscapeClose';

let seq = 0;

export function XQDropdown({ open, visible, onOpenChange, onVisibleChange, menu, overlay, getPopupContainer, overlayClassName, children, ...rest }){
	const idRef = React.useRef(null);
	if(idRef.current === null){ seq += 1; idRef.current = `xq-dropdown-${seq}`; }
	const cls = idRef.current;
	const triggerRef = React.useRef(null);
	const controlledValue = open !== undefined ? open : visible;
	const [innerOpen, setInnerOpen] = React.useState(false);
	const isOpen = controlledValue !== undefined ? !!controlledValue : innerOpen;

	const changeOpen = (v)=>{
		if(controlledValue === undefined){ setInnerOpen(!!v); }
		if(typeof onOpenChange === 'function'){ onOpenChange(!!v); }
		if(typeof onVisibleChange === 'function'){ onVisibleChange(!!v); }
	};
	const changeOpenRef = React.useRef(changeOpen);
	changeOpenRef.current = changeOpen;
	const popupEl = ()=>(typeof document === 'undefined' ? null : document.querySelector(`.${cls}`));

	useEscapeClose(()=>{
		const a = typeof document !== 'undefined' ? document.activeElement : null;
		const pop = popupEl();
		const t = triggerRef.current;
		const inMenu = !!(a && ((pop && pop.contains(a)) || (a.closest && a.closest('.ant-dropdown-menu-submenu-popup'))));
		const onAncestor = !!(t && a && a !== t && a.contains && a.contains(t));
		changeOpenRef.current(false);
		if(t && t.isConnected && (inMenu || onAncestor || focusIsLost() || a === t)){ focusSoft(t); }
	}, isOpen);

	// 选中菜单项:收起;下一拍焦点若还在(已收起的)菜单里或丢了,交回按钮。处理函数当拍执行(复制 / 选文件之类要用户手势的不受影响)
	const afterPick = ()=>{
		const pop = popupEl();
		const t = triggerRef.current;
		setTimeout(()=>{
			if(typeof document === 'undefined' || !t || !t.isConnected || !hasLayoutBox(t)){ return; }
			const a = document.activeElement;
			if((pop && a && pop.contains(a)) || focusIsLost('.ant-dropdown-hidden')){ focusSoft(t); }
		}, 0);
	};
	const pick = (orig, closes)=>(info)=>{
		if(closes){ changeOpen(false); }
		if(typeof orig === 'function'){ orig(info); }
		afterPick();
	};
	let mergedMenu = menu;
	if(menu){
		const closes = !(menu.selectable && menu.multiple);
		mergedMenu = { ...menu, onClick: pick(menu.onClick, closes) };
	}
	// 老式 overlay:只认 antd 的 Menu(或返回 Menu 的函数)—— 别的内容(放输入框的面板)不挂「点了就收」,调用方自己管开合
	const wrapMenuEl = (el)=>{
		if(!React.isValidElement(el) || el.type !== Menu){ return el; }
		const p = el.props || {};
		return React.cloneElement(el, { onClick: pick(p.onClick, !(p.selectable && p.multiple)) });
	};
	let mergedOverlay = overlay;
	if(!menu && overlay){ mergedOverlay = typeof overlay === 'function' ? ()=>wrapMenuEl(overlay()) : wrapMenuEl(overlay); }

	const container = (node)=>{
		triggerRef.current = node || null;
		if(typeof getPopupContainer === 'function'){ return getPopupContainer(node); }
		return typeof document !== 'undefined' ? document.body : node;
	};

	return (
		<Dropdown
			{...rest}
			{...(mergedMenu ? { menu: mergedMenu } : {})}
			{...(mergedOverlay !== undefined && !mergedMenu ? { overlay: mergedOverlay } : {})}
			open={isOpen}
			onOpenChange={changeOpen}
			getPopupContainer={container}
			overlayClassName={`${cls}${overlayClassName ? ` ${overlayClassName}` : ''}`}
		>
			{children}
		</Dropdown>
	);
}

export default XQDropdown;
