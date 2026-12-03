// 盘上十二宫键盘可达:整盘一个 Tab 停顿(当前宫 tabindex=0),方向键换宫,回车 = 点宫(看飞化 / 活盘立太极点),重画后焦点回同一宫。
import ZWCommHouse from '../ZWCommHouse';

function fakeContainer(){
	const attrs = {}; const handlers = {};
	const node = { setAttribute: (k, v)=>{ attrs[k] = `${v}`; }, focus: jest.fn() };
	const c = {
		attr: (k, v)=>{ attrs[k] = `${v}`; return c; },
		on: (ev, fn)=>{ handlers[ev] = fn; return c; },
		node: ()=>node,
	};
	return { c, attrs, handlers, node };
}

describe('盘上十二宫键盘可达', ()=>{
	const make = (idx, zw)=>{
		const h = Object.create(ZWCommHouse.prototype);
		h.houseIndex = idx;
		h.houseObj = { name: idx === 0 ? '命宫' : `宫${idx}`, ganzi: '甲子' };
		h.zwchart = zw;
		h.clickHouse = jest.fn();
		return h;
	};
	test('只有命宫(缺省当前宫)是 Tab 停顿;读屏名带宫名与干支', ()=>{
		const zw = { chartObj: { lifeHouseIndex: 3 } };
		const a = fakeContainer(); make(3, zw).bindKeyboard(a.c);
		const b = fakeContainer(); make(4, zw).bindKeyboard(b.c);
		expect(a.attrs.tabindex).toBe('0');
		expect(b.attrs.tabindex).toBe('-1');
		expect(a.attrs.role).toBe('button');
		expect(a.attrs['aria-label']).toContain('甲子');
	});
	test('回车 = 点宫,并记下要把焦点交回这一宫;方向键交给盘按屏幕方向找宫', ()=>{
		const zw = { chartObj: { lifeHouseIndex: 0 }, focusDirection: jest.fn() };
		const h = make(11, zw);
		const a = fakeContainer(); h.bindKeyboard(a.c);
		const ev = (key)=>({ key, preventDefault: jest.fn() });
		a.handlers.keydown(ev('Enter'));
		expect(h.clickHouse).toHaveBeenCalledTimes(1);
		expect(zw.kbFocusIdx).toBe(11);
		expect(zw.kbRefocus).toBe(true);
		a.handlers.keydown(ev('ArrowRight'));
		expect(zw.focusDirection).toHaveBeenLastCalledWith(11, 'right');
		a.handlers.keydown(ev('ArrowUp'));
		expect(zw.focusDirection).toHaveBeenLastCalledWith(11, 'up');
		a.handlers.keydown(ev('a'));
		expect(zw.focusDirection).toHaveBeenCalledTimes(2);
	});
	test('按版面位置走:底行按「→」往右、到边不动;左列按「↑」往上', ()=>{
		const ZWChart = require('../ZWChart').default;
		const zw = Object.create(ZWChart.prototype);
		// 4×4 外圈十二宫(中间四格是中宫):用格子坐标摆,宫序随便给
		const cells = [[0, 3], [1, 3], [2, 3], [3, 3], [3, 2], [3, 1], [3, 0], [2, 0], [1, 0], [0, 0], [0, 1], [0, 2]];
		const nodes = [];
		zw.houses = cells.map(([cx, cy], i)=>{ const node = { setAttribute: jest.fn(), focus: jest.fn() }; nodes.push(node); return { houseIndex: i, x: cx * 100, y: cy * 100, width: 100, height: 100, kbNode: node }; });
		zw.focusDirection(1, 'right');
		expect(zw.kbFocusIdx).toBe(2);
		zw.focusDirection(3, 'right');            // 右下角再往右:到边不动
		expect(zw.kbFocusIdx).toBe(2);
		zw.focusDirection(11, 'up');              // 左列 (0,2) 往上 → (0,1)
		expect(zw.kbFocusIdx).toBe(10);
		expect(nodes[10].focus).toHaveBeenCalled();
		zw.focusDirection(4, 'left');             // 右列 (3,2) 往左:隔着中宫跳到同一行的左列 (0,2),不斜着落到底行
		expect(zw.kbFocusIdx).toBe(11);
		zw.focusDirection(10, 'right');           // 左列 (0,1) 往右 → 同一行右列 (3,1)
		expect(zw.kbFocusIdx).toBe(5);
	});
});

describe('本地排盘越界判定(左栏置灰的依据)', ()=>{
	const { ziweiEngineYearOutOfRange } = require('../ziweiOptions');
	const f = (year, ad)=>({ date: { value: { year, ad } } });
	test('公元前、一万年以后越界;公元 1~9999 年不越界;缺日期不越界', ()=>{
		expect(ziweiEngineYearOutOfRange(f(500, -1))).toBe(true);
		expect(ziweiEngineYearOutOfRange(f(10500, 1))).toBe(true);
		expect(ziweiEngineYearOutOfRange(f(1, 1))).toBe(false);
		expect(ziweiEngineYearOutOfRange(f(9999, 1))).toBe(false);
		expect(ziweiEngineYearOutOfRange(f(1990))).toBe(false);
		expect(ziweiEngineYearOutOfRange({})).toBe(false);
	});
});
