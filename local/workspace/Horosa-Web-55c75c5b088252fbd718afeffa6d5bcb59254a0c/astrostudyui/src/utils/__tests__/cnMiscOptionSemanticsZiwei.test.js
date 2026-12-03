// 紫微挂载齿轮「运限」五项(大限 / 流年 / 流月 / 流日 / 流时)档位语义证:每档进 [运限] 段的那一段,
// 干支与命宫按古法独立推得。
// 走挂载真路径:齿轮值 → mergeOptionsIntoRecord → regenerateChartTechniqueSnapshot('ziwei')
//   (buildChartZiweiParams 解析 period → buildZiweiSnapshotForParams),读 [运限] 段各「◆」头行。
// 取盘接口在测试里由本地紫微引擎按同一请求体直排(与后端同口径的交叉实现,本文件只用它给出十二宫干支与大限岁段)。
// 样本:1990-05-18 10:00 上海,男(庚午年、阳男顺行),农历四月廿四巳时。独立期望:
//   命宫 = 寅起正月顺数至生月、再从该宫起子时逆数至生时;宫干五虎遁;五行局 = 命宫干支纳音;
//   大限 = 命宫起局数岁,阳男顺行每宫十年;十二宫名自命宫逆排;
//   流年命宫 = 太岁宫(流年支);斗君 = 太岁宫起正月逆数至生月、再起子时顺数至生时;流月 m 命宫 = 斗君宫顺数 m;
//     流月干五虎遁(流年干);流日 d 命宫 = 流月命宫顺数 d,日干支按儒略日数;流时 h 命宫 = 流日命宫顺数 h,时干五鼠遁。
jest.mock('d3', ()=>({}));
jest.mock('../request', ()=>({
	__esModule: true,
	default: jest.fn(async (url, opts)=>{
		if(!/\/ziwei\/birth/.test(`${url}`)){ return null; }
		const { calcZiwei } = require('../../components/ziwei/ZiweiCalc');
		const b = JSON.parse(opts.body);
		const chart = calcZiwei({ ...b, ad: 1 }, { timeAlg: b.timeAlg, after23NewDay: b.after23NewDay, lateZiHourUseNextDay: b.lateZiHourUseNextDay });
		return { Result: { chart, patterns: [] } };
	}),
}));
import { mergeOptionsIntoRecord, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateChartTechniqueSnapshot } from '../aiAnalysisContext/regenChart';

const GAN = '甲乙丙丁戊己庚辛壬癸'.split('');
const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
const PALACES = ['命宫', '兄弟宫', '夫妻宫', '子女宫', '财帛宫', '疾厄宫', '迁移宫', '交友宫', '官禄宫', '田宅宫', '福德宫', '父母宫'];
// 纳音五行(六十甲子两两一组):金火木土金火水土金木水土火木水金火木土金火水土金木水土火木水
const NAYIN = '金火木土金火水土金木水土火木水金火木土金火水土金木水土火木水'.split('');
const JU = { 水: 2, 木: 3, 金: 4, 土: 5, 火: 6 };
const gzIndex = (gz)=>{ for(let i = 0; i < 60; i += 1){ if(GAN[i % 10] + ZHI[i % 12] === gz){ return i; } } return -1; };
const TIGER_START = { 甲: 2, 己: 2, 乙: 4, 庚: 4, 丙: 6, 辛: 6, 丁: 8, 壬: 8, 戊: 0, 癸: 0 };
const RAT_START = { 甲: 0, 己: 0, 乙: 2, 庚: 2, 丙: 4, 辛: 4, 丁: 6, 壬: 6, 戊: 8, 癸: 8 };
// 五虎遁:年干 → 某支宫(或某月建)之干;寅起
const tigerGz = (yearGan, zhiIdx)=>`${GAN[(TIGER_START[yearGan] + ((zhiIdx - 2 + 12) % 12)) % 10]}${ZHI[zhiIdx]}`;
const hourGz = (dayGan, h)=>`${GAN[(RAT_START[dayGan] + h) % 10]}${ZHI[h]}`;
function jdn(y, m, d){
	const a = Math.floor((14 - m) / 12); const yy = y + 4800 - a; const mm = m + 12 * a - 3;
	return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}
const gz60 = (i)=>`${GAN[((i % 60) + 60) % 60 % 10]}${ZHI[((i % 60) + 60) % 60 % 12]}`;

// 样本命例(独立推)
const BIRTH_YEAR_GAN = '庚'; const BIRTH_LUNAR_MONTH = 4; const BIRTH_HOUR = 5;   // 巳时
const MING = ((2 + BIRTH_LUNAR_MONTH - 1) - BIRTH_HOUR + 24) % 12;   // 寅起正月顺至生月,再逆数至生时
const MING_GZ = tigerGz(BIRTH_YEAR_GAN, MING);
const JU_NUM = JU[NAYIN[Math.floor(gzIndex(MING_GZ) / 2)]];
const nameOf = (zhiIdx)=>PALACES[((MING - zhiIdx) % 12 + 12) % 12].replace(/宫$/, '');
const headTail = (zhiIdx)=>`，命宫【${nameOf(zhiIdx)}】·对宫【${nameOf((zhiIdx + 6) % 12)}】`;
// 流年 2024 甲辰;斗君 = 太岁宫 − (生月 − 1) + 生时
const LN = 2024; const LN_GAN = '甲'; const LN_ZHI = 4;
const DOUJUN = ((LN_ZHI - (BIRTH_LUNAR_MONTH - 1) + BIRTH_HOUR) % 12 + 12) % 12;
// 2024 农历二月初一 = 公历 2024-03-10(三月初一 = 04-09,本月三十天)
const LM2_FIRST_JDN = jdn(2024, 3, 10); const LM2_DAYS = jdn(2024, 4, 9) - LM2_FIRST_JDN;

const REC = { birth: '1990-05-18 10:00:00', zone: '+08:00', lat: '31n14', lon: '121e28', gender: 1 };
const fieldOf = (name)=>getTechniqueSettingsSchema('ziwei').fields.find((f)=>f.name === name);
async function heads(gear){
	const merged = mergeOptionsIntoRecord(REC, 'ziwei', gear);
	const txt = `${await regenerateChartTechniqueSnapshot(merged, 'ziwei')}`;
	const lines = txt.split('\n');
	const i = lines.indexOf('[运限]');
	if(i < 0){ return []; }
	const out = [];
	for(let k = i + 1; k < lines.length && lines[k] !== ''; k += 1){ if(lines[k].indexOf('◆ ') === 0){ out.push(lines[k]); } }
	return out;
}

describe('紫微运限:档位表 = 标签所写的值域;样本命例自检', ()=>{
	test('大限 0–11 / 流月 1–12 / 流日 1–30(农历月没有三十一)/ 流时 0–11 档值连续', ()=>{
		expect(fieldOf('daxianSel').options.map((o)=>o.value)).toEqual(Array.from({ length: 12 }, (_, i)=>i));
		expect(fieldOf('liuyueSel').options.map((o)=>o.value)).toEqual(Array.from({ length: 12 }, (_, i)=>i + 1));
		expect(fieldOf('liuriSel').options.map((o)=>o.value)).toEqual(Array.from({ length: 30 }, (_, i)=>i + 1));
		expect(fieldOf('liushiSel').options.map((o)=>o.value)).toEqual(Array.from({ length: 12 }, (_, i)=>i));
		// 判别:样本命宫在子、戊子霹雳火 → 火六局;二〇二四年斗君在午;农历二月三十天
		expect([ZHI[MING], MING_GZ, JU_NUM, ZHI[DOUJUN], LM2_DAYS]).toEqual(['子', '戊子', 6, '午', 30]);
	});
});

describe('紫微运限逐档:段头干支 / 岁段 / 命宫 = 古法独立推得', ()=>{
	test('紫微大限逐档:宫位序 i = 该宫大限,岁段按局数与阳男顺行', async ()=>{
		const bad = [];
		const base = await heads({ daxianSel: [0] });
		expect(base.length).toBe(1);
		for(let i = 0; i < 12; i += 1){
			const h = await heads({ daxianSel: [i] });
			// 本样本盘十二宫自子起排(宫位序 i 即地支序 i):段头的宫干支要按地支序 i 五虎遁出才对得上,这一点随断言一并核
			const steps = (i - MING + 12) % 12;
			const start = JU_NUM + 10 * steps;
			const want = `◆ 大限：${tigerGz(BIRTH_YEAR_GAN, i)}（${start}~${start + 9}岁）${headTail(i)}`;
			if(h[0] !== want){ bad.push(`${i}: ${h[0]} ≠ ${want}`); }
		}
		expect(bad).toEqual([]);
	});
	test('紫微大限「第 N 个(按起运岁序)」逐档:第 N 个 = 起运那一限顺数 N−1 宫(阳男顺行),岁段 = 局数 + 10(N−1)', async ()=>{
		expect(fieldOf('daxianOrd').options.map((o)=>[o.value, o.label])).toEqual(Array.from({ length: 12 }, (_, i)=>[i + 1, `第 ${i + 1} 个大限`]));
		const bad = [];
		for(let n = 1; n <= 12; n += 1){
			const h = await heads({ daxianOrd: [n] });
			const palace = (MING + n - 1) % 12;
			const start = JU_NUM + 10 * (n - 1);
			const want = `◆ 大限：${tigerGz(BIRTH_YEAR_GAN, palace)}（${start}~${start + 9}岁）${headTail(palace)}`;
			if(h[0] !== want){ bad.push(`${n}: ${h[0]} ≠ ${want}`); }
		}
		expect(bad).toEqual([]);
		// 多选按岁序排;与旧版宫位序同一限的只出一段
		const two = await heads({ daxianOrd: [3, 1] });
		expect(two.map((l)=>l.match(/（(\d+)~/)[1])).toEqual([`${JU_NUM}`, `${JU_NUM + 20}`]);
		const mixed = await heads({ daxianOrd: [1], daxianSel: [MING] });
		expect(mixed.length).toBe(1);
	});
	test('旧版「宫位序」一项只在存档里有值时才出(新存档只看「第 N 个」)', ()=>{
		const { isMountFieldVisible } = require('../techniqueMountSettings');
		const schema = getTechniqueSettingsSchema('ziwei');
		expect(isMountFieldVisible(fieldOf('daxianSel'), {}, schema)).toBe(false);
		expect(isMountFieldVisible(fieldOf('daxianSel'), { daxianSel: [3] }, schema)).toBe(true);
		expect(isMountFieldVisible(fieldOf('daxianOrd'), {}, schema)).toBe(true);
	});
	test('紫微流年:逗号分隔公历年各出一段,命宫 = 太岁宫', async ()=>{
		const h = await heads({ liunianSel: '2024,2026' });
		expect(h[0]).toBe(`◆ 流年小限：甲辰（2024年）${headTail(4)}`);
		expect(h[1]).toBe(`◆ 流年小限：丙午（2026年）${headTail(6)}`);
	});
	test('紫微流月逐档:农历 m 月,命宫 = 斗君宫顺数,月干五虎遁', async ()=>{
		const bad = [];
		for(let m = 1; m <= 12; m += 1){
			const h = (await heads({ liunianSel: `${LN}`, liuyueSel: [m] })).filter((l)=>l.indexOf('◆ 流月：') === 0);
			const want = `◆ 流月：${tigerGz(LN_GAN, (2 + m - 1) % 12)}（${LN}年${m}月）${headTail((DOUJUN + m - 1) % 12)}`;
			if(h[0] !== want){ bad.push(`${m}: ${h[0]} ≠ ${want}`); }
		}
		expect(bad).toEqual([]);
	});
	test('紫微流日逐档:锚定首个上层(2024 年二月),农历 d 日,命宫 = 流月命宫顺数', async ()=>{
		const bad = [];
		const lm2Ming = (DOUJUN + 1) % 12;
		for(let d = 1; d <= LM2_DAYS; d += 1){
			const h = (await heads({ liunianSel: `${LN}`, liuyueSel: [2], liuriSel: [d] })).filter((l)=>l.indexOf('◆ 流日：') === 0);
			const want = `◆ 流日：${gz60(LM2_FIRST_JDN + d - 1 + 49)}（${LN}年2月${d}日）${headTail((lm2Ming + d - 1) % 12)}`;
			if(h[0] !== want){ bad.push(`${d}: ${h[0]} ≠ ${want}`); }
		}
		expect(bad).toEqual([]);
	});
	test('紫微流时逐档:锚定首流日(二月初一),时辰序 h 子起,时干五鼠遁', async ()=>{
		const bad = [];
		const dayGz = gz60(LM2_FIRST_JDN + 49);
		const lr1Ming = (DOUJUN + 1) % 12;
		for(let h = 0; h <= 11; h += 1){
			const hs = (await heads({ liunianSel: `${LN}`, liuyueSel: [2], liuriSel: [1], liushiSel: [h] })).filter((l)=>l.indexOf('◆ 流时：') === 0);
			const want = `◆ 流时：${hourGz(dayGz.charAt(0), h)}（${LN}年2月1日）${headTail((lr1Ming + h) % 12)}`;
			if(hs[0] !== want){ bad.push(`${h}: ${hs[0]} ≠ ${want}`); }
		}
		expect(bad).toEqual([]);
	});
	test('流日三十:大月(二〇二四年二月,三十天)照出;小月(同年三月,二十九天)不出,标签照此写明', async ()=>{
		const big = (await heads({ liunianSel: `${LN}`, liuyueSel: [2], liuriSel: [30] })).filter((l)=>l.indexOf('◆ 流日：') === 0);
		const small = (await heads({ liunianSel: `${LN}`, liuyueSel: [3], liuriSel: [30] })).filter((l)=>l.indexOf('◆ 流日：') === 0);
		const small29 = (await heads({ liunianSel: `${LN}`, liuyueSel: [3], liuriSel: [29] })).filter((l)=>l.indexOf('◆ 流日：') === 0);
		expect([big.length, small.length, small29.length]).toEqual([1, 0, 1]);
		expect(fieldOf('liuriSel').label).toContain('小月则三十不出');
	});
});
