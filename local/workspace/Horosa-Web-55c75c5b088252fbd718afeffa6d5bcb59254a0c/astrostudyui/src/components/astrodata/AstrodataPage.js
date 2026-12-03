import React from 'react';
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { APPEARANCE_DARK, LIGHT_FLAVOR_APPLIED_EVENT } from '../../utils/appearance';
import { openExternalUrl } from '../../utils/aiAnalysisDesktop';
import { getDeclaredZoom } from '../../utils/zoomDomain';
import { findCelebrityChart, buildCelebrityChartValues, CELEBRITY_REFRESH_KEYS } from '../../utils/astrodata/celebrityDedupe';
import { attachScriptDocument, scriptQueryVariants } from '../../utils/scriptMode';

// 名人库同编号重复导入时只刷新这些出生数据键(与命盘列表导入名人库 JSON 同一份)
export { CELEBRITY_REFRESH_KEYS };

// 加入 / 刷新 effect 的回值 → 回报给名人库页的状态:已落盘 = ok 状态;只在本次运行有效 = 'session';没写进 = 'failed'
export function importStatusOf(ret, okStatus){
	if(ret === false){ return 'failed'; }
	if(ret === 'session'){ return 'session'; }
	return okStatus;
}

/**
 * Astrodata —— A/AA 名人星盘目录(内嵌「工具 · 数据库」页)。
 *
 * 页面本体(index.html + astrodata-aa.sqlite.gz + vendor/)在 public/astrodata/,本组件用 iframe 载入。
 * iframe 全程离线(sql.js + fflate 解压 gz,浏览器内查询),桌面/Web 同构;首次点开该 tab 才挂载
 * (antd Tabs 惰性挂载未访问面板)→ 38MB 数据不影响启动。
 *
 * 主题:内嵌页不做自带明暗按钮,直接跟随宿主 app 的明暗(resolvedAppearance)——
 *   初值走 iframe URL `?theme=`(防首帧闪对比色),后续变化走 postMessage(不改 src、不重载 38MB)。
 *
 * 「加入命盘」:详情抽屉按钮 → iframe postMessage({type:'astrodata:importChart', chart}) → 本组件
 * 校验消息来源后 dispatch(user/addLocalChartQuiet)。该 effect 字符串 birth 安全、静默入库并刷新
 * 「命盘列表」,不弹抽屉/不导航;之后任意技法页的「命盘列表」即含该名人,点选即按其出生数据排盘。
 *
 * 🔴 壳缩放(2026-09-17 用户在新机 Tahoe 的 APP 实报:缩小后右侧/底部空一截、放大后被裁):
 *   标准化 zoom 引擎(Tahoe WebKit)下,处在被 zoom 的宿主里的 iframe,其内页视口按 iframe 的**物理**
 *   尺寸(未除以 z)计 CSS px,再整体按 z 缩放 ⇒ 内页只画到 z 倍宽高(本机 WebKit 离屏实测:1400 宽、
 *   z=0.8 时内页布局视口 1400 而非 1750,渲染只占 1120)。修法两步、不认引擎:
 *   ① iframe 元素反缩放 zoom = 1/z ⇒ 它的有效缩放回到 1,内页视口 = iframe 视觉尺寸(逐位对齐);
 *   ② 把 z 交给内页(URL 初值 + postMessage 实时),内页自己 documentElement.style.zoom = z,
 *      于是内页与宿主同样放大,布局视口 = 视觉尺寸 / z(实测 1750 ✓)。z=1 时两步都不写 = 现状。
 *   宿主换档(⌘±)后壳会派发 resize,这里跟着重读声明缩放;documentElement 的 style 变更另挂
 *   MutationObserver 兜底。
 */

// 内嵌页配色跟宿主的主题变量走(亮 / 暗、宣纸 / 经典白都随):内页自己那套原是蓝紫底、紫色强调,与全站暖底金色两样。
// 宿主把这几项现值发过去,内页按白名单写进自己的同名变量(值只收十六进制 / rgb(a),见 index.html 的 astrodata:setTheme)。
export const FRAME_PALETTE_TOKENS = Object.freeze({
	bg: '--horosa-bg',
	bg2: '--horosa-surface-solid',
	panel: '--horosa-surface-raised',
	panel2: '--horosa-surface-solid',
	card: '--horosa-surface-raised',
	cardh: '--horosa-surface-solid',
	chip: '--horosa-surface-sunken',
	line: '--horosa-border',
	ink: '--horosa-text',
	mut: '--horosa-text-soft',
	mut2: '--horosa-muted',
	accent: '--horosa-accent',
	accentink: '--horosa-on-accent',
	accentsoft: '--horosa-accent-soft',
});
const SAFE_COLOR = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(,\s*[\d.]+\s*)?\))$/;
export function framePalette(readVar){
	const out = {};
	Object.keys(FRAME_PALETTE_TOKENS).forEach((k)=>{
		const v = `${readVar(FRAME_PALETTE_TOKENS[k]) || ''}`.trim();
		if(SAFE_COLOR.test(v)){ out[k] = v; }
	});
	return out;
}

// 宿主声明缩放:documentElement.style.zoom 优先(壳注入 / global.js 镜像),缺席回落 shellZoom 单源;近 1 视为 1。
export function readFrameHostZoom(){
	try{
		const z = Number(getDeclaredZoom());
		if(z && z > 0 && isFinite(z) && Math.abs(z - 1) >= 0.001){ return z; }
	}catch(e){ /* ignore */ }
	return 1;
}

// iframe 元素的反缩放值:宿主 z≠1 → '1/z'(六位小数,避免 0.8 → 1.25 之类累进误差);z=1 → ''(不写)。
export function frameCounterZoom(z){
	if(!z || !isFinite(z) || z <= 0 || Math.abs(z - 1) < 0.001){ return ''; }
	return String(Math.round((1 / z) * 1e6) / 1e6);
}

// iframe 的兜底最小高:只防容器高度链失效时塌成 150px 缺省,不参与正常铺满(高度由容器 100% 链给)。
// 🔴 勿写成「一屏减页头」之类的视口公式:①页头真实占位 75px≠56px,②写在被反缩放的 iframe 元素上时它的
//   1px = 宿主布局域的 1/z px —— 本机 WebKit 实测(1400×900,z=0.8)旧公式把 iframe 撑到 1069/855 自身 px,
//   比容器(840 视觉 px)高一截,正好又制造底部溢出。
export function frameMinHeight(){
	return '300px';
}

class AstrodataPage extends React.Component {
	// 渲染守卫:宿主无关 dispatch 不再全树重渲(nextState 引用变照常放行;
	// 开关 horosa.perf.chartSCU,语义详 chartUpdateGuard.wrapperPropsEqual)。
	shouldComponentUpdate(nextProps, nextState){
		if(nextState !== this.state){
			return true;
		}
		return !wrapperPropsEqual(this.props, nextProps);
	}

	constructor(props){
		super(props);
		this.iframeRef = React.createRef();
		this.hostZoom = readFrameHostZoom();
		this.counterApplied = false;
		// 稳定 src:主题初值只进 URL 一次(改 src 会重载 iframe → 白拉 38MB),之后靠 postMessage 更新。
		// 缩放不进 URL:是否需要反缩放要等 iframe 加载后实测才知道(见 needsCounterZoom),届时经 postMessage 下发。
		this.initialSrc = 'astrodata/index.html?theme=' + this.themeName();
	}

	themeName(){
		return this.props.resolvedAppearance === APPEARANCE_DARK ? 'dark' : 'light';
	}

	componentDidMount(){
		window.addEventListener('message', this.onMsg);
		window.addEventListener('resize', this.onResize);
		// 换明暗 / 换亮色配色档(宣纸 ↔ 经典白)后全站广播一次(utils/appearance):内嵌页配色跟着重发
		window.addEventListener('horosa:appearance-applied', this.postTheme);
		// 换亮色配色档只广播 light-flavor-applied(不广播 appearance-applied):也要重发,否则内页还是上一档的底色
		window.addEventListener(LIGHT_FLAVOR_APPLIED_EVENT, this.postTheme);
		try{
			if(typeof MutationObserver === 'function'){
				this.zoomObserver = new MutationObserver(() => { this.syncZoom(false); });
				this.zoomObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
			}
		}catch(e){ this.zoomObserver = null; }
		this.syncZoom(true);
	}

	componentDidUpdate(prevProps){
		if(prevProps.resolvedAppearance !== this.props.resolvedAppearance){
			this.postTheme();
		}
	}

	componentWillUnmount(){
		if(this._detachScriptDoc){ this._detachScriptDoc(); this._detachScriptDoc = null; }
		window.removeEventListener('message', this.onMsg);
		window.removeEventListener('resize', this.onResize);
		window.removeEventListener('horosa:appearance-applied', this.postTheme);
		window.removeEventListener(LIGHT_FLAVOR_APPLIED_EVENT, this.postTheme);
		if(this.zoomObserver){
			try{ this.zoomObserver.disconnect(); }catch(e){ /* ignore */ }
			this.zoomObserver = null;
		}
	}

	onResize = () => { this.syncZoom(false); };

	// 🔴 不认引擎、只认实测:先把 iframe 放回「无反缩放」态,量内页视口宽(documentElement.clientWidth,同源可读)
	// 与 iframe 自身布局宽(clientWidth,宿主布局域)是否一致。
	//   一致(旧语义引擎:内页视口本就 = 布局尺寸,内容随宿主一起缩放)→ 什么都不做,与修前逐字节相同;
	//   不一致(标准化 zoom 引擎:内页视口按物理尺寸计,内容被缩 z 倍)→ iframe zoom=1/z + 内页自己 zoom=z。
	// 量不到(未加载 / 跨源)→ 不动。这样旧 macOS、新 Tahoe 以及未来任何 zoom 语义都各自成立,不需要版本分支。
	needsCounterZoom(frame, z){
		if(!frame || !z || Math.abs(z - 1) < 0.001){ return false; }
		try{
			const doc = frame.contentDocument;
			const innerW = doc && doc.documentElement ? doc.documentElement.clientWidth : 0;
			const frameW = frame.clientWidth;
			if(!(innerW > 0) || !(frameW > 0)){ return false; }
			// 标准化引擎:innerW ≈ frameW × z(物理);旧引擎:innerW ≈ frameW。取二者中更接近者。
			const dStd = Math.abs(innerW - frameW * z);
			const dOld = Math.abs(innerW - frameW);
			return dStd < dOld;
		}catch(e){ return false; }
	}

	// 反缩放 iframe(按实测决定)+ 把 z 发给内页。force=true 无条件重判(首挂 / iframe onLoad);否则只在 z 变了才写。
	syncZoom(force){
		const z = readFrameHostZoom();
		const changed = z !== this.hostZoom;
		if(!force && !changed){ return; }
		this.hostZoom = z;
		const frame = this.iframeRef.current;
		if(!frame){ return; }
		let counter = false;
		try{
			frame.style.zoom = '';   // 先回到无反缩放态再量,避免上一档的反缩放污染读数
			counter = this.needsCounterZoom(frame, z);
			frame.style.zoom = counter ? frameCounterZoom(z) : '';
		}catch(e){ /* ignore */ }
		this.counterApplied = counter;
		this.postZoom();
	}

	// 内页 zoom:只有做了反缩放才让内页自己放大到 z;否则内页维持 1(宿主缩放已由引擎带进去)。
	postZoom = () => {
		const frame = this.iframeRef.current;
		if(frame && frame.contentWindow){
			try{ frame.contentWindow.postMessage({ type: 'astrodata:setZoom', zoom: this.counterApplied ? this.hostZoom : 1 }, '*'); }catch(e){ /* ignore */ }
		}
	};

	postTheme = () => {
		const frame = this.iframeRef.current;
		if(frame && frame.contentWindow){
			let palette = {};
			try{
				const cs = getComputedStyle(document.documentElement);
				palette = framePalette((name)=>cs.getPropertyValue(name));
			}catch(e){ palette = {}; }
			frame.contentWindow.postMessage({ type: 'astrodata:setTheme', theme: this.themeName(), palette }, '*');
		}
	};

	onFrameLoad = () => {
		this.postTheme();
		this.syncZoom(true);
		// 界面简繁:名人库页是同源 iframe,把它的文档挂进显示层(换页重挂;跨源 / 拿不到文档的跳过)
		if(this._detachScriptDoc){ this._detachScriptDoc(); this._detachScriptDoc = null; }
		try{
			const frame = this.iframeRef.current;
			const doc = frame && frame.contentDocument;
			if(doc){ this._detachScriptDoc = attachScriptDocument(doc); }
			// 页内检索(sql.js LIKE)同口径:界面繁体时查询词连同简体归一 / 繁体显示写法一起查,任一写法命中即算
			if(frame && frame.contentWindow){ frame.contentWindow.__horosaScriptQueryVariants = scriptQueryVariants; }
		}catch(e){ /* 跨源:不转换 */ }
	};

	onMsg = (e) => {
		const d = e && e.data;
		if(!d || !d.type){ return; }
		// 同源健壮性:仅接受本页 iframe 发来的消息,忽略其它窗口伪造的同类型消息。
		const frame = this.iframeRef.current;
		if(frame && e.source && e.source !== frame.contentWindow){ return; }
		if(d.type === 'astrodata:importChart' && d.chart){
			// 去重键与 AI 建档同源(名人库编号 / 同名同生辰):AI 已按同名同生辰建过 → 不再建第二条;
			// 同编号已存在 → 原地刷新出生数据,但名字与分组保持你改过的;在归档里的不动。
			// 结果回报给名人库页,由它如实提示(此前一律提示「已加入」,其实可能什么都没做)。
			const reply = (status, name) => {
				const target = (e && e.source) || (frame && frame.contentWindow);
				try{ if(target && target.postMessage){ target.postMessage({ type: 'astrodata:importResult', status, name: name || '' }, '*'); } }catch(err){ /* ignore */ }
			};
			const existing = findCelebrityChart({ id: d.chart.cid, name: d.chart.name, birth: d.chart.birth });
			if(existing && existing.archived === true){ reply('archived', existing.name); return; }
			if(existing && existing.cid !== d.chart.cid){ reply('exists', existing.name); return; }
			if(existing){
				// 同编号刷新:只刷新出生数据(时刻 / 时区 / 经纬度 / 地名)与名人库编号;名字、分组、性别、备注、
				// 随盘设置等一律保持现档(不经「新建」路径,也不给旧档补代次标记)。
				const patch = { cid: existing.cid, celebrityId: d.chart.celebrityId || d.chart.cid };
				CELEBRITY_REFRESH_KEYS.forEach((k)=>{ if(d.chart[k] !== undefined){ patch[k] = d.chart[k]; } });
				const ret = this.props.dispatch({ type: 'user/refreshLocalChartQuiet', payload: patch });
				Promise.resolve(ret).then((st)=>reply(importStatusOf(st, 'refreshed'), existing.name), ()=>reply('failed', existing.name));
				return;
			}
			// 评级 / 回源链接 / 有无出生时间随消息的 meta 来;旧页面没带 meta 时评级取分组里的那一项
			const meta = d.meta && typeof d.meta === 'object' ? d.meta : { rodden: Array.isArray(d.chart.group) ? d.chart.group[1] : '' };
			const ret = this.props.dispatch({ type: 'user/addLocalChartQuiet', payload: buildCelebrityChartValues(d.chart, meta) });
			Promise.resolve(ret).then((st)=>reply(importStatusOf(st, 'imported'), d.chart.name), ()=>reply('failed', d.chart.name));
			return;
		}
		// 外链(来源 Astro-Databank / Wikipedia / CC 等):桌面 webview 里 target=_blank 无反应 → 交宿主在系统浏览器打开。
		if(d.type === 'astrodata:openExternal' && d.url){
			openExternalUrl(d.url);
		}
	};

	render(){
		// 相对根路径:桌面(file/hash 路由)与 dev(`/`)皆解析为 <root>/astrodata/index.html。
		// 高度沿容器 100% 链传导;min-height 用布局视口变量(勿用 vh:缩放≠1 时与容器域劈叉)。
		// 首帧不写反缩放(要等加载后实测才知道该不该写,见 syncZoom);onLoad / 换档时由 syncZoom 直接改 DOM。
		const style = { width: '100%', height: '100%', minHeight: frameMinHeight(this.hostZoom), border: 'none', display: 'block' };
		return (
			<iframe
				ref={this.iframeRef}
				title="Astrodata"
				src={this.initialSrc}
				onLoad={this.onFrameLoad}
				style={style}
			/>
		);
	}
}

export default AstrodataPage;
