// 年计 / 月计 / 日计 / 分计:始击随盘上计神推、客算从始击起数,本地引擎与计算服务逐值一致,处境同一判法。
// 真值:计算服务(kintaiyi)同刻同档直接取(积年法缺省);时计已由 zeri/taiyiLocalParity 锁。
// 失败 = 两份引擎漂移,先查哪边改了推法,勿改锚将就。
import { buildLocalNongliLite } from '../../../utils/baziLunarLocal';
import { liteToTaiyiNongli } from '../../../divination/zeri/taiyiZeriScanEngine';
import { calcTaiyi } from '../TaiYiCalc';
import { deriveShiji, countSuanFromMu } from '../core/TaiYiCore';
import { computeGeju, situationText } from '../core/taiyiGeju';

// 分计的太岁取分钟干支;扫描用的轻量农历不带它,照计算服务同刻的分钟干支补上(其余字段仍由本地推)。
const MINUTE_GZ = { '2026-01-01 12:30:00': '戊辰', '2026-07-01 09:30:00': '壬辰', '2015-12-22 13:00:00': '丙戌' };

function localPan(dateStr, timeStr, style){
	const lite = buildLocalNongliLite({ zone: '+08:00', ad: 1, date: dateStr, time: timeStr, gender: 1, timeAlg: 1, after23NewDay: 1, lateZiHourUseNextDay: 1 });
	const fields = { date: { value: { format: ()=>dateStr } }, time: { value: { format: ()=>timeStr } }, zone: { value: '+08:00' } };
	const nongli = { ...liteToTaiyiNongli(lite), minute: MINUTE_GZ[`${dateStr} ${timeStr}`] };
	return calcTaiyi(fields, nongli, { style, tn: 0, sex: '男', timeBasis: 'direct', after23NewDay: 1, lateZiHourUseNextDay: 1, gameTheory: 0 });
}

const ANCHORS = [
	['2026-01-01', '12:30:00', 0, { kook: '阳遁五十四局', taiyiPalace: '午', skyeyes: '坤', jigod: '酉', sf: '子', awayCal: 24, awayGeneral: 4, situ: '文昌外宫迫、主大将对、始击格、客参将掩、始击关主大将、客大将关主参将' }],
	['2026-01-01', '12:30:00', 1, { kook: '阳遁一局', taiyiPalace: '乾', skyeyes: '申', jigod: '寅', sf: '坤', awayCal: 13, awayGeneral: 3, situ: '主参将囚、客参将格、始击关主大将' }],
	['2026-01-01', '12:30:00', 2, { kook: '阳遁六十局', taiyiPalace: '卯', skyeyes: '亥', jigod: '卯', sf: '戌', awayCal: 13, awayGeneral: 3, situ: '主参将对、客大将内宫击、客参将外宫击、主大将与太乙提客参将、客大将与客参将提太乙' }],
	['2026-01-01', '12:30:00', 4, { kook: '阳遁二十局', taiyiPalace: '子', skyeyes: '酉', jigod: '戌', sf: '丑', awayCal: 33, awayGeneral: 3, situ: '主参将内宫迫、始击外辰击、客大将外宫击' }],
	['2026-07-01', '09:30:00', 0, { kook: '阳遁五十五局', taiyiPalace: '艮', skyeyes: '申', jigod: '申', sf: '艮', awayCal: 3, awayGeneral: 3, situ: '主参将内宫迫、始击掩、客大将掩' }],
	['2026-07-01', '09:30:00', 1, { kook: '阳遁七局', taiyiPalace: '艮', skyeyes: '子', jigod: '申', sf: '巳', awayCal: 25, awayGeneral: 5, situ: '文昌内宫迫、主大将内宫迫、主参将外宫迫、文昌、主大将与主参将提太乙' }],
	['2026-07-01', '09:30:00', 2, { kook: '阳遁二十五局', taiyiPalace: '乾', skyeyes: '子', jigod: '寅', sf: '亥', awayCal: 40, awayGeneral: 5, situ: '文昌外宫迫、主大将对、始击外辰击、文昌与太乙提始击' }],
	['2026-07-01', '09:30:00', 4, { kook: '阳遁四十三局', taiyiPalace: '子', skyeyes: '子', jigod: '戌', sf: '辰', awayCal: 26, awayGeneral: 6, situ: '文昌囚、主大将囚、客参将掩、客参将关文昌、客参将关主大将' }],
	['2015-12-22', '13:00:00', 0, { kook: '阳遁四十四局', taiyiPalace: '子', skyeyes: '丑', jigod: '未', sf: '坤', awayCal: 14, awayGeneral: 4, situ: '文昌外辰迫、主大将外宫迫、客参将格、客大将与太乙提主大将' }],
	['2015-12-22', '13:00:00', 1, { kook: '阳遁二十五局', taiyiPalace: '乾', skyeyes: '子', jigod: '寅', sf: '亥', awayCal: 40, awayGeneral: 5, situ: '文昌外宫迫、主大将对、始击外辰击、文昌与太乙提始击' }],
	['2015-12-22', '13:00:00', 2, { kook: '阳遁六十九局', taiyiPalace: '子', skyeyes: '午', jigod: '午', sf: '艮', awayCal: 32, awayGeneral: 2, situ: '文昌对、主参将囚、始击外宫击、客大将格、客大将关文昌、客参将关主大将' }],
	['2015-12-22', '13:00:00', 4, { kook: '阴遁四十一局', taiyiPalace: '艮', skyeyes: '巽', jigod: '戌', sf: '申', awayCal: 16, awayGeneral: 6, situ: '主大将囚、客参将内宫击' }],
];

describe('非时计档:始击 / 客算 / 处境 本地引擎 == 计算服务', ()=>{
	it.each(ANCHORS)('%s %s 计式%i', (d, t, style, exp)=>{
		const p = localPan(d, t, style);
		expect(p).toBeTruthy();
		expect(`${p.kook && p.kook.text}`).toBe(exp.kook);
		expect(p.taiyiPalace).toBe(exp.taiyiPalace);
		expect(p.skyeyes).toBe(exp.skyeyes);
		expect(p.jigod).toBe(exp.jigod);
		expect(p.sf).toBe(exp.sf);
		expect(p.sf).toBe(deriveShiji(p.skyeyes, p.jigod));
		expect(p.awayCal).toBe(exp.awayCal);
		expect(p.awayCal).toBe(countSuanFromMu(p.sf, p.taiyiPalace));
		expect(p.awayGeneral).toBe(exp.awayGeneral);
		expect(situationText(computeGeju(p))).toBe(exp.situ);
	});
});
