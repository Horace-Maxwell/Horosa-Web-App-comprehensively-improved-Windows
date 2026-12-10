// 晚子时「照《全书》:23 点作亥时」(quanshu_hai):《紫微斗数全书》卷三「论人生时要审的确」
// 「如子时有十刻,上午刻属昨夜亥时,下午刻属今日子时」。23 点那一段不换日、安星时支作亥;四柱照全局。
// 独立期望:同一日历日 22 点多(本来就是亥时、不涉晚子时)排出来的安星结果。
import { calcZiwei, calcZiweiFromLite } from '../ZiweiCalc';
import { LATE_ZI_OPTIONS, lateZiFollowsGlobalPillars, lunarBasisFromLateZi, ziweiZeriCalibreItems, ziweiNeedsLocalEngine, ZWEngineOptions } from '../ziweiOptions';
import { ziweiPageScanOptions } from '../../../divination/zeri/ziweiZeriScanEngine';

const base = { date: '1990-05-18', zone: 'Asia/Shanghai', lon: 116.4, lat: 39.9, gender: 'male' };
const at = (time)=>({ ...base, time });
const placement = (c)=>JSON.stringify({ houses: c.houses, life: c.lifeHouseIndex, body: c.bodyHouseIndex, ziwei: c.ziweiIndex, ju: c.wuxingJu });
const GLOBAL_DEFAULT = { after23NewDay: 1, lateZiHourUseNextDay: 1 };   // 全局出厂值:23 点算第二天

describe('晚子时 · 照《全书》23 点作亥时', ()=>{
	test('选项在表里,标签写明出处与「柱随全局」', ()=>{
		const hit = LATE_ZI_OPTIONS.find((o)=>o.value === 'quanshu_hai');
		expect(hit).toBeTruthy();
		expect(hit.label).toContain('《全书》');
		expect(hit.label).toContain('亥时');
		expect(hit.label).toContain('柱随全局');
	});

	test('🔴 23:30 安星 ≡ 同一日历日 22:30(亥时)的安星;时支作亥、安星农历取当日', ()=>{
		const hai = calcZiwei(at('23:30:00'), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT });
		const oracle = calcZiwei(at('22:30:00'), { lateZi: 'global', ...GLOBAL_DEFAULT });
		expect(hai.timeZi).toBe('亥');
		expect(placement(hai)).toBe(placement(oracle));
		expect(hai.anchorMD).toEqual(oracle.anchorMD);
	});

	test('🔴 和缺省档在 23 点确实不同盘(否则这一档是死开关)', ()=>{
		const hai = calcZiwei(at('23:30:00'), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT });
		const dflt = calcZiwei(at('23:30:00'), { lateZi: 'global', ...GLOBAL_DEFAULT });
		expect(dflt.timeZi).toBe('子');
		expect(placement(hai)).not.toBe(placement(dflt));
		// 两档都「安星按当日」:安星农历日相同,只差时支
		expect(hai.anchorMD).toEqual(dflt.anchorMD);
	});

	test('四柱照全局不动(原书没说柱):与缺省档同一份四柱', ()=>{
		[GLOBAL_DEFAULT, { after23NewDay: 0, lateZiHourUseNextDay: 0 }].forEach((g)=>{
			const hai = calcZiwei(at('23:30:00'), { lateZi: 'quanshu_hai', ...g });
			const dflt = calcZiwei(at('23:30:00'), { lateZi: 'global', ...g });
			expect(JSON.stringify(hai.fourColumns)).toBe(JSON.stringify(dflt.fourColumns));
		});
	});

	test('23 点以外的时辰与缺省档逐字节相同(子夜后仍是今日子时)', ()=>{
		['00:30:00', '01:30:00', '10:00:00', '22:30:00'].forEach((time)=>{
			const hai = calcZiwei(at(time), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT });
			const dflt = calcZiwei(at(time), { lateZi: 'global', ...GLOBAL_DEFAULT });
			expect(JSON.stringify(hai)).toBe(JSON.stringify(dflt));
		});
		expect(calcZiwei(at('00:30:00'), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT }).timeZi).toBe('子');
	});

	test('判 23 点用排柱所用的时刻(真太阳时),不是钟表时', ()=>{
		// 东经 100°、钟表 23:20 → 真太阳时约 22:03(亥时本身,本档与缺省同盘;这一半只证「不误伤」,区分时基的是东经 135° 与下面跨子夜那条);
		// 东经 135°、钟表 22:20 → 真太阳时约 23:35(晚子时段,本档作亥)
		const west = { ...base, lon: 100, time: '23:20:00' };
		expect(JSON.stringify(calcZiwei(west, { lateZi: 'quanshu_hai', timeAlg: 0, ...GLOBAL_DEFAULT })))
			.toBe(JSON.stringify(calcZiwei(west, { lateZi: 'global', timeAlg: 0, ...GLOBAL_DEFAULT })));
		const east = { ...base, lon: 135, time: '22:20:00' };
		const eastHai = calcZiwei(east, { lateZi: 'quanshu_hai', timeAlg: 0, ...GLOBAL_DEFAULT });
		expect(String(eastHai.nongli.birth).slice(11, 13)).toBe('23');
		expect(eastHai.timeZi).toBe('亥');
	});

	test('择日轻量核与全量核同盘', ()=>{
		const full = calcZiwei(at('23:30:00'), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT });
		const lite = calcZiweiFromLite(at('23:30:00'), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT });
		expect(placement(lite)).toBe(placement(full));
		expect(lite.anchorMD).toEqual(full.anchorMD);
	});

	test('安星农历基准与择日口径:这一档推得「日历日」,口径文字只列晚子时这一项', ()=>{
		expect(lateZiFollowsGlobalPillars('quanshu_hai')).toBe(true);
		expect(lunarBasisFromLateZi('quanshu_hai')).toBe('calendar');
		expect(lunarBasisFromLateZi('global')).toBe('calendar');
		expect(lunarBasisFromLateZi(undefined)).toBe('calendar');
		['zi_chu', 'midnight_split', 'zi_zheng'].forEach((v)=>{ expect(lunarBasisFromLateZi(v)).toBe('ziwei'); });
		expect(ziweiPageScanOptions({ lateZi: 'quanshu_hai' }).ziweiLunarBasis).toBe('calendar');
		const items = ziweiZeriCalibreItems({ lateZi: 'quanshu_hai', ziweiLunarBasis: 'calendar' });
		expect(items.map((x)=>x.key)).toEqual(['lateZi']);
		expect(items[0].value).toContain('《全书》');
	});

	test('选了这一档走本地引擎(Java 盘没有这一档)', ()=>{
		const prev = ZWEngineOptions.lateZi;
		try{
			ZWEngineOptions.lateZi = 'quanshu_hai';
			expect(ziweiNeedsLocalEngine()).toBe(true);
		}finally{
			ZWEngineOptions.lateZi = prev;
		}
	});
});

describe('晚子时 · 照《全书》· 审查补测', ()=>{
	test('🔴 跨子夜往回退:东经 100° 钟表 00:40 → 真太阳时前一日 23 点多,安星 ≡ 前一日 22 点多(亥时)', ()=>{
		const b = { ...base, lon: 100, date: '1990-05-19', time: '00:40:00' };
		const hai = calcZiwei(b, { lateZi: 'quanshu_hai', timeAlg: 0, ...GLOBAL_DEFAULT });
		expect(String(hai.nongli.birth).slice(0, 13)).toBe('1990-05-18 23');
		expect(hai.timeZi).toBe('亥');
		expect(hai.quanshuHai).toBe(true);
		const oracle = calcZiwei({ ...base, lon: 100, date: '1990-05-18', time: '23:20:00' }, { lateZi: 'global', timeAlg: 0, ...GLOBAL_DEFAULT });
		expect(oracle.timeZi).toBe('亥');   // 东经 100° 钟表 23:20 = 真太阳时 22 点多,本即亥时
		expect(placement(hai)).toBe(placement(oracle));
	});

	test('除夕 23:30 + 正月初一换年:仍在旧年、腊月最后一日、亥时', ()=>{
		const b = { ...base, date: '1990-01-26', time: '23:30:00' };
		const hai = calcZiwei(b, { lateZi: 'quanshu_hai', yearBoundary: 'lunar_1_1', ...GLOBAL_DEFAULT });
		const oracle = calcZiwei({ ...b, time: '22:30:00' }, { lateZi: 'global', yearBoundary: 'lunar_1_1', ...GLOBAL_DEFAULT });
		expect(hai.timeZi).toBe('亥');
		expect(`${hai.yearGan}${hai.yearZi}`).toBe(`${oracle.yearGan}${oracle.yearZi}`);
		expect(hai.anchorMD).toEqual(oracle.anchorMD);
		expect(placement(hai)).toBe(placement(oracle));
	});

	test('🔴 显式给「随日柱进位」也按日历日安星(不排出次日 22 点多那张不存在的盘)', ()=>{
		const viaZiwei = calcZiwei(at('23:30:00'), { lateZi: 'quanshu_hai', ziweiLunarBasis: 'ziwei', ...GLOBAL_DEFAULT });
		const plain = calcZiwei(at('23:30:00'), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT });
		expect(viaZiwei.anchorMD).toEqual(plain.anchorMD);
		expect(placement(viaZiwei)).toBe(placement(plain));
		// 口径文字不列这一项(它不起作用)
		expect(ziweiZeriCalibreItems({ lateZi: 'quanshu_hai', ziweiLunarBasis: 'ziwei' }).map((x)=>x.key)).toEqual(['lateZi']);
	});

	test('只有真落在 23 点段才挂「本盘作亥」标记(盘面提示条与快照读它)', ()=>{
		expect(calcZiwei(at('23:30:00'), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT }).quanshuHai).toBe(true);
		expect(calcZiwei(at('22:30:00'), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT }).quanshuHai).toBeUndefined();
		expect(calcZiwei(at('23:30:00'), { lateZi: 'global', ...GLOBAL_DEFAULT }).quanshuHai).toBeUndefined();
	});

	test('挂载齿轮:选照《全书》时日界 / 晚子时时柱照样显示、照样下发', ()=>{
		const { ZIWEI_TIME_FIELDS } = require('../../../utils/techniqueMountSettings/fieldAtoms');
		const after23 = ZIWEI_TIME_FIELDS.find((f)=>f.name === 'after23NewDay');
		const lateHour = ZIWEI_TIME_FIELDS.find((f)=>f.name === 'lateZiHourUseNextDay');
		[after23, lateHour].forEach((f)=>{
			expect(f.showWhen({ lateZi: 'quanshu_hai' })).toBe(true);
			expect(f.showWhen({ lateZi: 'global' })).toBe(true);
			expect(f.showWhen({ lateZi: 'zi_chu' })).toBe(false);
		});
	});
});

describe('晚子时 · 照《全书》· AI 快照', ()=>{
	const { buildZiWeiSnapshotText } = require('../main/snapshot');
	test('本盘作亥时快照写一行「安星时辰：亥时」;没作亥的盘不写', ()=>{
		const hai = calcZiwei(at('23:30:00'), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT });
		expect(buildZiWeiSnapshotText({}, { chart: hai, patterns: [] })).toContain('安星时辰：亥时');
		const plain = calcZiwei(at('22:30:00'), { lateZi: 'quanshu_hai', ...GLOBAL_DEFAULT });
		expect(buildZiWeiSnapshotText({}, { chart: plain, patterns: [] })).not.toContain('安星时辰');
	});
});

describe('本地历算盘的「农历 … X时」', ()=>{
	const { zwLunarHourZhi } = require('../ZiWeiHelper');
	const { buildZiWeiInfoData } = require('../main/snapshot');
	test('本地盘 nongli 不带时:取四柱时柱的支,不再写成光秃秃的「时」', ()=>{
		const c = calcZiwei(at('10:00:00'), { lateZi: 'zi_zheng', ...GLOBAL_DEFAULT });
		expect(c.nongli.time).toBeUndefined();
		expect(zwLunarHourZhi(c)).toBe(`${c.fourColumns.time.ganzi || c.fourColumns.time.ganZhi}`.charAt(1));
		const row = buildZiWeiInfoData(c, []).rows.find((r)=>r[0] === '农历');
		expect(row[1]).toMatch(/[子丑寅卯辰巳午未申酉戌亥]时$/);
	});
	test('后端盘照旧读 nongli.time;两样都没有就不写「时」字', ()=>{
		expect(zwLunarHourZhi({ nongli: { time: '戊戌' } })).toBe('戌');
		expect(zwLunarHourZhi({ nongli: {} })).toBe('');
		const row = buildZiWeiInfoData({ nongli: { year: '丙午', month: '十月', day: '三十' } }, []).rows.find((r)=>r[0] === '农历');
		expect(row[1]).toBe('丙午年 十月三十');
	});
});
