// 把一个元素滚进它最近的那个可滚容器的可见范围(只动那一个容器,到 stopAt 为止不再往外找)。
// 不用 el.scrollIntoView:它会把沿途所有可滚的祖先一起滚 —— 包括全站共用的工作区外层,
// 窄布局下整页被横向滚走、切到别的页也不复位。
function scrollableAxis(node){
	if(!node || node.nodeType !== 1 || typeof window === 'undefined' || !window.getComputedStyle){ return null; }
	let cs = null;
	try{ cs = window.getComputedStyle(node); }catch(e){ cs = null; }
	if(!cs){ return null; }
	const y = /(auto|scroll)/.test(cs.overflowY || '') && node.scrollHeight > node.clientHeight + 1;
	const x = /(auto|scroll)/.test(cs.overflowX || '') && node.scrollWidth > node.clientWidth + 1;
	return (x || y) ? { x, y } : null;
}

export function revealInScroller(el, stopAt){
	if(!el || typeof el.getBoundingClientRect !== 'function'){ return false; }
	for(let p = el.parentElement; p && p !== stopAt; p = p.parentElement){
		const axis = scrollableAxis(p);
		if(!axis){ continue; }
		const r = el.getBoundingClientRect();
		const c = p.getBoundingClientRect();
		if(axis.y){
			if(r.top < c.top){ p.scrollTop -= (c.top - r.top); }
			else if(r.bottom > c.bottom){ p.scrollTop += Math.min(r.bottom - c.bottom, r.top - c.top); }
		}
		if(axis.x){
			if(r.left < c.left){ p.scrollLeft -= (c.left - r.left); }
			else if(r.right > c.right){ p.scrollLeft += Math.min(r.right - c.right, r.left - c.left); }
		}
		return true;
	}
	return false;
}
