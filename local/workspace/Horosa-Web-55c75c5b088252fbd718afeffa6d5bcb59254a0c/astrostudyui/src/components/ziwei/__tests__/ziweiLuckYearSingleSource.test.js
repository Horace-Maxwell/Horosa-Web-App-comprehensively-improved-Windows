// 紫微运限年份单源:生年干支年基准、今天所在流年(按定年界线)、显示年算术(公元前不错位、不出 0 年)、
// 宫内流年标注分格、次日盘补齐顶层字段、改大限跨度后已选运限按命宫重派生。
import { ganzhiOfSolarYear, ganzhiYearBase } from '../../../utils/ganzhiYearBase';
import * as ZiWeiHelper from '../ZiWeiHelper';
import { buildDaxianItems, buildLiunianItems, rederiveLuckSel, emptyLuckSel, luckSelectDaxian, luckSelectLiunian } from '../ZWLuckPanel';
import { calcZiwei } from '../ZiweiCalc';

const BIRTH = { date: '1990-06-15', time: '23:30:00', zone: '+08:00', lon: '120e00', lat: '30n00', gpsLon: 120, gpsLat: 30, ad: 1, gender: 1 };

describe('干支年按天文年排(显示年输入)', ()=>{
	test('公元 4 年甲子、公元 1 年辛酉、公元前 1 年庚申、公元前 500 年辛丑', ()=>{
		expect(ganzhiOfSolarYear(4)).toBe('甲子');
		expect(ganzhiOfSolarYear(1)).toBe('辛酉');
		expect(ganzhiOfSolarYear(-1)).toBe('庚申');
		expect(ganzhiOfSolarYear(-500)).toBe('辛丑');
		expect(ganzhiOfSolarYear(2026)).toBe('丙午');
	});
	test('干支年基准:公元前年份返回同一显示年;跨公元元年取上一年不出 0 年', ()=>{
		expect(ganzhiYearBase(-500, '辛丑')).toBe(-500);
		expect(ganzhiYearBase(1, '庚申')).toBe(-1);
		expect(ganzhiYearBase(2026, '乙巳')).toBe(2025);
	});
});

describe('今天所在的流年与虚岁', ()=>{
	test('元旦到春节之间仍属上一年(正月初一换年);立春换年档在立春后即换', ()=>{
		expect(ZiWeiHelper.ziweiFlowYearOfDate(new Date(2027, 0, 20, 12), 'lunar_1_1')).toBe(2026);
		expect(ZiWeiHelper.ziweiFlowYearOfDate(new Date(2027, 2, 1, 12), 'lunar_1_1')).toBe(2027);
		// 2027 立春 2 月 4 日、春节 2 月 6 日:2 月 5 日两档不同
		expect(ZiWeiHelper.ziweiFlowYearOfDate(new Date(2027, 1, 5, 12), 'lichun')).toBe(2027);
		expect(ZiWeiHelper.ziweiFlowYearOfDate(new Date(2027, 1, 5, 12), 'lunar_1_1')).toBe(2026);
	});
	test('春节前出生者虚岁按干支年相减', ()=>{
		const chart = { birth: '1992-01-20 10:00:00', yearGan: '辛', yearZi: '未' };
		expect(ZiWeiHelper.ziweiBirthYearOf(chart)).toBe(1991);
		expect(ZiWeiHelper.ziweiNominalAgeAt(chart, 2026)).toBe(36);
	});
});

describe('流年 / 小限年份跨公元元年', ()=>{
	test('公元前 5 年出生的十年大限:流年 -5 … -1, 1 … 5,干支连续', ()=>{
		const DIZI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
		const houses = DIZI.map((z)=>({ ganzi: `甲${z}`, name: '命宫', direction: [1, 10] }));
		const chart = { birth: '-0005-03-01 10:00:00', yearGan: '丙', yearZi: '辰', houses };
		expect(ZiWeiHelper.ziweiBirthYearOf(chart)).toBe(-5);
		const items = buildLiunianItems(chart, { start: 1, end: 10, mingIndex: 0 });
		expect(items.map((x)=>x.year)).toEqual([-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]);
		expect(items[4].ganzi).toBe('庚申');   // 公元前 1 年
		expect(items[5].ganzi).toBe('辛酉');   // 公元 1 年
	});
});

describe('宫内「某年某岁」分格不截断', ()=>{
	test('四位年两格(版式不变);公元前 / 五位年整串保留;读不出不标', ()=>{
		expect(ZiWeiHelper.ziweiYearLabelCells('2026年1岁')).toEqual(['20', '26', '年', '1', '岁']);
		expect(ZiWeiHelper.ziweiYearLabelCells('-1500年12岁')).toEqual(['-1', '50', '0', '年', '12', '岁']);
		expect(ZiWeiHelper.ziweiYearLabelCells('10500年2岁')).toEqual(['10', '50', '0', '年', '2', '岁']);
		expect(ZiWeiHelper.ziweiYearLabelCells('NaN年1岁')).toBe(null);
	});
});

describe('晚子时双盘:次日盘补齐顶层字段与四柱', ()=>{
	const javaTop = {
		birth: '1990-06-15 23:30:00', gender: 1, zone: '+08:00', yearPolar: 'Positive',
		bazi: { dayGanZi: '辛巳', bazi: { year: { ganzi: '庚午' }, month: { ganzi: '壬午' }, day: { ganzi: '辛巳' }, time: { ganzi: '戊子' } } },
	};
	const day = calcZiwei(BIRTH, { lateZi: 'dual' });
	test('有次日盘', ()=>{ expect(day.dualAlt).toBeTruthy(); });
	test('次日盘带生辰 / 性别,流年从生年起算(不再按 2000 年)', ()=>{
		const alt = ZiWeiHelper.ziweiCompleteLocalChart(javaTop, day.dualAlt);
		expect(alt.birth).toBe(javaTop.birth);
		expect(alt.gender).toBe(1);
		const dx = buildDaxianItems(alt)[0];
		const ln = buildLiunianItems(alt, dx);
		expect(ln[0].year).toBe(1990 + dx.start - 1);
	});
	test('四柱取本地引擎:次日盘日柱进位,与 Java 当日四柱不同时覆盖', ()=>{
		const alt = ZiWeiHelper.ziweiCompleteLocalChart(javaTop, day.dualAlt);
		const fcDay = day.dualAlt.fourColumns.day.ganzi || day.dualAlt.fourColumns.day.ganZhi;
		expect(alt.bazi.bazi.day.ganzi).toBe(fcDay);
		expect(alt.bazi.dayGanZi).toBe(fcDay);
	});
});

describe('改大限跨度后已选运限按命宫重派生', ()=>{
	test('十年 → 局数年:同一命宫的大限换成新区间,旧区间的流年不留', ()=>{
		const ten = calcZiwei({ ...BIRTH, time: '10:30:00' }, {});
		const ju = calcZiwei({ ...BIRTH, time: '10:30:00' }, { daxianSpan: 'ju' });
		const dx = buildDaxianItems(ten)[2];
		const sel = luckSelectDaxian(ten, dx, emptyLuckSel());
		const re = rederiveLuckSel(ju, sel);
		expect(re.daxian.mingIndex).toBe(dx.mingIndex);
		const juDx = buildDaxianItems(ju).find((d)=>d.mingIndex === dx.mingIndex);
		expect([re.daxian.start, re.daxian.end]).toEqual([juDx.start, juDx.end]);
	});
	test('旧区间里选中的流年:新区间里没有这一年 → 清掉,不留在右栏', ()=>{
		const ten = calcZiwei({ ...BIRTH, time: '10:30:00' }, {});
		const ju = calcZiwei({ ...BIRTH, time: '10:30:00' }, { daxianSpan: 'ju' });
		const dx = buildDaxianItems(ten)[4];
		const ln = buildLiunianItems(ten, dx)[9];                        // 十年大限的最后一年
		const sel = luckSelectLiunian(ten, ln, luckSelectDaxian(ten, dx, emptyLuckSel()));
		expect(sel.liunian && sel.liunian.year).toBe(ln.year);
		const re = rederiveLuckSel(ju, sel);
		const newYears = buildLiunianItems(ju, re.daxian).map((l)=>l.year);
		expect(newYears).not.toContain(ln.year);                          // 前提:局数年区间短,这一年已不在同宫大限里
		expect(re.liunian).toBe(null);
	});
});

describe('马落空亡:截空 / 旬空两支(正副)都算', ()=>{
	const { detectPatterns } = require('../ziweiPatterns');
	const has = (date)=>{
		const c = calcZiwei({ ...BIRTH, date, time: '10:00:00' }, { yearBoundary: 'lunar_1_1', ziweiLunarBasis: 'calendar', tianmaBasis: 'month' });   // 两例是月马档下的同宫
		const zhiOf = (name)=>c.houses.filter((h)=>[...h.starsAssist, ...h.starsEvil, ...h.starsOthersGood, ...h.starsOthersBad].some((s)=>s.name.replace(/^副/, '') === name)).map((h)=>h.ganzi.charAt(1));
		return { hit: detectPatterns(c).some((p)=>p.name === '马落空亡'), ma: zhiOf('天马'), jie: zhiOf('截空'), xun: zhiOf('旬空') };
	};
	test('甲辰年正月:天马与截空同在申宫 → 成格', ()=>{
		const r = has('2024-02-20');
		expect(r.jie).toContain(r.ma[0]);
		expect(r.hit).toBe(true);
	});
	test('甲辰年三月:天马与旬空同在寅宫 → 成格', ()=>{
		const r = has('2024-04-20');
		expect(r.xun).toContain(r.ma[0]);
		expect(r.hit).toBe(true);
	});
});

describe('长生十二神「男顺女逆(《全书》)」档', ()=>{
	const phaseOf = (gender, dir)=>calcZiwei({ ...BIRTH, time: '10:30:00', gender }, { changshengDirection: dir });
	const ring = (c)=>c.houses.map((h)=>h.phase).join('');
	test('男命恒顺、女命恒逆,不看年干阴阳(庚午阳年:阳男顺与男顺同、阳女逆与女逆同)', ()=>{
		expect(ring(phaseOf(1, 'gender'))).toBe(ring(phaseOf(1, 'always_forward')));
		const female = phaseOf(0, 'gender');
		expect(ring(female)).not.toBe(ring(phaseOf(0, 'always_forward')));
	});
	test('阴年(辛未)男命:分阴阳档逆行,《全书》档顺行', ()=>{
		const b = { ...BIRTH, date: '1991-06-15', time: '10:30:00', gender: 1 };
		expect(ring(calcZiwei(b, { changshengDirection: 'gender' }))).toBe(ring(calcZiwei(b, { changshengDirection: 'always_forward' })));
		expect(ring(calcZiwei(b, { changshengDirection: 'gender' }))).not.toBe(ring(calcZiwei(b, { changshengDirection: 'yinyang' })));
	});
});

describe('晚子时双盘的快照说明', ()=>{
	const { buildZiWeiSnapshotText } = require('../main/snapshot');
	const params = { date: '1990-06-15', time: '23:30:00', zone: '+08:00', lon: '120e00', lat: '30n00', gender: 1, timeAlg: 0 };
	const chart = calcZiwei(BIRTH, { lateZi: 'dual' });
	test('页面存的快照写「另一张可在盘面上方切换」;无头快照(没有盘面)不这么说', ()=>{
		expect(buildZiWeiSnapshotText(params, { chart, onPage: true })).toContain('另一张可在盘面上方切换');
		const headless = buildZiWeiSnapshotText(params, { chart });
		expect(headless).toContain('另一张不在本快照里');
		expect(headless).not.toContain('盘面上方切换');
	});
});
