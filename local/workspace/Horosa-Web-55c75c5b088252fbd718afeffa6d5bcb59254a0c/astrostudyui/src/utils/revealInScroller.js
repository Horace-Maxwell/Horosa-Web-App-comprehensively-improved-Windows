// 把一个元素滚进它最近的那个可滚容器的可见范围(只动那一个容器,到 stopAt 为止不再往外找)。
// 不用 el.scrollIntoView:它会把沿途所有可滚的祖先一起滚 —— 包括全站共用的工作区外层,
// 窄布局下整页被横向滚走、切到别的页也不复位。
// 矩形差是缩放后的视觉 px,scrollTop / scrollLeft 是缩放前的布局 px:差值先经 pointerLocalRatio 折回布局 px 再加减。
import { pointerLocalRatio } from './zoomDomain';

function scrollableAxis(node){
	if(!node || node.nodeType !== 1 || typeof window === 'undefined' || !window.getComputedStyle){ return null; }
	let cs = null;
	try{ cs = window.getComputedStyle(node); }catch(e){ cs = null; }
	if(!cs){ return null; }
	const y = /(auto|scroll)/.test(cs.overflowY || '') && node.scrollHeight > node.clientHeight + 1;
	const x = /(auto|scroll)/.test(cs.overflowX || '') && node.scrollWidth > node.clientWidth + 1;
	return (x || y) ? { x, y } : null;
}

// opts.align = 'start':竖向把它滚到容器顶上(「滚到那一节」);缺省只滚到刚好看得见
// opts.chain = true:滚完最近的那一个可滚容器,再往外接着滚(到 stopAt 为止)—— 横向滚的页套在竖向滚的栏里时两层都要滚
export function revealInScroller(el, stopAt, opts){
	if(!el || typeof el.getBoundingClientRect !== 'function'){ return false; }
	let moved = false;
	for(let p = el.parentElement; p && p !== stopAt; p = p.parentElement){
		const axis = scrollableAxis(p);
		if(!axis){ continue; }
		const r = el.getBoundingClientRect();
		const c = p.getBoundingClientRect();
		const { kx, ky } = pointerLocalRatio(p, c);
		if(axis.y){
			if(opts && opts.align === 'start'){ p.scrollTop += (r.top - c.top) * ky; }
			else if(r.top < c.top){ p.scrollTop -= (c.top - r.top) * ky; }
			else if(r.bottom > c.bottom){ p.scrollTop += Math.min(r.bottom - c.bottom, r.top - c.top) * ky; }
		}
		if(axis.x){
			if(r.left < c.left){ p.scrollLeft -= (c.left - r.left) * kx; }
			else if(r.right > c.right){ p.scrollLeft += Math.min(r.right - c.right, r.left - c.left) * kx; }
		}
		if(!(opts && opts.chain)){ return true; }
		moved = true;
	}
	return moved;
}
