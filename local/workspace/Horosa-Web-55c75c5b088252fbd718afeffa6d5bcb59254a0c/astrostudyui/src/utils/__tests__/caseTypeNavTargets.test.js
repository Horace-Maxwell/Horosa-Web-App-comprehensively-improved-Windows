// 事盘类型表里的「载入后去哪一页」必须是主导航真有的页:页面挪了位置(如塔罗从「其他」升为一页)而这里没跟上,
// 载入事盘就会落到别的页、盘面是空的。
import path from 'path';
import { CASE_TYPE_OPTIONS } from '../localcases';

const { readSource } = require('./helpers/sourceSet');   // 门面按全集读
const PAGES_SRC = readSource(path.resolve(__dirname, '../../pages/index.js'));
const NAV_KEYS = new Set((PAGES_SRC.slice(PAGES_SRC.indexOf('const navigationPages = ['), PAGES_SRC.indexOf('];', PAGES_SRC.indexOf('const navigationPages = ['))).match(/key: '([a-zA-Z0-9]+)'/g) || []).map((m)=>m.slice(6, -1)));

describe('事盘类型 → 载入去向', ()=>{
	test('每一类的 tab 都是主导航里的页', ()=>{
		expect(NAV_KEYS.size).toBeGreaterThan(20);
		const bad = CASE_TYPE_OPTIONS.filter((o)=>o.tab && !NAV_KEYS.has(o.tab)).map((o)=>`${o.value}→${o.tab}`);
		expect(bad).toEqual([]);
	});
	test('塔罗载入回塔罗页', ()=>{
		const t = CASE_TYPE_OPTIONS.find((o)=>o.value === 'tarot');
		expect(t.tab).toBe('tarot');
	});
});
