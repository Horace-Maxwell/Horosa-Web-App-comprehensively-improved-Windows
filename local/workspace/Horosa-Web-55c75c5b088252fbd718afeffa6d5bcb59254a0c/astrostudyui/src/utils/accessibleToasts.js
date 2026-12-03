// 全站提示(antd message)读屏念得到:antd 4 的提示容器不带播报区,「已保存 / 没存成 / 已撤销 / 已复制」只给看得见的人。
// 把提示挂进一个常驻的 role="status"(polite)容器 —— 全站所有提示一处生效,各处调用不用改(WCAG 2.2 SC 4.1.3 状态消息)。
// 容器常驻、只往里加提示(播报区先在、后加内容才念得出);提示本身的定位仍是 antd 自己的 fixed,版面不变。
import React from 'react';
import { message, notification } from 'antd';
import CloseOutlined from '@ant-design/icons/CloseOutlined';

// 通知卡(antd notification,如开机生日提醒)的关闭钮是 <a tabindex=0>(没有 href):Tab 停得上,回车 / 空格按了却没反应,
// 读屏名是英文「close」。全站一处补(各处调用不用改):关闭图标的读屏名改「关闭」;焦点在关闭钮上时回车 / 空格当作点一下
// (WCAG 2.2 SC 2.1.1 键盘;SC 4.1.2 名称)。键盘事件挂在 document 的捕获阶段,通知卡挂在 body 下也收得到
let notificationKeysInstalled = false;
// 进通知卡之前焦点在哪(Tab 进关闭钮那一刻记下):键盘关掉后交回去,不落到 body(WCAG 2.2 SC 2.4.3)。
// 每次从卡外进来都重记(从 body 进来的记成 null)—— 只在来处非空时才记,会留着上一回的旧值,关卡后焦点跳回很久以前那个控件
let focusBeforeNotification = null;
function onNotificationFocusIn(e){
	const t = e && e.target;
	if(!t || !t.closest || !t.closest('.ant-notification')){ return; }
	const from = e.relatedTarget;
	const fromInside = !!(from && from.closest && from.closest('.ant-notification'));
	if(!fromInside){ focusBeforeNotification = from || null; }
}
function onNotificationCloseKey(e){
	const t = e && e.target;
	if(!t || !t.classList || !t.classList.contains('ant-notification-notice-close')){ return; }
	if(e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar'){
		e.preventDefault();
		const back = focusBeforeNotification;
		t.click();
		if(back && back.isConnected && typeof back.focus === 'function'){ back.focus(); }
		focusBeforeNotification = null;
	}
}
// 关闭钮是 <a tabindex=0>(没有 href,读屏不当它是按钮):通知卡挂上来时补 role="button" 与读屏名。
// 只观察通知卡的容器(body 的直接子节点 + 容器内),不在整页上挂子树观察(盘面重绘的变动极多)
function markNotificationCloseButtons(root){
	if(!root || !root.querySelectorAll){ return; }
	root.querySelectorAll('.ant-notification-notice-close').forEach((a)=>{
		if(a.getAttribute('role') !== 'button'){ a.setAttribute('role', 'button'); }
		if(!a.getAttribute('aria-label')){ a.setAttribute('aria-label', '关闭'); }
	});
}
const watchedNotificationRoots = typeof WeakSet === 'function' ? new WeakSet() : null;
function watchNotificationRoot(el){
	if(!el || !el.querySelector || typeof MutationObserver !== 'function'){ return; }
	if(!(el.classList && el.classList.contains('ant-notification')) && !el.querySelector('.ant-notification')){ return; }
	if(watchedNotificationRoots){ if(watchedNotificationRoots.has(el)){ return; } watchedNotificationRoots.add(el); }
	markNotificationCloseButtons(el);
	new MutationObserver(()=>markNotificationCloseButtons(el)).observe(el, { childList: true, subtree: true });
}
export function installAccessibleNotifications(){
	if(typeof document === 'undefined'){ return; }
	notification.config({
		// 显式 createElement(工具层不写 JSX:零未用绑定守卫把 JSX 里隐式用到的 React 算作未用)
		closeIcon: React.createElement('span', { className: 'ant-notification-close-x' },
			React.createElement(CloseOutlined, { className: 'ant-notification-close-icon', 'aria-label': '关闭' })),
		top: 80,   // 页头 72px 之下:通知卡不压页头的 AI导出 / 设置 / 帮助 / 主题钮;有系统提示条时再往下让(样式 --horosa-notice-host-h)
	});
	if(!notificationKeysInstalled){
		notificationKeysInstalled = true;
		document.addEventListener('keydown', onNotificationCloseKey, true);
		document.addEventListener('focusin', onNotificationFocusIn, true);
		if(document.body && typeof MutationObserver === 'function'){
			Array.from(document.body.children).forEach(watchNotificationRoot);
			new MutationObserver((list)=>{ list.forEach((m)=>m.addedNodes.forEach(watchNotificationRoot)); }).observe(document.body, { childList: true });
		}
	}
}

let host = null;
export function installAccessibleToasts(){
	if(typeof document === 'undefined'){ return null; }
	if(host && host.isConnected){ return host; }
	const mount = ()=>{
		if(host && host.isConnected){ return host; }
		host = document.createElement('div');
		host.className = 'horosa-toast-live';
		host.setAttribute('role', 'status');
		host.setAttribute('aria-live', 'polite');
		host.setAttribute('aria-relevant', 'additions text');
		(document.body || document.documentElement).appendChild(host);
		message.config({ getContainer: ()=>(host && host.isConnected ? host : document.body) });
		installAccessibleNotifications();
		return host;
	};
	if(document.body){ return mount(); }
	document.addEventListener('DOMContentLoaded', mount, { once: true });
	return null;
}
export function __toastHostForTests(){ return host; }
