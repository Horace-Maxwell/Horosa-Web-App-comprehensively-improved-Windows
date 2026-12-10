// 紫微择日口径文字(工作台只读显示与 AI 择日回包同读):安星农历平常由晚子时推得、不另列;
// 显式给了跟推得的不一样的值(AI 择日可单独传)才列出来 —— 否则「全缺省(… 日历日安星 …)」会说错。
import { ziweiZeriCalibreItems, ziweiZeriCalibreText, ZIWEI_ZERI_SCAN_FIELDS } from '../ziweiOptions';
import { ZIWEI_ZERI_DEFAULT_COMPAT } from '../../../divination/zeri/ziweiZeriScanEngine';

describe('紫微择日口径文字 · 安星农历', ()=>{
	test('全缺省:照旧写「全缺省」', ()=>{
		expect(ziweiZeriCalibreItems({})).toEqual([]);
		expect(ziweiZeriCalibreText({ lateZi: 'global', ziweiLunarBasis: 'calendar' })).toContain('全缺省');
	});
	test('由晚子时推得的值不另列(页面路径:跟随全局 → 日历日;其余 → 随日柱进位)', ()=>{
		expect(ziweiZeriCalibreItems({ lateZi: 'zi_chu', ziweiLunarBasis: 'ziwei' }).map((x)=>x.key)).toEqual(['lateZi']);
	});
	test('没给安星农历 = 扫描的兼容缺省日历日(与 ZIWEI_ZERI_DEFAULT_COMPAT 同):子初换日时列出', ()=>{
		expect(ziweiZeriCalibreItems({ lateZi: 'zi_chu' }).map((x)=>`${x.key}:${x.value}`)).toEqual(['ziweiLunarBasis:日历日', 'lateZi:子初换日(强制)']);
	});
	test('口径文字的缺省与扫描的兼容缺省同值', ()=>{
		expect(ZIWEI_ZERI_SCAN_FIELDS.find((f)=>f.key === 'ziweiLunarBasis').dv).toBe(ZIWEI_ZERI_DEFAULT_COMPAT.ziweiLunarBasis);
	});
	test('双盘:扫描按跟随全局扫,口径文字也写跟随全局;页面推得的随日柱进位要列出来', ()=>{
		const items = ziweiZeriCalibreItems({ lateZi: 'dual', ziweiLunarBasis: 'ziwei' });
		expect(items).toEqual([{ key: 'ziweiLunarBasis', label: '安星农历', value: '随日柱进位' }]);
	});
	test('跟随全局却显式随日柱进位:列出安星农历,不再说「日历日安星」', ()=>{
		const items = ziweiZeriCalibreItems({ lateZi: 'global', ziweiLunarBasis: 'ziwei' });
		expect(items).toEqual([{ key: 'ziweiLunarBasis', label: '安星农历', value: '随日柱进位' }]);
		const text = ziweiZeriCalibreText({ lateZi: 'global', ziweiLunarBasis: 'ziwei' });
		expect(text).toContain('安星农历随日柱进位');
		expect(text).not.toContain('日历日安星');
	});
	test('子初换日却显式日历日:列出', ()=>{
		expect(ziweiZeriCalibreItems({ lateZi: 'zi_chu', ziweiLunarBasis: 'calendar' }).map((x)=>`${x.key}:${x.value}`))
			.toEqual(['ziweiLunarBasis:日历日', 'lateZi:子初换日(强制)']);
	});
});
