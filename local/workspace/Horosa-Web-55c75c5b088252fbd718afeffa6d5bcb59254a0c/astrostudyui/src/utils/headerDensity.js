// 页头随可用宽逐级收紧(放大档 / 窄窗):放不下时先把「AI导出 / 设置 / 帮助」收成图标,再收品牌字与「新命盘」字,最后收紧间距;
// 放得下就退回一档。依据:桌面应用工具栏的通行规范—— 窗口变窄时工具栏项先去掉文字标签、再进溢出,各项始终可达;
// WCAG 1.4.10 Reflow / 1.4.4 Resize Text —— 放大后不丢功能、不被裁。
// 按页头自己的布局宽量(clientWidth / scrollWidth,布局 px),不按视口读数、不认缩放档(媒体查询在根上 CSS zoom 下按物理视口算,不能用)。

export const HEADER_DENSITY_MAX = 3;

// 纯函数:当前档 level、页头可用宽 clientWidth、内容要的宽 scrollWidth(overflow:hidden 时 = max(可用宽, 内容宽))、
// 各档「放不下而升档」时记下的内容宽 needAt(needAt[i] = 第 i 档要的宽)→ 下一档。
// 升档:内容比可用宽宽(容差 1px)且没到最紧一档;退档:可用宽已够上一档要的宽(上一档升档时记下的内容宽)。
// 退档的判据用上一档实测要的宽,不用「比升档时宽 N px」这种猜的余量 —— 否则余量比溢出量小时会在两档之间来回跳。
export function nextHeaderDensity(level, clientWidth, scrollWidth, needAt){
	const L = Math.max(0, Math.min(HEADER_DENSITY_MAX, Number(level) || 0));
	const cw = Number(clientWidth) || 0;
	const sw = Number(scrollWidth) || 0;
	const need = Array.isArray(needAt) ? needAt : [];
	if(!(cw > 0)){ return { level: L, needAt: need }; }
	if(sw > cw + 1){
		// 放不下:能升就升一档;已是最紧一档就留在这里(不会因为退档条件碰巧成立而放宽)
		if(L >= HEADER_DENSITY_MAX){ return { level: L, needAt: need }; }
		const next = need.slice();
		next[L] = sw;
		return { level: L + 1, needAt: next };
	}
	if(L > 0 && Number(need[L - 1]) > 0 && cw >= Number(need[L - 1])){
		return { level: L - 1, needAt: need };
	}
	return { level: L, needAt: need };
}

// 挂到页头元素上:尺寸变了就重判一次;升 / 退档后的下一帧再判一次(档位改了版面,内容宽随之变)。返回卸载函数。
// onLevel(level) 由调用方落到状态上;createObserver = utils/deferredResizeObserver 的 createDeferredResizeObserver。
export function attachHeaderDensity(el, onLevel, createObserver){
	if(!el){ return ()=>{}; }
	let level = 0;
	let needAt = [];
	let handle = 0;
	const raf = (fn)=>(typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 16));
	const caf = (h)=>(typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame(h) : clearTimeout(h));
	const check = ()=>{
		handle = 0;
		if(!el.isConnected){ return; }
		const r = nextHeaderDensity(level, el.clientWidth, el.scrollWidth, needAt);
		needAt = r.needAt;
		if(r.level !== level){
			level = r.level;
			onLevel(level);
			handle = raf(check);   // 档位落到版面后再看一次:还放不下就再升一档、够了就停
		}
	};
	const schedule = ()=>{ if(!handle){ handle = raf(check); } };
	const ro = typeof createObserver === 'function' ? createObserver(schedule) : null;
	if(ro){ ro.observe(el); }
	// 页头盒自己的尺寸不变、里面的内容变宽也要重判(换亮暗时多出「切换配色」钮、账户名变长 …):
	// 盒宽固定,只看盒的尺寸就等不到这一下,账户钮被挤出窗口,要等窗口尺寸变一次才升档
	let mo = null;
	if(typeof MutationObserver === 'function'){
		try{ mo = new MutationObserver(schedule); mo.observe(el, { childList: true, subtree: true, characterData: true }); }catch(e){ mo = null; }
	}
	check();
	return ()=>{ if(handle){ caf(handle); } if(ro){ ro.disconnect(); } if(mo){ mo.disconnect(); } };
}
