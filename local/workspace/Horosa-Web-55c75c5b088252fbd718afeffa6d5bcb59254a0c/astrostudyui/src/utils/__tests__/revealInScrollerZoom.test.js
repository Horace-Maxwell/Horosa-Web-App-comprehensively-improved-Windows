// 「把一项滚进可见范围」的公用出口在整页缩放下的单位:矩形差是缩放后的视觉 px,scrollTop / scrollLeft 是布局 px,
// 必须先折回布局 px(0.9 档每次少滚一成、越靠后差得越多)。
import { revealInScroller } from '../revealInScroller';

// 一个 0.9 倍缩放下的可滚容器:布局盒 300×200,看到的矩形 270×180
function setup({ zoom = 0.9, top = 0, scrollWidth = 300 } = {}){
	const box = document.createElement('div');
	box.style.overflowY = 'auto';
	box.style.overflowX = 'auto';
	const item = document.createElement('div');
	box.appendChild(item);
	document.body.appendChild(box);
	let st = 0;
	let sl = 0;
	Object.defineProperty(box, 'scrollTop', { get: ()=>st, set: (v)=>{ st = v; }, configurable: true });
	Object.defineProperty(box, 'scrollLeft', { get: ()=>sl, set: (v)=>{ sl = v; }, configurable: true });
	Object.defineProperty(box, 'scrollHeight', { value: 2000 });
	Object.defineProperty(box, 'clientHeight', { value: 200 });
	Object.defineProperty(box, 'scrollWidth', { value: scrollWidth });
	Object.defineProperty(box, 'clientWidth', { value: 300 });
	Object.defineProperty(box, 'offsetWidth', { value: 300 });
	Object.defineProperty(box, 'offsetHeight', { value: 200 });
	box.getBoundingClientRect = ()=>({ top, left: 0, bottom: top + 200 * zoom, right: 300 * zoom, width: 300 * zoom, height: 200 * zoom });
	return { box, item };
}

afterEach(()=>{ document.body.innerHTML = ''; });

test('项在下方看不见:滚动量 = 视觉差 ÷ 缩放', ()=>{
	const { box, item } = setup({ zoom: 0.9 });
	// 视觉上项的底边比容器底边低 90px、项高 36px(视觉)
	item.getBoundingClientRect = ()=>({ top: 234, bottom: 270, left: 0, right: 100, width: 100, height: 36 });
	expect(revealInScroller(item, document.body)).toBe(true);
	expect(box.scrollTop).toBeCloseTo(90 / 0.9, 6);   // 布局 px 100,不是视觉 px 90
});

test('滚到顶端对齐:同样折回布局 px', ()=>{
	const { box, item } = setup({ zoom: 0.9 });
	item.getBoundingClientRect = ()=>({ top: 450, bottom: 486, left: 0, right: 100, width: 100, height: 36 });
	revealInScroller(item, document.body, { align: 'start' });
	expect(box.scrollTop).toBeCloseTo(450 / 0.9, 6);
});

test('不缩放时与原先逐像素相同', ()=>{
	const { box, item } = setup({ zoom: 1 });
	item.getBoundingClientRect = ()=>({ top: 260, bottom: 300, left: 0, right: 100, width: 100, height: 40 });
	revealInScroller(item, document.body);
	expect(box.scrollTop).toBe(100);
});

test('项在上方看不见:同样折回布局 px', ()=>{
	const { box, item } = setup({ zoom: 0.9, top: 100 });
	box.scrollTop = 500;
	item.getBoundingClientRect = ()=>({ top: 10, bottom: 46, left: 0, right: 100, width: 100, height: 36 });
	revealInScroller(item, document.body);
	expect(box.scrollTop).toBeCloseTo(500 - 90 / 0.9, 6);
});

test('横向:左右两侧都按横向比折回', ()=>{
	const { box, item } = setup({ zoom: 0.9, scrollWidth: 3000 });
	box.style.overflowY = 'hidden';
	item.getBoundingClientRect = ()=>({ top: 10, bottom: 46, left: 360, right: 396, width: 36, height: 36 });
	revealInScroller(item, document.body);
	expect(box.scrollLeft).toBeCloseTo((396 - 270) / 0.9, 6);
	box.scrollLeft = 400;
	item.getBoundingClientRect = ()=>({ top: 10, bottom: 46, left: -45, right: -9, width: 36, height: 36 });
	revealInScroller(item, document.body);
	expect(box.scrollLeft).toBeCloseTo(400 - 45 / 0.9, 6);
});

test('停止点本身不滚:要滚的那一栏得在停止点以内', ()=>{
	const { box, item } = setup({ zoom: 1 });
	item.getBoundingClientRect = ()=>({ top: 260, bottom: 300, left: 0, right: 100, width: 100, height: 40 });
	expect(revealInScroller(item, box)).toBe(false);
	expect(box.scrollTop).toBe(0);
	expect(revealInScroller(item, box.parentElement)).toBe(true);
	expect(box.scrollTop).toBe(100);
});

// 调用方不许把要滚的那一栏自己当停止点传进来(那样什么都不滚)
test('典籍书架:来历展开后把选中的书滚回来,停止点是滚动栏的外层', ()=>{
	const fs = require('fs');
	const path = require('path');
	const src = fs.readFileSync(path.resolve(__dirname, '../../components/dianji/shelf/DianJiShelf.js'), 'utf8');
	expect(src).toMatch(/revealInScroller\(el\.closest\('tr'\) \|\| el, sc\.parentElement\)/);
	expect(src).not.toMatch(/revealInScroller\([^;]*,\s*sc\)/);
});
