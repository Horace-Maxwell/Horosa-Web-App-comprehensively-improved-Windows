// 阴盘奇门·时间起局 + 阴盘隐干:与 19 个金标准实例逐宫对照(局数 / 地盘干 / 天盘干 / 九星 / 八门 / 八神 / 隐干)。
// 起局:年支序(取四柱年柱的地支,立春换年)+ 农历月 + 农历日 + 时支序,除九取余,余 0 作 9;阴阳遁只按冬至 / 夏至分。
// 隐干:常规 = 值使门带时干转到哪宫,该宫起时干、按地盘六仪三奇的宫序转;全伏吟时改为时干入中宫,按六仪三奇序阳顺阴逆飞布九宫。
import { calcDunJia, yinpanTimeJu, qijuMethodOptionsFor, qijuMethodSelectValue } from '../DunJiaCalc';
import { qijuMethodOptionPatch, applyQijuMethodPatch } from '../calc/options';
import { applyTechniqueDraftChange } from '../../../utils/techniqueMountSettings/draft';
import { normalizeQijuMethod } from '../calc/juMeta';
import { isQimenLocalRoute } from '../calc/kinqimen';
import { buildLocalBaziResult } from '../../../utils/baziLunarLocal';
import { buildLocalJieqiYearSeed } from '../../../utils/localNongliAdapter';
import GOLDEN from './fixtures/yinpanGolden.json';

const GOD_SHORT = { 值符: '符', 符: '符', 螣蛇: '蛇', 蛇: '蛇', 太阴: '阴', 阴: '阴', 六合: '六', 合: '六', 白虎: '白', 虎: '白', 玄武: '玄', 玄: '玄', 九地: '地', 地: '地', 九天: '天', 天: '天' };

function panOf(dateTime, extra, after23){
	const a23 = after23 === undefined ? 1 : after23;
	const [date, hm] = dateTime.split(' ');
	const time = `${hm}:00`;
	const local = buildLocalBaziResult({ date, time, zone: '+08:00', lon: '120e00', lat: '0n00', gpsLon: 120, gpsLat: 0, ad: 1, gender: 1, timeAlg: 1, after23NewDay: a23 });
	const nongli = { ...local.bazi.nongli, bazi: local.bazi };
	const fields = { date: { value: { format: () => date } }, time: { value: { format: () => time } }, zone: { value: '+08:00' } };
	const y = parseInt(date.slice(0, 4), 10);
	const ctx = { jieqiYearSeeds: {
		[y - 1]: buildLocalJieqiYearSeed(y - 1, '+08:00'),
		[y]: buildLocalJieqiYearSeed(y, '+08:00'),
		[y + 1]: buildLocalJieqiYearSeed(y + 1, '+08:00'),
	} };
	return calcDunJia(fields, nongli, { paiPanType: 3, qijuMethod: 'yinpan_time', anGanMode: 'yinpan_yingan', school: '转盘', timeAlg: 1, after23NewDay: a23, ...(extra || {}) }, ctx);
}

describe('阴盘·时间起局 × 19 个金标准实例逐宫', () => {
	it('夹具是 19 个完整盘例(八宫齐全)', () => {
		expect(GOLDEN).toHaveLength(19);
		GOLDEN.forEach((c) => {
			const outer = Object.keys(c.盘).filter((g) => g !== '中').sort();
			expect(outer).toEqual(['乾', '兑', '坎', '坤', '巽', '离', '艮', '震'].sort());
		});
		// 全伏吟例另给中宫隐干(时干入中)
		expect(GOLDEN.filter((c) => c.盘.中).length).toBeGreaterThanOrEqual(4);
	});
	GOLDEN.forEach((c) => {
		it(`${c.时间} = ${c.局}`, () => {
			const p = panOf(c.时间);
			const yy = c.局.charAt(0);
			const ju = '一二三四五六七八九'.charAt(Number(c.局.slice(1)) - 1);
			expect(p.juText.indexOf(`${yy}遁${ju}局`)).toBe(0);
			const got = {};
			(p.cells || []).forEach((cell) => { got[cell.isCenter ? '中' : cell.palaceName] = cell; });
			// 实例把中五寄坤的干与坤干并写成两字(如「壬丙」),两字先后并不统一(同类格子两种写法都有)→ 按字集比;
			// 盘面地盘 / 天盘单格只出本宫干(寄干另有开关)→ 本宫干须是实例两字之一
			const sameSet = (a, b) => String(a || '').split('').sort().join('') === String(b || '').split('').sort().join('');
			const inPair = (got1, want2) => (want2.length > 1 ? want2.indexOf(got1) >= 0 : got1 === want2);
			Object.keys(c.盘).forEach((gong) => {
				const want = c.盘[gong];
				const cell = got[gong];
				if(gong === '中'){
					expect({ gong, 隐干: cell.anGan }).toEqual({ gong, 隐干: want.隐干 });
					return;
				}
				const star = String(cell.tianXing || '').charAt(0);
				const row = {
					gong,
					地盘干: inPair(cell.diGan, want.地盘干) ? want.地盘干 : cell.diGan,
					天盘干: inPair(cell.tianGan, want.天盘干) ? want.天盘干 : cell.tianGan,
					星: star === '内' ? '芮' : star,   // 天芮本盘写作「天内」
					门: String(cell.door || '').charAt(0),
					神: GOD_SHORT[cell.god] || cell.god,
					隐干: sameSet(cell.anGan, want.隐干) ? want.隐干 : cell.anGan,
				};
				expect(row).toEqual({ gong, 地盘干: want.地盘干, 天盘干: want.天盘干, 星: want.星, 门: want.门, 神: want.神, 隐干: want.隐干 });
			});
		});
	});
});

describe('阴盘·时间起局 起局数与接线', () => {
	it('年支取四柱年柱(立春换年):2006-01-16 年柱乙酉(酉 10 + 腊月 12 + 十七 + 午 7 = 46 → 一局);年柱优先于农历年', () => {
		expect(yinpanTimeJu({ monthNum: 12, dayNum: 17 }, { year: '乙酉', time: '壬午' })).toEqual({ ju: 1, parts: [10, 12, 17, 7], sum: 46 });
		expect(yinpanTimeJu({ yearGZByLunar: '乙巳', monthNum: 12, dayNum: 23 }, { year: '丙午', time: '壬午' }).parts[0]).toBe(7);
	});
	it('金标准对拍:立春早于春节的几天按立春年、闰月按本月数、23 点后随日界取次日', () => {
		const lab = (dt, a23)=>panOf(dt, {}, a23).options.dingFaLabel;
		const ju = (dt, a23)=>panOf(dt, {}, a23).juText.slice(0, 4);
		// 2026-02-10 立春后、春节前:年柱丙午(午 7)+ 腊月 12 + 廿三 + 午 7 = 49 → 阳四局;2007-02-10 同理亥 12 → 54 → 阳九局
		expect(lab('2026-02-10 12:00')).toBe('阴盘·时间起局(年支 7 + 农历月 12 + 农历日 23 + 时支 7 = 49,除九余 4)');
		expect(ju('2026-02-10 12:00')).toBe('阳遁四局');
		expect(ju('2007-02-10 12:00')).toBe('阳遁九局');
		// 闰月按本月数(不论初几):2025 闰六月初八 / 廿二 → 阴九局 / 阴五局;2023 闰二月初四 / 二十 → 阳八局 / 阳六局
		expect(lab('2025-08-01 12:00')).toBe('阴盘·时间起局(年支 6 + 农历月 6 + 农历日 8 + 时支 7 = 27,除九余 0)');
		expect(ju('2025-08-01 12:00')).toBe('阴遁九局');
		expect(ju('2025-08-15 12:00')).toBe('阴遁五局');
		expect(ju('2023-03-25 12:00')).toBe('阳遁八局');
		expect(ju('2023-04-10 12:00')).toBe('阳遁六局');
		// 公开教程例:2023-04-06 20:00 农历闰二月十六,算式里月取 2(闰月按本月数)
		expect(lab('2023-04-06 20:00')).toBe('阴盘·时间起局(年支 4 + 农历月 2 + 农历日 16 + 时支 11 = 33,除九余 6)');
		// 23 点:22:30 仍是当日亥时 → 阳八局;23:30「23 点算第二天」→ 次日四月廿七子时 → 阳七局
		expect(ju('2006-05-23 22:30')).toBe('阳遁八局');
		expect(ju('2006-05-23 23:30', 1)).toBe('阳遁七局');
		// 春节早于立春的那几天:年柱仍是上一年(2023-01-28 年柱壬寅,寅 3 + 正月 1 + 初七 + 午 7 = 18 → 阳九局);有的排盘此时按农历年(卯)得阳一局
		expect(lab('2023-01-28 12:00')).toBe('阴盘·时间起局(年支 3 + 农历月 1 + 农历日 7 + 时支 7 = 18,除九余 0)');
	});
	it('余 0 作 9;取不到农历数时返回 null(退回原起局,不崩)', () => {
		expect(yinpanTimeJu({ yearGZByLunar: '甲子', monthNum: 1, dayNum: 5 }, { time: '甲子' }).ju).toBe(8);
		expect(yinpanTimeJu({ yearGZByLunar: '甲子', monthNum: 1, dayNum: 6 }, { time: '甲子' }).ju).toBe(9);
		expect(yinpanTimeJu({}, {})).toBeNull();
	});
	it('只在时家出现;年 / 月 / 日 / 刻家下拉没有,存着的值回显为各家默认', () => {
		expect(qijuMethodOptionsFor(3).map((o) => o.value)).toContain('yinpan_time');
		[0, 1, 2, 4].forEach((t) => { expect(qijuMethodOptionsFor(t).map((o) => o.value)).not.toContain('yinpan_time'); });
		expect(qijuMethodSelectValue(3, 'yinpan_time')).toBe('yinpan_time');
		expect(qijuMethodSelectValue(4, 'yinpan_time')).toBe('chaibu');
		expect(qijuMethodSelectValue(0, 'yinpan_time')).toBe('zhirun');
	});
	it('白名单 / 本地路由认得它', () => {
		expect(normalizeQijuMethod('yinpan_time')).toBe('yinpan_time');
		expect(isQimenLocalRoute({ qijuMethod: 'yinpan_time', school: '转盘', paiPanType: 3 })).toBe(true);
	});
	it('选它时一并设成阴盘排法(转盘 / 寄坤 / 白虎玄武)并换阴盘隐干;用户已自选暗干不动;换走时隐干退回', () => {
		const DEF = { school: '转盘', jiGongMode: 'kun', godsPreset: 'baihu_xuanwu' };
		expect(qijuMethodOptionPatch('qijuMethod', 'yinpan_time', { ...DEF, anGanMode: 'off' })).toEqual({ qijuMethod: 'yinpan_time', anGanMode: 'yinpan_yingan' });
		expect(qijuMethodOptionPatch('qijuMethod', 'yinpan_time', { ...DEF, anGanMode: 'tianpan_zhuan' })).toEqual({ qijuMethod: 'yinpan_time' });
		expect(qijuMethodOptionPatch('qijuMethod', 'yinpan_time', { school: '飞盘', jiGongMode: 'gen', godsPreset: 'gouchen_zhuque', anGanMode: 'off' }))
			.toEqual({ qijuMethod: 'yinpan_time', school: '转盘', jiGongMode: 'kun', godsPreset: 'baihu_xuanwu', anGanMode: 'yinpan_yingan' });
		expect(qijuMethodOptionPatch('qijuMethod', 'chaibu', { qijuMethod: 'yinpan_time', anGanMode: 'yinpan_yingan' })).toEqual({ qijuMethod: 'chaibu', anGanMode: 'off' });
		expect(qijuMethodOptionPatch('school', '飞盘', { anGanMode: 'off' })).toEqual({ school: '飞盘' });
	});
	it('定局法回显带算式;局名的元与「阴盘·报数」同例沿用节气符头元(转盘排布只看局数)', () => {
		const p = panOf('2006-05-23 19:45');
		expect(p.options.dingFaLabel).toBe('阴盘·时间起局(年支 11 + 农历月 4 + 农历日 26 + 时支 11 = 52,除九余 7)');
		expect(p.juText.indexOf('阳遁七局')).toBe(0);
		expect(p.yinYangDun).toBe('阳遁');
	});
	it('23 点后的农历年月日随日界:「23 点算第二天」取次日的农历(时支子 = 1),「24 点换日」仍取当日', () => {
		// 2006-05-23 23:30 = 丙戌年四月廿六子时;次日四月廿七
		expect(panOf('2006-05-23 23:30', {}, 0).options.dingFaLabel).toBe('阴盘·时间起局(年支 11 + 农历月 4 + 农历日 26 + 时支 1 = 42,除九余 6)');
		expect(panOf('2006-05-23 23:30', {}, 1).options.dingFaLabel).toBe('阴盘·时间起局(年支 11 + 农历月 4 + 农历日 27 + 时支 1 = 43,除九余 7)');
		// 除夕 2007-02-17 23:30 = 腊月三十子时(年柱丁亥:立春 02-04 已过);「23 点算第二天」即正月初一
		expect(panOf('2007-02-17 23:30', {}, 0).options.dingFaLabel).toBe('阴盘·时间起局(年支 12 + 农历月 12 + 农历日 30 + 时支 1 = 55,除九余 1)');
		expect(panOf('2007-02-17 23:30', {}, 0).juText.indexOf('阳遁一局')).toBe(0);
		expect(panOf('2007-02-17 23:30', {}, 1).options.dingFaLabel).toBe('阴盘·时间起局(年支 12 + 农历月 1 + 农历日 1 + 时支 1 = 15,除九余 6)');
	});
	it('后端形状的农历(无 ziwei* 键)读桥补的 dayBoundaryLunar:与本地历法(择日扫描)同一个局', () => {
		const java = { year: '二〇〇六', month: '四月', day: '廿六', monthInt: 4, dayInt: 26, yearGanZi: '丙戌', dayBoundaryLunar: { monthNum: 4, dayNum: 27, leap: false } };
		expect(yinpanTimeJu(java, { year: '丙戌', time: '壬子' })).toEqual({ ju: 7, parts: [11, 4, 27, 1], sum: 43 });
		const local = panOf('2006-05-23 23:30', {}, 1);
		expect(local.options.dingFaLabel.indexOf('= 43,')).toBeGreaterThan(0);
		// 没补到(旧缓存 / 本地历法域外)时退回后端当日数,不崩
		expect(yinpanTimeJu({ monthInt: 4, dayInt: 26, yearGZByLunar: '丙戌' }, { time: '壬子' }).sum).toBe(42);
	});
	it('取不到农历数时按拆补起局,定局法与角标照实际写', () => {
		const fields = { date: { value: { format: () => '2006-05-23' } }, time: { value: { format: () => '19:45:00' } }, zone: { value: '+08:00' } };
		const p = calcDunJia(fields, {}, { paiPanType: 3, qijuMethod: 'yinpan_time', school: '转盘', timeAlg: 1, after23NewDay: 1 }, {});
		expect(p.options.dingFaLabel).toBe('阴盘·时间起局(取不到农历数,本盘按拆补起局)');
		expect(p.options.boardTag).toContain('（拆补）');
	});
	it('整份交回的宿主(择日工作台 / 挂载齿轮)同一连带;方案载入 / 撤销还原存值不连带;别的起局下亲手选的阴盘隐干不被关掉', () => {
		const prev = { qijuMethod: 'chaibu', school: '飞盘', jiGongMode: 'gen', godsPreset: 'system', anGanMode: 'off' };
		expect(applyQijuMethodPatch(prev, { ...prev, qijuMethod: 'yinpan_time' })).toEqual({ qijuMethod: 'yinpan_time', school: '转盘', jiGongMode: 'kun', godsPreset: 'baihu_xuanwu', anGanMode: 'yinpan_yingan' });
		expect(applyQijuMethodPatch(prev, { ...prev, qijuMethod: 'yinpan_time' }, { source: 'scheme' })).toEqual({ ...prev, qijuMethod: 'yinpan_time' });
		const on = { qijuMethod: 'yinpan_time', anGanMode: 'yinpan_yingan' };
		expect(applyQijuMethodPatch(on, { ...on, qijuMethod: 'zhirun' })).toEqual({ qijuMethod: 'zhirun', anGanMode: 'off' });
		expect(qijuMethodOptionPatch('qijuMethod', 'zhirun', { qijuMethod: 'chaibu', anGanMode: 'yinpan_yingan' })).toEqual({ qijuMethod: 'zhirun' });
		const draft = applyTechniqueDraftChange('qimen', { qijuMethod: 'chaibu', school: '飞盘', anGanMode: 'off' }, 'qijuMethod', 'yinpan_time');
		expect([draft.school, draft.jiGongMode, draft.godsPreset, draft.anGanMode]).toEqual(['转盘', 'kun', 'baihu_xuanwu', 'yinpan_yingan']);
		expect(applyTechniqueDraftChange('sanshiunited', { qijuMethod: 'chaibu', anGanMode: 'dipan' }, 'qijuMethod', 'yinpan_time').anGanMode).toBe('dipan');
	});
	it('非时家选不到也算不出:存着 yinpan_time 而切到刻家时按刻家原起局', () => {
		const shi = panOf('2006-05-23 19:45');
		const ke = panOf('2006-05-23 19:45', { paiPanType: 4 });
		expect(shi.options.dingFaLabel.indexOf('阴盘·时间起局')).toBe(0);
		expect(String(ke.options.dingFaLabel || '').indexOf('阴盘·时间起局')).toBe(-1);
	});
});
