// 系统提示条统一件(服务中断 / 多实例 / 本地存储等)。
// 整站只有一个宿主 SystemNoticeHost(layouts/app.js):几条提示在里面自上而下排成一列(有间距、绝不互叠),位置在页头下方;
// 宿主层级低于弹窗遮罩 —— 弹窗 / 抽屉打开时提示条让到遮罩下面,不压弹窗标题与关闭钮。
// 外观只吃主题变量(亮 / 暗 / 经典白自动跟);信息 / 警告两种语气只差左侧那根直的色条(信息 = 主题金,警告 = 警示色)。
import React from 'react';
import './SystemNotice.less';
import { nextFocusableAfter, focusIsLost, focusSoft } from '../../utils/focusReturn';
import { createDeferredResizeObserver } from '../../utils/deferredResizeObserver';

// 自上而下的次序:服务中断 → 本地存储异常 → 多实例(layer 名沿用旧接口)
const ORDER = { notice: 1, over: 2, under: 3 };
const HostContext = React.createContext(false);

// 宿主把自己当前的高度写进根上的 --horosa-notice-host-h(没有提示时 0):右上角通知卡据此排到提示条下面,不互相盖住。
// 量的是布局高度(offsetHeight),不是屏幕上的矩形(界面缩放下两者不等,版面尺寸只认布局空间)
export const NOTICE_HOST_HEIGHT_VAR = '--horosa-notice-host-h';
const NOTICE_HOST_GAP = 12;
export function SystemNoticeHost({ children }){
	const ref = React.useRef(null);
	React.useEffect(()=>{
		const el = ref.current;
		const root = typeof document !== 'undefined' ? document.documentElement : null;
		if(!el || !root){ return undefined; }
		const sync = ()=>{ const h = el.offsetHeight || 0; root.style.setProperty(NOTICE_HOST_HEIGHT_VAR, `${h ? h + NOTICE_HOST_GAP : 0}px`); };
		sync();
		const ro = createDeferredResizeObserver(sync);   // 统一入口:回调延到下一帧(改根变量不在本帧回环);没有 RO 的环境返回 null
		if(ro){ ro.observe(el); }
		return ()=>{ if(ro){ ro.disconnect(); } root.style.removeProperty(NOTICE_HOST_HEIGHT_VAR); };
	}, []);
	return (
		<div ref={ref} className="horosa-notice-host" role="region" aria-label="系统提示">
			<HostContext.Provider value>{children}</HostContext.Provider>
		</div>
	);
}

// layer:notice(服务中断)/ over(本地存储异常)/ under(多实例)—— 只决定在宿主里的上下次序;
// stack:多条消息竖排(每条一行 SystemNoticeRow)。不在宿主里(单独渲染,如测试)时自带一层固定定位的外壳。
// live={false}:条本身不带播报角色 —— 由调用方用常驻的状态区(SystemNoticeLive)播报:跟着条一起插进来的 role 读屏多半不念
export function SystemNotice({ tone = 'info', layer = 'notice', stack = false, live = true, children }){
	const inHost = React.useContext(HostContext);
	const bar = (
		<div
			className={`horosa-notice-bar is-${tone === 'warn' ? 'warn' : 'info'}${stack ? ' is-stack' : ''}`}
			style={{ order: ORDER[layer] || 1 }}
			role={live === false ? undefined : (tone === 'warn' ? 'alert' : 'status')}
		>
			<span className="horosa-notice-mark" aria-hidden="true" />
			<div className="horosa-notice-body">{stack ? children : <div className="horosa-notice-row">{children}</div>}</div>
		</div>
	);
	return inHost ? bar : <div className="horosa-notice-host is-standalone">{bar}</div>;
}

// 提示条里的一行:正文在前占满剩余宽,按钮成组靠右(换行时整组落到下一行右侧,不会单个掉到左端)
export function SystemNoticeRow({ children }){
	return <div className="horosa-notice-row">{children}</div>;
}

// 正文段(可选包一层:旧调用直接写 <span>,样式里两种都认)
export function SystemNoticeText({ children }){
	return <span className="horosa-notice-text">{children}</span>;
}

// 提示条按钮:按下后若这颗按钮随之消失(「知道了」/ 处理完就收起的那一条),焦点交给 Tab 次序里紧跟这条提示的下一个控件,
// 不落到 body(WCAG 2.2 SC 2.4.3)。只在按下那一刻焦点就在这颗按钮上(键盘操作)才交 —— 鼠标点的(WebKit 里点按钮不给焦点)
// 不挪焦点、不滚动;按钮还在(打开列表 / 重试)或处理函数自己把焦点交到了别处(打开了抽屉)也不动。全部提示条一处生效
export function SystemNoticeButton({ children, onClick, ...rest }){
	const handle = (e)=>{
		const btn = e && e.currentTarget;
		const keyboard = !!btn && typeof document !== 'undefined' && document.activeElement === btn;
		const bar = keyboard && btn.closest ? btn.closest('.horosa-notice-bar') : null;
		const next = bar ? nextFocusableAfter(bar) : null;
		if(typeof onClick === 'function'){ onClick(e); }
		if(next){ setTimeout(()=>{ if(!btn.isConnected && next.isConnected && focusIsLost()){ focusSoft(next); } }, 0); }
	};
	return <button type="button" className="horosa-notice-btn" {...rest} onClick={handle}>{children}</button>;
}

// 常驻的礼貌状态区(看不见、读屏念得到):一直挂着,有话说时才填字 —— 状态区先在、后加内容才念得出(WCAG 2.2 SC 4.1.3;ARIA22)
export function SystemNoticeLive({ text }){
	return <span className="horosa-sr-only" role="status" aria-live="polite">{text || ''}</span>;
}
