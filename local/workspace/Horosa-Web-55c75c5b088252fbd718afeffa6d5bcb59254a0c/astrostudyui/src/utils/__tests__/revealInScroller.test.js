// 只滚最近的那个可滚容器,不连带滚外层(scrollIntoView 会把工作区外层一起滚走)
import { revealInScroller } from '../revealInScroller';

const box = (style, size, rect)=>{
	const el = document.createElement('div');
	Object.assign(el.style, style);
	Object.defineProperty(el, 'scrollHeight', { get: ()=>size.sh });
	Object.defineProperty(el, 'clientHeight', { get: ()=>size.ch });
	Object.defineProperty(el, 'scrollWidth', { get: ()=>size.sw || 0 });
	Object.defineProperty(el, 'clientWidth', { get: ()=>size.cw || 0 });
	el.getBoundingClientRect = ()=>rect;
	return el;
};

it('页签在页签栏下方看不见:只把页签栏滚下来,外层不动', ()=>{
	const outer = box({ overflow: 'auto' }, { sh: 2000, ch: 500, sw: 1200, cw: 900 }, { top: 0, bottom: 500, left: 0, right: 900 });
	const rail = box({ overflowY: 'auto' }, { sh: 1500, ch: 400 }, { top: 50, bottom: 450, left: 800, right: 900 });
	const tab = document.createElement('div');
	tab.getBoundingClientRect = ()=>({ top: 600, bottom: 640, left: 810, right: 890 });
	outer.appendChild(rail); rail.appendChild(tab); document.body.appendChild(outer);
	expect(revealInScroller(tab, outer)).toBe(true);
	expect(rail.scrollTop).toBe(190);
	expect([outer.scrollTop, outer.scrollLeft]).toEqual([0, 0]);
});
it('一路上都没有可滚容器(到 stopAt 为止):不动、回 false', ()=>{
	const root = document.createElement('div');
	const tab = document.createElement('div');
	root.appendChild(tab);
	tab.getBoundingClientRect = ()=>({ top: 0, bottom: 10, left: 0, right: 10 });
	expect(revealInScroller(tab, root)).toBe(false);
});
