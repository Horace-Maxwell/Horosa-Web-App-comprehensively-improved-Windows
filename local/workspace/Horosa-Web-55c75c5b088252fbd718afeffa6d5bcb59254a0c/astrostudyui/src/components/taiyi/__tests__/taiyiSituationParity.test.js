// 太乙始击按原书推、处境(格局)按原书判 —— 前端与计算服务同一判法。
// 夹具由计算服务的 pytest(test_taiyi_shiji_situations.py)按同一判法生成并锁定:两边任何一边改判法都红。
import fixture from './taiyiSituationParity.fixture.json';
import { taiyiSituations, computeGeju, generalsFa, situationText } from '../core/taiyiGeju';
import { deriveShiji, countSuanFromMu } from '../core/TaiYiCore';

describe('处境判法 == 计算服务(对拍夹具)', ()=>{
	it(`${fixture.cases.length} 例逐条一致(类、由谁、对谁、哪方受制、次序)`, ()=>{
		expect(fixture.cases.length).toBeGreaterThanOrEqual(200);
		fixture.cases.forEach((c)=>{
			const got = taiyiSituations(c.taiyi, c.pos).map((it)=>({ kind: it.kind, from: it.from, to: it.to, side: it.side }));
			expect(got).toEqual(c.items);
		});
	});
});

describe('始击:计神加和德,视天目所临(《太乙局》逐条实例)', ()=>{
	it.each([
		['丑', '丑', '艮'], ['坤', '卯', '午'], ['丑', '未', '坤'], ['巳', '未', '子'],
		['辰', '卯', '寅'], ['申', '申', '艮'], ['未', '巳', '卯'], ['午', '子', '坤'],
	])('天目%s 计神%s → 始击%s', (wc, jg, exp)=>{
		expect(deriveShiji(wc, jg)).toBe(exp);
	});
	it('取不到返回空串;客算从始击起数(辛丑年客目在艮、太乙一宫 → 三十一)', ()=>{
		expect(deriveShiji('', '子')).toBe('');
		expect(deriveShiji('中', '子')).toBe('');
		expect(countSuanFromMu('艮', '乾')).toBe(31);
	});
});

const pan = (o)=>({ taiyiPalace: '子', ...o });   // 只放每例要的子,别的不落盘
const names = (p)=>computeGeju(p).map((g)=>g.name);

describe('格局名(《太乙局》逐条实例)', ()=>{
	it('掩 / 击 / 迫 / 对 / 格 / 囚 / 关 / 提挟', ()=>{
		expect(names(pan({ taiyiPalace: '卯', sf: '寅' }))).toEqual(['始击内辰击']);
		expect(names(pan({ taiyiPalace: '子', sf: '艮' }))).toEqual(['始击外宫击']);
		expect(names(pan({ taiyiPalace: '子', skyeyes: '丑', homeGeneralPalace: '艮' }))).toEqual(['文昌外辰迫', '主大将外宫迫']);
		expect(names(pan({ taiyiPalace: '乾', skyeyes: '巽' }))).toEqual(['文昌对']);
		expect(names(pan({ taiyiPalace: '子', sf: '子' }))).toEqual(['始击掩']);
		expect(names(pan({ taiyiPalace: '艮', sf: '坤' }))).toEqual(['始击格']);
		expect(names(pan({ taiyiPalace: '卯', skyeyes: '卯', homeGeneralPalace: '卯' }))).toEqual(['文昌囚', '主大将囚']);
		expect(names(pan({ taiyiPalace: '卯', skyeyes: '坤', sf: '午', awayGeneralPalace: '坤' }))).toContain('客大将关文昌');
		expect(names(pan({ taiyiPalace: '巽', skyeyes: '未', homeGeneralPalace: '艮', sf: '卯', awayGeneralPalace: '卯' }))).toContain('主大将与太乙提客大将');
		expect(names(pan({ taiyiPalace: '酉', skyeyes: '午', sf: '坤', awayGeneralPalace: '坤', awayVGenPalace: '乾' }))).toContain('始击、客大将与客参将提太乙');
	});
	it('大将 / 参将缺落点名时由宫数推', ()=>{
		expect(names({ taiyiPalace: '卯', homeGeneral: 4, awayGeneral: 9 })).toEqual(['主大将囚', '客大将外宫击']);
	});
	it('处境一行与名一致', ()=>{
		expect(situationText(computeGeju(pan({ taiyiPalace: '卯', skyeyes: '卯', sf: '寅' })))).toBe('文昌囚、始击内辰击');
	});
});

describe('五将发不发(《太乙局·门发将具》)', ()=>{
	it('无囚迫挟 / 无掩击格挟 → 五将发', ()=>{
		expect(generalsFa(pan({ taiyiPalace: '子', skyeyes: '巳', sf: '申', homeGeneral: 9, awayGeneral: 6 })).text).toBe('五将发。');
	});
	it('客将不发写出缘由;大将落中五 = 杜塞', ()=>{
		const r = generalsFa(pan({ taiyiPalace: '子', sf: '艮', skyeyes: '巳', homeGeneral: 9, awayGeneral: 6 }));
		expect(r.zhu).toBe(true);
		expect(r.ke).toBe(false);
		expect(r.text).toBe('主将发;客将不发(始击外宫击)。');
		expect(generalsFa({ taiyiPalace: '子', homeGeneral: 5, awayGeneral: 4, awayGeneralPalace: '酉' }).text).toBe('主将主参不出中门,杜塞无门;客将发。');
	});
});
