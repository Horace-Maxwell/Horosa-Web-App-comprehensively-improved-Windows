// 底栏钉在工作区可见范围内(效果同 position: sticky):纯函数行为 + 接线(外层标记、底栏挂接)。
import fs from 'fs';
import path from 'path';
import { dockPinOffsets, offsetWithin } from '../dockKeepInView';

describe('dockPinOffsets:自然几何 × 可见窗 → 上提 / 右移 / 收窄', ()=>{
	const view = { left: 0, top: 0, width: 933, height: 521 };
	test('放得下:不动', ()=>{
		expect(dockPinOffsets({ left: 5, top: 457, width: 900, height: 64 }, view)).toEqual({ dx: 0, dy: 0, width: null });
	});
	test('下沿超出可见下沿:上提超出量(滚到底时回原位)', ()=>{
		expect(dockPinOffsets({ left: 5, top: 594, width: 900, height: 64 }, view)).toMatchObject({ dy: 137 });
		expect(dockPinOffsets({ left: 5, top: 594, width: 900, height: 64 }, { ...view, top: 137 })).toMatchObject({ dy: 0 });
		expect(dockPinOffsets({ left: 5, top: 594, width: 900, height: 64 }, { ...view, top: 100 })).toMatchObject({ dy: 37 });
	});
	test('不提到可见上沿以上:窗口比底栏还矮时露出上半截', ()=>{
		expect(dockPinOffsets({ left: 0, top: 500, width: 100, height: 64 }, { left: 0, top: 480, width: 500, height: 40 })).toMatchObject({ dy: 20 });
	});
	test('右端超出可见右边界:收窄到可见宽;横滚后左端跟到可见左边界', ()=>{
		expect(dockPinOffsets({ left: 5, top: 0, width: 955, height: 64 }, { left: 0, top: 0, width: 853, height: 600 })).toEqual({ dx: 0, dy: 0, width: 848 });
		expect(dockPinOffsets({ left: 5, top: 0, width: 955, height: 64 }, { left: 107, top: 0, width: 853, height: 600 })).toEqual({ dx: 102, dy: 0, width: 853 });
	});
	test('亚像素差不动(< 0.5px)', ()=>{
		expect(dockPinOffsets({ left: 0, top: 457.3, width: 900, height: 64 }, view)).toEqual({ dx: 0, dy: 0, width: null });
	});
	test('量不到(零尺寸 / 非数)时不动', ()=>{
		expect(dockPinOffsets({ left: 0, top: 0, width: 0, height: 64 }, view)).toEqual({ dx: 0, dy: 0, width: null });
		expect(dockPinOffsets(null, null)).toEqual({ dx: 0, dy: 0, width: null });
	});
});

describe('offsetWithin:沿 offsetParent 链累加到外层,扣途中祖先的滚动', ()=>{
	const node = (props)=>({ offsetTop: 0, offsetLeft: 0, scrollTop: 0, scrollLeft: 0, offsetParent: null, parentElement: null, ...props });
	test('两级定位祖先 + 中间一层滚过的容器', ()=>{
		const outer = node({ contains: ()=>true });
		const mid = node({ offsetTop: 40, offsetLeft: 5, offsetParent: outer, parentElement: outer, scrollTop: 30 });
		const wrap = node({ parentElement: mid, scrollTop: 0 });
		const dock = node({ offsetTop: 500, offsetLeft: 0, offsetParent: mid, parentElement: wrap });
		expect(offsetWithin(dock, outer)).toEqual({ top: 500 - 30 + 40, left: 5 });
	});
	test('不在外层里(链断 / 处于 display:none)→ null', ()=>{
		const outer = node({ contains: ()=>false });
		expect(offsetWithin(node({ offsetParent: null }), outer)).toBeNull();
		const other = node({});
		expect(offsetWithin(node({ offsetParent: other, parentElement: other }), outer)).toBeNull();
	});
});

describe('接线', ()=>{
	const read = (rel)=>fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8');
	test('工作区外层带 data-horosa-workspace-outer;底栏挂 attachDockKeepInView(走统一 RO 入口)', ()=>{
		expect(read('layouts/app.js')).toMatch(/className=\{styles\.workspaceOuter\} data-horosa-workspace-outer="1"/);
		expect(read('components/common/QuickDockBar.js')).toMatch(/attachDockKeepInView\(dockRef\.current, createDeferredResizeObserver\)/);
	});
	test('钉住时与页签条钉边同一记号 is-pinned,并带上提量(探针据此核「滚得出被压的那截」)', ()=>{
		const src = read('utils/dockKeepInView.js');
		expect(src).toMatch(/classList\.toggle\('is-pinned', pinned\)/);
		expect(src).toMatch(/setAttribute\('data-quickdock-pinned', String\(next\.dy\)\)/);
	});
});

// 外层的滚动内边距几个页面的底栏共用:隐藏页的底栏只撤自己设的那份,不撤正可见底栏设的
describe('attachDockKeepInView:滚动内边距只撤自己的', ()=>{
	const { attachDockKeepInView } = require('../dockKeepInView');
	const mkDock = (outer)=>{
		const el = document.createElement('div');
		outer.appendChild(el);
		let visible = true;
		el.getClientRects = ()=>(visible ? [{}] : []);
		Object.defineProperty(el, 'offsetTop', { get: ()=>600 });
		Object.defineProperty(el, 'offsetLeft', { get: ()=>0 });
		Object.defineProperty(el, 'offsetWidth', { get: ()=>400 });
		Object.defineProperty(el, 'offsetHeight', { get: ()=>64 });
		Object.defineProperty(el, 'offsetParent', { get: ()=>outer });
		return { el, hide: ()=>{ visible = false; } };
	};
	it('先开的页隐藏后再量一次,不撤后开页底栏设的内边距', ()=>{
		jest.useFakeTimers();
		const rafWas = global.requestAnimationFrame;
		const cafWas = global.cancelAnimationFrame;
		global.requestAnimationFrame = (fn)=>setTimeout(fn, 16);
		global.cancelAnimationFrame = (h)=>clearTimeout(h);
		const outer = document.createElement('div');
		outer.setAttribute('data-horosa-workspace-outer', '');
		document.body.appendChild(outer);
		Object.defineProperty(outer, 'clientHeight', { get: ()=>500 });
		Object.defineProperty(outer, 'clientWidth', { get: ()=>800 });
		const a = mkDock(outer);
		let schedA = null;
		const offA = attachDockKeepInView(a.el, (fn)=>{ schedA = fn; return { observe(){}, disconnect(){} }; });
		jest.runOnlyPendingTimers();
		expect(outer.style.scrollPaddingBottom).toBe('64px');
		a.hide();                       // 切到后开的页:A 的页隐藏
		const b = mkDock(outer);
		const offB = attachDockKeepInView(b.el, ()=>({ observe(){}, disconnect(){} }));
		jest.runOnlyPendingTimers();
		expect(outer.style.scrollPaddingBottom).toBe('64px');
		schedA();                       // A 再量一次(隐藏):只撤自己的那份 —— 这一格已归 B,不动
		jest.runOnlyPendingTimers();
		expect(outer.style.scrollPaddingBottom).toBe('64px');
		offB();                         // B 卸载:撤掉自己设的
		expect(outer.style.scrollPaddingBottom).toBe('');
		offA();
		global.requestAnimationFrame = rafWas;
		global.cancelAnimationFrame = cafWas;
		jest.useRealTimers();
	});
});
