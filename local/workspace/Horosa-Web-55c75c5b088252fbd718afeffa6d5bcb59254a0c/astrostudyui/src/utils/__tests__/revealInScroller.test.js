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

it('align: start —— 把它滚到容器顶上(「滚到那一节」),外层不动', ()=>{
	const outer = box({ overflow: 'auto' }, { sh: 2000, ch: 500, sw: 900, cw: 900 }, { top: 0, bottom: 500, left: 0, right: 900 });
	const side = box({ overflowY: 'auto' }, { sh: 1500, ch: 400 }, { top: 50, bottom: 450, left: 0, right: 300 });
	const head = document.createElement('h4');
	head.getBoundingClientRect = ()=>({ top: 300, bottom: 320, left: 10, right: 200 });
	outer.appendChild(side); side.appendChild(head); document.body.appendChild(outer);
	expect(revealInScroller(head, outer, { align: 'start' })).toBe(true);
	expect(side.scrollTop).toBe(250);
	expect(outer.scrollTop).toBe(0);
});

it('chain:横向滚的页套在竖向滚的栏里 —— 先把页横向滚到那一列,再接着把栏竖向滚到看得见', ()=>{
	const col = box({ overflowY: 'auto' }, { sh: 2000, ch: 400 }, { top: 0, bottom: 400, left: 0, right: 300 });
	const page = box({ overflowX: 'auto' }, { sh: 600, ch: 600, sw: 900, cw: 300 }, { top: 0, bottom: 600, left: 0, right: 300 });
	const mark = document.createElement('span');
	mark.getBoundingClientRect = ()=>({ top: 500, bottom: 540, left: 400, right: 420 });
	col.appendChild(page); page.appendChild(mark); document.body.appendChild(col);
	expect(revealInScroller(mark, document.body, { chain: true })).toBe(true);
	expect(page.scrollLeft).toBe(120);
	expect(col.scrollTop).toBe(140);
	// 不给 chain:只滚最近的那一个
	const col2 = box({ overflowY: 'auto' }, { sh: 2000, ch: 400 }, { top: 0, bottom: 400, left: 0, right: 300 });
	const page2 = box({ overflowX: 'auto' }, { sh: 600, ch: 600, sw: 900, cw: 300 }, { top: 0, bottom: 600, left: 0, right: 300 });
	const mark2 = document.createElement('span');
	mark2.getBoundingClientRect = ()=>({ top: 500, bottom: 540, left: 400, right: 420 });
	col2.appendChild(page2); page2.appendChild(mark2); document.body.appendChild(col2);
	revealInScroller(mark2, document.body);
	expect(col2.scrollTop).toBe(0);
});
