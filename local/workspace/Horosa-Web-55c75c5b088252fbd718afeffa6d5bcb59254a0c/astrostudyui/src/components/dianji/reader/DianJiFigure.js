import React from 'react';
import { fetchDianjiFigure, fetchDianjiFigureStatus, DIANJI_FIGURES_CHANGED_EVENT } from '../../../services/dianji';
import { useFigurePackJob, pickFigurePack, cancelFigurePackInstall } from '../figurePackJob';
import { openExternalUrl } from '../../../utils/aiAnalysisDesktop';
import { HOROSA_RELEASES_URL, DIANJI_FIGURE_PACK_ASSET } from '../../../utils/horosaLinks';

// 原书图(可选的图版包):块上有 img、本机装了图版 → 画图(滚到附近才取,取成 blob 地址);没装 / 这一幅没装上 → 照旧写图名并说明。
// 图版状态整页一份(装 / 卸后广播 DIANJI_FIGURES_CHANGED_EVENT 重取),每幅图不各自去问。

// 问不到(计算服务还没起 / 正在重启)不进缓存:下一次有图要画时再问,不让一次失败把整个会话都当成「没装」
let statusCache = null;          // { installed, total, complete } | null(还没问到)
let statusPromise = null;
const listeners = new Set();
function loadStatus(force){
	if(!force && statusCache){ return Promise.resolve(statusCache); }
	if(!force && statusPromise){ return statusPromise; }
	statusPromise = Promise.resolve().then(()=>fetchDianjiFigureStatus()).then((s)=>{ statusCache = s || { installed: 0, total: 0 }; return statusCache; })
		.catch(()=>({ installed: 0, total: 0, offline: true }))
		.then((s)=>{ statusPromise = null; listeners.forEach((fn)=>{ try{ fn(s); }catch(e){ /* 单个订阅者出错不连坐 */ } }); return s; });
	return statusPromise;
}
if(typeof window !== 'undefined'){
	window.addEventListener(DIANJI_FIGURES_CHANGED_EVENT, ()=>{ loadStatus(true); });
}
export function __resetDianjiFigureStatusForTests(){ statusCache = null; statusPromise = null; listeners.clear(); }

export function useDianjiFigureStatus(){
	const [s, setS] = React.useState(statusCache);
	React.useEffect(()=>{
		const fn = (v)=>setS(v);
		listeners.add(fn);
		if(!statusCache){ loadStatus(false); }else{ setS(statusCache); }
		return ()=>{ listeners.delete(fn); };
	}, []);
	// 这一份是「没问到」:过一会儿再问一次(计算服务常在开页时还在起)
	React.useEffect(()=>{
		if(!s || !s.offline){ return undefined; }
		const id = setTimeout(()=>{ loadStatus(false); }, 15000);
		return ()=>clearTimeout(id);
	}, [s]);
	return s;
}
export function refreshDianjiFigureStatus(){ return loadStatus(true); }

function Placeholder({ block, why, children }){
	return <div className="dianji-figure" role="note">原书此处有图:{block.t}<span>{why}</span>{children}</div>;
}
// 没装图版:就地说明去哪拿、给两个按钮(打开发布页 / 选已下载的包),不必退回书目详情去找;正在装时写进度、可取消。
// 进度不做成播报区:一卷里几处图同时念会刷屏;装完由全局提示报一次
function InstallHere(){
	const prog = useFigurePackJob();
	const [open, setOpen] = React.useState(false);
	if(prog){
		return (
			<span className="dianji-figure-acts" data-skip="1">
				<span className="dianji-figure-prog">{prog.total ? `正在装图版 ${prog.done} / ${prog.total} 幅…` : '正在读图版包…'}</span>
				<button type="button" className="dianji-figure-act" onClick={(e)=>{ e.stopPropagation(); cancelFigurePackInstall(); }}>取消</button>
			</span>
		);
	}
	if(!open){ return <button type="button" className="dianji-figure-act" data-skip="1" aria-expanded={false} onClick={(e)=>{ e.stopPropagation(); setOpen(true); }}>装原书图…</button>; }
	return (
		<span className="dianji-figure-how" data-skip="1">
			原书图在可选的「典籍图版包」里(约 139 MB,不随安装包):先在星阙发布页下载 {DIANJI_FIGURE_PACK_ASSET},再选它安装。
			<button type="button" className="dianji-figure-act" onClick={(e)=>{ e.stopPropagation(); openExternalUrl(HOROSA_RELEASES_URL); }}>打开发布页 ↗</button>
			<button type="button" className="dianji-figure-act" onClick={(e)=>{ e.stopPropagation(); pickFigurePack(); }}>选已下载的包…</button>
		</span>
	);
}

export default function DianJiFigure({ book, block }){
	const b = block || {};
	const status = useDianjiFigureStatus();
	const ref = React.useRef(null);
	const [near, setNear] = React.useState(false);
	const [url, setUrl] = React.useState('');
	const [failed, setFailed] = React.useState(false);
	const installed = !!(status && status.installed > 0);
	// 换了一幅(换卷时同一位置的组件会被复用):先清掉上一幅,不让旧图挂在新图名底下
	React.useEffect(()=>{ setUrl(''); setFailed(false); setNear(false); }, [book, b.img]);
	// 滚到附近(沿阅读方向前后各一屏)才取图:观察范围是正文的滚动盒(它自己会裁掉盒外的,按视口看就成了「露出来才取」);
	// 竖排时阅读方向是横的,外扩也放在左右。没有 IntersectionObserver 的环境直接取
	React.useEffect(()=>{
		if(!installed || !b.img || near){ return undefined; }
		const el = ref.current;
		if(!el || typeof IntersectionObserver !== 'function'){ setNear(true); return undefined; }
		const root = el.closest ? el.closest('.dianji-reader-text') : null;
		const vertical = !!(root && root.classList.contains('is-vertical'));
		const io = new IntersectionObserver((ents)=>{ if(ents.some((e)=>e.isIntersecting)){ setNear(true); io.disconnect(); } }, { root, rootMargin: vertical ? '0px 100%' : '100% 0px' });
		io.observe(el);
		return ()=>io.disconnect();
	}, [installed, b.img, near]);
	React.useEffect(()=>{
		if(!near || !installed || !b.img || !book){ return undefined; }
		let superseded = false;   // 换了书 / 卸载:这一次取回来的不写
		setFailed(false);
		// 取不到分两种:这一幅确实没装(登记里没有 / 内容不符)与计算服务连不上(过一会儿重取,不说成「没装上」)
		fetchDianjiFigure(book, b.img).then((u)=>{ if(!superseded){ setUrl(u); } }).catch((e)=>{ if(superseded){ return; } const m = `${(e && e.message) || ''}`; setFailed(/^dianji\.figure\./.test(m) ? 'missing' : 'offline'); });
		return ()=>{ superseded = true; };
	}, [near, installed, book, b.img]);
	if(!b.img){ return <Placeholder block={b} why="(本库不带这一幅的图版)" />; }
	if(status && status.offline){ return <div ref={ref}><Placeholder block={b} why="(本机计算服务暂时连不上,取不到图)" /></div>; }
	if(!installed){ return <div ref={ref}><Placeholder block={b} why={status ? '(图版未安装)' : ''}>{status ? <InstallHere /> : null}</Placeholder></div>; }
	if(failed === 'offline'){ return <Placeholder block={b} why="(本机计算服务暂时连不上,取不到这一幅;服务恢复后重开这一卷即可)" />; }
	if(failed){ return <Placeholder block={b} why="(这一幅图版没装上:再选图版包补装即可)" />; }
	return (
		<figure ref={ref} className="dianji-figure-img">
			{url ? <img src={url} alt={`原书图:${b.t}`} /> : <div className="dianji-figure-wait" aria-hidden="true" />}
			<figcaption className="horosa-script-keep">{b.t}</figcaption>
		</figure>
	);
}
