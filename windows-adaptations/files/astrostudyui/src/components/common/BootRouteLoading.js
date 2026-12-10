// [Windows 侧修,建议上游化] horosa_boot_route_loading_v1 —— 页面代码块载入期间的占位画面。
//
// 启动时窗口里先后出现三样东西:HTML 模板里的启动骨架(浑天仪)→ React 挂载 → 页面代码块载入 → 启动等待层(同一架浑天仪)。
// 中间「页面代码块载入」那一小段(实测约 80 ms,五六帧),框架缺省画的是一行裸字「loading...」,底色还是亮色纸色 ——
// 夹在前后两屏黑金之间就是一下白闪。这里把占位换成启动骨架本身:骨架怎么画的、仪器多大、亮暗哪一套,全部照搬,
// 于是三段首尾相接、中间不换画面。
//
// 做法:本模块随入口包求值,早于 React 挂载(挂载会把 #root 里的启动骨架整体换掉);此刻骨架还在、内联脚本已经把仪器画好、
// 尺寸也按窗口量过,原样记下它的 HTML(去掉脚本),占位时照原样画回去。没有骨架的宿主(模板里没有这一段)什么都不画。
// 本模块不引入启动等待层(那会把它依赖的一串工具模块一起拖进入口包)。
import React from 'react';

export function captureBootSplashHtml(doc){
	const d = doc || (typeof document !== 'undefined' ? document : null);
	if(!d){ return ''; }
	const root = d.getElementById('root');
	if(!root || !root.querySelector('#horosa-boot-splash')){ return ''; }
	const box = root.cloneNode(true);
	Array.prototype.forEach.call(box.querySelectorAll('script'), (node)=>{ node.parentNode.removeChild(node); });
	return box.innerHTML;
}

const BOOT_SPLASH_HTML = captureBootSplashHtml();

// 外圈那段金光的转动是 SVG 自带动画(begin="indefinite"):照原样画回来的那一份要重新起一次;系统设了「减少动态效果」就不转
function startOrbit(host){
	if(!host){ return; }
	try{
		const anim = host.querySelector('.lx-orbit');
		const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
		if(anim && anim.beginElement && !reduce){ anim.beginElement(); }
	}catch(e){ /* 动画起不来不影响画面 */ }
}

export function BootRouteLoadingView({ html }){
	if(!html){ return null; }
	return <div data-horosa-boot-route-loading="" ref={startOrbit} dangerouslySetInnerHTML={{ __html: html }} />;
}

export default function BootRouteLoading(){
	return <BootRouteLoadingView html={BOOT_SPLASH_HTML} />;
}
