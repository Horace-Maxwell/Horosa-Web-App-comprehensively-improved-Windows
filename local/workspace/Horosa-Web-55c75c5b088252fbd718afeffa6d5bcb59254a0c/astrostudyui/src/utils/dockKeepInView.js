// 本盘动作栏(底栏)钉在工作区可见范围内 —— 效果同 CSS `position: sticky`(下沿 + 左右两边)。
//
// 为什么要它:工作区按布局下限(960 × 488)和盘面最小字下限加高加宽排版,窗口矮 / 窄或放大档时外层出滚动条,
// 底栏作为页面的最后一行被推到视口下沿以外(1.5 档七政页差 59 px、命·其他页差 26 px;1.8 档小窗几乎所有页),
// 要先把整页滚到底才看得到;窄窗时右端的「AI助手」也落在右边界外。
// 依据:桌面应用工具栏的通行规范—— 工具栏随窗口常在、内容在它下面滚动(移动端底部操作栏同义);
// WCAG 2.2 SC 2.4.11 Focus Not Obscured(Minimum)—— 底栏盖住内容时给外层留出同高的滚动内边距,键盘聚焦的控件不会被它挡住。
//
// 为什么不用 `position: sticky`:底栏到工作区外层之间隔着多层 `overflow: hidden` 的容器(页面栅格、页签内容区、工作区内层),
// sticky 只认最近的滚动祖先,钉不住;把这些容器改成 `overflow: visible / clip` 会放出各页本来被裁掉的溢出,牵连太大。
//
// 全程布局域:offsetTop / offsetLeft / scrollTop / clientHeight 都是布局 px(与根上 CSS zoom 同一坐标系),
// 不读矩形、不做缩放换算(矩形读数在部分内核上不跟随缩放,版面尺寸只认布局域)。

// 纯函数:底栏的自然几何(相对外层内容原点)与外层可见窗 → 要加的位移与收窄后的宽。
// natural = { left, top, width, height };view = { left, top, width, height }(外层 scrollLeft / scrollTop / clientWidth / clientHeight)
// 返回 { dx, dy, width }:dx ≥ 0 右移量;dy ≥ 0 上提量(transform 写成 translate(dx, -dy));width = 收窄后的宽,不用收窄时为 null。
export function dockPinOffsets(natural, view){
	const n = natural || {};
	const v = view || {};
	const num = (x)=>(Number.isFinite(Number(x)) ? Number(x) : 0);
	const nl = num(n.left);
	const nt = num(n.top);
	const nw = Math.max(0, num(n.width));
	const nh = Math.max(0, num(n.height));
	const vl = num(v.left);
	const vt = num(v.top);
	const vw = Math.max(0, num(v.width));
	const vh = Math.max(0, num(v.height));
	if(!(nw > 0) || !(nh > 0) || !(vw > 0) || !(vh > 0)){ return { dx: 0, dy: 0, width: null }; }
	// 竖向:下沿超出可见下沿就上提,但不提到可见上沿以上(窗口比底栏还矮时宁可露出上半截)
	const overBottom = (nt + nh) - (vt + vh);
	const dy = overBottom > 0.5 ? Math.max(0, Math.min(overBottom, nt - vt)) : 0;
	// 横向:左端在可见左边界以左就右移到边界;右端超出可见右边界就收窄(按钮照 dockFitLevel 收进「常用 ▾」)
	const left = Math.max(nl, vl);
	const right = Math.min(nl + nw, vl + vw);
	const dx = left - nl > 0.5 ? left - nl : 0;
	const shown = right - left;
	const width = (shown > 0 && nw - shown > 0.5) ? Math.floor(shown) : null;
	return { dx: Math.round(dx), dy: Math.round(dy), width };
}

// 底栏相对外层内容原点的自然位置(布局 px):沿 offsetParent 链累加,扣掉途中各祖先自己的滚动量(外层自身的滚动不扣,比较在外层内容坐标里做)。
// 链上到不了外层(底栏不在这个外层里、或处于 display:none)→ null。
export function offsetWithin(el, outer){
	if(!el || !outer){ return null; }
	let top = 0;
	let left = 0;
	let n = el;
	let guard = 0;
	while(n && n !== outer && guard < 64){
		guard += 1;
		const p = n.offsetParent;
		if(!p){ return null; }
		top += n.offsetTop;
		left += n.offsetLeft;
		for(let a = n.parentElement; a && a !== outer; a = a.parentElement){
			top -= a.scrollTop || 0;
			left -= a.scrollLeft || 0;
			if(a === p){ break; }
		}
		if(p === outer){ return { top, left }; }
		if(!outer.contains(p)){ return null; }
		n = p;
	}
	return n === outer ? { top, left } : null;
}

const raf = (fn)=>(typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16));
const caf = (h)=>(typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(h) : clearTimeout(h));

// 挂上钉住逻辑,返回卸载函数。createObserver = utils/deferredResizeObserver 的 createDeferredResizeObserver(全站 RO 统一入口)。
// 只在底栏可见时写;页面切走(display:none / 冻结页)时不碰外层的滚动内边距,免得几个页面的底栏抢同一个外层。
let dockSeq = 0;
export function attachDockKeepInView(el, createObserver){
	if(!el || typeof el.closest !== 'function'){ return ()=>{}; }
	const outer = el.closest('[data-horosa-workspace-outer]');
	if(!outer){ return ()=>{}; }
	let handle = 0;
	let applied = { dx: 0, dy: 0, width: null };
	let ownsPadding = false;
	// 外层的滚动内边距是几个页面的底栏共用的一格:记下这一格眼下归谁(外层上的 owner 记号),只撤自己设的那份。
	// 此前各底栏只记「我设过」:切页后,先开的页(已隐藏)的底栏会把后开的、正可见的底栏设的内边距撤掉,Tab 到底部的控件被底栏挡住
	const myId = `d${++dockSeq}`;
	const releasePadding = ()=>{
		if(ownsPadding){
			if(!outer.dataset || outer.dataset.dockPaddingOwner === myId){
				outer.style.scrollPaddingBottom = '';
				if(outer.dataset){ delete outer.dataset.dockPaddingOwner; }
			}
			ownsPadding = false;
		}
	};
	const apply = (next)=>{
		const same = next.dx === applied.dx && next.dy === applied.dy && next.width === applied.width;
		if(!same){
			el.style.transform = (next.dx || next.dy) ? `translate(${next.dx}px, ${-next.dy}px)` : '';
			el.style.width = next.width !== null ? `${next.width}px` : '';
			// 钉住时挂 is-pinned(与页签条钉边 xq-ui useRailPin 同一记号:有意压在内容上、实底 + 边影、滚到尽头回位)+ 上提量(探针核「滚得到它下面的内容」)
			const pinned = !!(next.dx || next.dy || next.width !== null);
			el.classList.toggle('is-pinned', pinned);
			if(pinned){ el.setAttribute('data-quickdock-pinned', String(next.dy)); } else { el.removeAttribute('data-quickdock-pinned'); }
			applied = next;
		}
		if(next.dy > 0){
			outer.style.scrollPaddingBottom = `${el.offsetHeight}px`;
			if(outer.dataset){ outer.dataset.dockPaddingOwner = myId; }
			ownsPadding = true;
		}else{
			releasePadding();
		}
	};
	const measure = ()=>{
		handle = 0;
		if(!el.isConnected){ return; }
		if(el.getClientRects().length === 0){ releasePadding(); return; }   // 页面切走:不动外层
		// 先撤掉自己加的宽,量自然宽(transform 不影响 offset* 读数)
		const ownWidth = el.style.width;
		if(ownWidth){ el.style.width = ''; }
		const pos = offsetWithin(el, outer);
		const natural = pos ? { left: pos.left, top: pos.top, width: el.offsetWidth, height: el.offsetHeight } : null;
		if(ownWidth){ el.style.width = ownWidth; }
		if(!natural){ apply({ dx: 0, dy: 0, width: null }); return; }
		apply(dockPinOffsets(natural, { left: outer.scrollLeft, top: outer.scrollTop, width: outer.clientWidth, height: outer.clientHeight }));
	};
	const schedule = ()=>{ if(!handle){ handle = raf(measure); } };
	outer.addEventListener('scroll', schedule, { passive: true });
	if(typeof window !== 'undefined'){ window.addEventListener('resize', schedule); }
	const ro = typeof createObserver === 'function' ? createObserver(schedule) : null;
	if(ro){
		ro.observe(outer);
		const inner = outer.querySelector('[data-horosa-workspace-inner]');
		if(inner){ ro.observe(inner); }
		if(el.parentElement){ ro.observe(el.parentElement); }
	}
	schedule();
	return ()=>{
		if(handle){ caf(handle); handle = 0; }
		outer.removeEventListener('scroll', schedule);
		if(typeof window !== 'undefined'){ window.removeEventListener('resize', schedule); }
		if(ro){ ro.disconnect(); }
		el.style.transform = '';
		el.style.width = '';
		el.removeAttribute('data-quickdock-pinned');
		el.classList.remove('is-pinned');
		releasePadding();
	};
}
