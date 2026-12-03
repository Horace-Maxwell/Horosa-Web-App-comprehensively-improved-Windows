// 阅读方向的轴:横排 = 纵向滚动(离顶边);竖排(writing-mode: vertical-rl)= 自右向左横向滚动(离右边)。
// 正文区里「滚到某段 / 读到哪段哪页 / 对照随读 / 段落导航」都按这里取数,一处判横竖。
// 竖排的滚动量:内容向左溢出,scrollLeft 起点为 0、向左为负(CSSOM View 现行定义,WebKit / Blink 同);这里一律换成「从起点读进去多远」的正数。
export const VERTICAL_CLASS = 'is-vertical';
export function isVerticalBox(box){ return !!(box && box.classList && box.classList.contains(VERTICAL_CLASS)); }

// 元素沿阅读方向离起点多远(box 内容坐标;不在 box 里 = null)
export function offsetAlong(el, box){
	let n = el;
	if(!isVerticalBox(box)){
		let y = 0;
		while(n && n !== box){ y += n.offsetTop || 0; n = n.offsetParent; }
		return n === box ? y : null;
	}
	let x = 0;
	while(n && n !== box){ x += n.offsetLeft || 0; n = n.offsetParent; }
	if(n !== box){ return null; }
	// 竖排起点在右沿:元素右边离 box 可见区右沿(滚动为 0 时)的距离
	return box.clientWidth - (x + (el.offsetWidth || 0));
}
export function sizeAlong(el, box){ return isVerticalBox(box) ? (el.offsetWidth || 0) : (el.offsetHeight || 0); }
export function scrollPosOf(box){ return isVerticalBox(box) ? -(box.scrollLeft || 0) : (box.scrollTop || 0); }
export function setScrollPos(box, v){
	const p = Math.max(0, Number(v) || 0);
	if(isVerticalBox(box)){ box.scrollLeft = -p; }else{ box.scrollTop = p; }
}
export function viewLenOf(box){ return isVerticalBox(box) ? box.clientWidth : box.clientHeight; }
export function scrollLenOf(box){ return isVerticalBox(box) ? box.scrollWidth : box.scrollHeight; }
