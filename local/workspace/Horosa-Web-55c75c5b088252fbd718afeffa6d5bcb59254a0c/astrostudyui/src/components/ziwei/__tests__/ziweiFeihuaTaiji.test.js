// 紫微:宫干飞化表 / 活盘太极点进快照 [流派叠层];进快照的三项宫格显示开关可按一张盘临时覆盖(用毕还原)。
import { assembleNatalChart } from '../ZiweiCalc';
import { gongGanFeiHua } from '../ziweiOverlays';
import { relabelPalaces, HOUSES } from '../ziweiCore';
import { buildZiWeiSnapshotText } from '../main/snapshot';
import { applyZiweiRecordOverride } from '../main/headless';
import * as ZiWeiHelper from '../ZiWeiHelper';
import { ZWEngineOptions } from '../ziweiOptions';
import { getActiveSiHuaGan } from '../../../constants/ZWConst';

const chart = assembleNatalChart({ yearGan: '甲', yearZi: '子', monthInt: 6, leap: false, dayInt: 10, timeZi: '卯', male: true });
const seg = (txt)=>`${txt}`.split('[流派叠层]')[1] || '';
afterEach(()=>{ ZWEngineOptions.huoPan = false; window.localStorage.clear(); });

test('宫干飞化:十二宫各四项,星取当前四化表、落宫与盘上星位一致;自化标出', ()=>{
	const rows = gongGanFeiHua(chart);
	expect(rows.length).toBe(12);
	rows.forEach((r)=>{
		expect(r.stem).toBe(chart.houses[r.houseIndex].ganzi.charAt(0));
		expect(Object.keys(r.hua)).toEqual(['禄', '权', '科', '忌']);
		expect(r.hua.禄.star).toBe(getActiveSiHuaGan()[r.stem][0]);
	});
	const txt = buildZiWeiSnapshotText({ feihuaTable: 1 }, { chart, patterns: [] });
	expect(seg(txt)).toContain('· 宫干飞化');
	expect(seg(txt).split('\n').filter((l)=>/^ {2}\S+\([甲乙丙丁戊己庚辛壬癸]\):禄/.test(l)).length).toBe(12);
	expect(buildZiWeiSnapshotText({}, { chart, patterns: [] })).not.toContain('宫干飞化');   // 缺省不出
});

test('活盘太极点:只在开活盘时出,宫名按太极点逆布(与盘上点宫立极同一公式)', ()=>{
	expect(buildZiWeiSnapshotText({ taijiPalace: '财帛' }, { chart, patterns: [] })).not.toContain('活盘太极点');
	ZWEngineOptions.huoPan = true;
	const txt = buildZiWeiSnapshotText({ taijiPalace: '财帛' }, { chart, patterns: [] });
	expect(seg(txt)).toContain('以本命财帛为太极点');
	const idx = chart.houses.findIndex((h)=>h.name.replace(/宫$/, '') === '财帛');
	const ks = relabelPalaces(idx);
	expect(HOUSES[ks[idx]]).toBe('命宫');
	expect(seg(txt)).toContain(`${chart.houses[idx].ganzi.charAt(1)}·${chart.houses[idx].name}→命宫`);
});

test('三项宫格显示开关:按一张盘临时覆盖,用毕还原到本机偏好', ()=>{
	window.localStorage.setItem('ziweiShowYearAges', '1');
	expect(ZiWeiHelper.zwShowYearAges()).toBe(true);
	const restore = applyZiweiRecordOverride({ showYearAges: 0, showDaySihua: 1 });
	expect([ZiWeiHelper.zwShowYearAges(), ZiWeiHelper.zwShowDaySihua()]).toEqual([false, true]);
	restore();
	expect([ZiWeiHelper.zwShowYearAges(), ZiWeiHelper.zwShowDaySihua()]).toEqual([true, false]);
	expect(Object.keys(ZiWeiHelper.ZW_DISPLAY_OVERRIDE)).toEqual([]);
});
