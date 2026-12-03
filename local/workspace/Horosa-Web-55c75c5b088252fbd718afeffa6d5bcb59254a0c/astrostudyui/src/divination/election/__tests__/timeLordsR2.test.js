// R2 时主扩展金标:JDN/分数年龄/月限日限/法达子期与夜序两制/ZR L2·解结·峰期·摩羯27/回归常数/合参段接线。
import {
	gregorianJdn, jdnOfYmd, fractionalAge, profectionMD,
	FIRDARIA_DAY, FIRDARIA_NIGHT, FIRDARIA_NIGHT_NODES_END, firdariaSubAt, firdariaAt, firdariaSeq,
	ZR_YEARS, zrL2At, zrYearsAt, zrYearsToAge, SOLAR_RETURN_DAYS, LUNAR_RETURN_DAYS,
} from '../../engine/timeLords';
import { ELECTION_PARAM_SPEC } from '../electionParams';
import { runElection } from '../electionEngine';
import { buildFacts } from '../../engine/chartFacts';
import { buildMockResult } from './electionFixture';

describe('历日与年龄', () => {
	it('JDN 锚:2000-01-01=2451545;跨年差正确', () => {
		expect(gregorianJdn(2000, 1, 1)).toBe(2451545);
		expect(jdnOfYmd('2025-03-15') - jdnOfYmd('2024-03-15')).toBe(365);
		expect(fractionalAge('2000-01-01', '2000-01-01')).toBe(0);
		expect(Math.abs(fractionalAge('2000-01-01', '2010-01-01') - 10)).toBeLessThan(0.01);
		expect(fractionalAge('2010-01-01', '2000-01-01')).toBeNull();
	});
});

describe('月限/日限', () => {
	it('生日当天:年=月=日限同宫;+61 天月限进 2 宫;+5 天日限进 2 宫', () => {
		const d0 = profectionMD('2000-03-15', '2024-03-15');   // 24 岁 → 年限 1 宫
		expect(d0.annual).toBe(1);
		expect(d0.monthly).toBe(1);
		expect(d0.daily).toBe(1);
		const d61 = profectionMD('2000-03-15', '2024-05-15');   // 61 天 → 2 个月 → 月限 3 宫
		expect(d61.monthsSinceBirthday).toBe(2);
		expect(d61.monthly).toBe(3);
		const d5 = profectionMD('2000-03-15', '2024-03-20');    // 5 天 → 月限 1 宫内第 3 个 2.5 日 → 日限 3 宫
		expect(d5.monthly).toBe(1);
		expect(d5.daily).toBe(3);
	});
});

describe('法达子期与夜序两制', () => {
	it('昼盘 5 岁:日大运(10y)第 4 子运=月亮(子长 10/7);序循迦勒底环', () => {
		const r = firdariaSubAt(5, true);
		expect(r.major.lord).toBe('sun');
		expect(r.sub.idx).toBe(4);          // 5 / (10/7) = 3.5 → 第 4 段
		expect(r.sub.lord).toBe('moon');    // 日→金→水→月
		expect(Math.abs(r.sub.years - 10 / 7)).toBeLessThan(1e-9);
	});
	it('夜序两制在 39 岁后分道:现行制(交点承火星后)39 岁=北交期;缀末制=太阳期', () => {
		const a = firdariaSubAt(39.5, false, 'nodes_after_mars');
		const b = firdariaSubAt(39.5, false, 'nodes_end');
		expect(a.major.lord).toBe('north_node');
		expect(a.sub).toBeNull();           // 交点期不分子期
		expect(b.major.lord).toBe('sun');
		expect(b.sub).toBeTruthy();
		// 两制总长皆 75
		const sum = (seq) => seq.reduce((s, x) => s + x[1], 0);
		expect(sum(FIRDARIA_DAY)).toBe(75);
		expect(sum(FIRDARIA_NIGHT)).toBe(75);
		expect(sum(FIRDARIA_NIGHT_NODES_END)).toBe(75);
	});
	// 缺省夜序 = 二交点缀于七曜之末(原序);「交点承火星后」保留为拉丁传本变体;昼盘恒同一表。
	//   修前:未传夜序 ⇒ 承火星后(39.5 岁夜盘=北交期);且 firdariaAt(大运)恒承火星后、firdariaSubAt(子运)随开关 → 同盘两序(红)。
	it('缺省(未传夜序)= 交点缀末:夜盘 39.5 岁大运=太阳;大运与子运同一序表;昼盘不受夜序影响;spec 缺省 nodes_end', () => {
		expect(firdariaSubAt(39.5, false).major.lord).toBe('sun');
		expect(firdariaAt(39.5, false).lord).toBe('sun');
		expect(firdariaAt(39.5, false, 'nodes_end').lord).toBe('sun');
		expect(firdariaAt(39.5, false, 'nodes_after_mars').lord).toBe('north_node');
		// 大运 / 子运同序:两制各自大运主 === 子运返回的 major.lord
		['nodes_end', 'nodes_after_mars', undefined].forEach((no)=>{
			[0, 20, 39.5, 60, 72].forEach((age)=>{
				expect(firdariaAt(age, false, no).lord).toBe(firdariaSubAt(age, false, no).major.lord);
			});
		});
		// 昼盘:两制同表
		expect(firdariaSeq(true, 'nodes_after_mars')).toBe(FIRDARIA_DAY);
		expect(firdariaSeq(true, 'nodes_end')).toBe(FIRDARIA_DAY);
		expect(firdariaSeq(false)).toBe(FIRDARIA_NIGHT_NODES_END);
		expect(firdariaSeq(false, 'nodes_after_mars')).toBe(FIRDARIA_NIGHT);
		// 原序:夜盘 月→土→木→火→日→金→水→北交→南交
		expect(FIRDARIA_NIGHT_NODES_END.map((x)=>x[0])).toEqual(['moon', 'saturn', 'jupiter', 'mars', 'sun', 'venus', 'mercury', 'north_node', 'south_node']);
		const spec = ELECTION_PARAM_SPEC.find((x)=>x.key === 'firdariaNightOrder');
		expect(spec.default).toBe('nodes_end');
		expect(spec.options.map((o)=>o.value)).toEqual(['nodes_end', 'nodes_after_mars']);
	});
});

describe('ZR L2/解结/峰期(摩羯27·水瓶30)', () => {
	it('小年表:摩羯 27 为全表唯一削减;水瓶 30', () => {
		expect(ZR_YEARS.capricorn).toBe(27);
		expect(ZR_YEARS.aquarius).toBe(30);
	});
	it('自白羊 L1(15y):首 L2=白羊 15 月;L1 内 L2 依次推进;峰期=距释放点 0/4/7/10 位', () => {
		const z0 = zrL2At('aries', 0.5);   // 6 个月 → L2 仍白羊(0–15月)
		expect(z0.l1.sign).toBe('aries');
		expect(z0.l2.sign).toBe('aries');
		expect(z0.l2Peak).toBe(true);      // 本座=角
		const z2 = zrL2At('aries', 1.5);   // 18 月 → 白羊15月后入金牛(15–23月)
		expect(z2.l2.sign).toBe('taurus');
		expect(z2.l2Peak).toBe(false);
		expect(z2.loosedBond).toBe(false);
	});
	it('二级期边界按整日:自白羊释放第 5640 日(= 金牛 L1 起 + 8 个 30 日)正是双子 L2 起点 —— 不因 (日/360−起)×12 差一个浮点末位落回金牛', () => {
		const z = zrL2At('aries', 5640 / 360);
		expect([z.l1.sign, z.l2.sign, z.l2.fromMonths]).toEqual(['taurus', 'gemini', 8]);
		expect(zrL2At('aries', 5639 / 360).l2.sign).toBe('taurus');   // 前一日仍在金牛
		// 全表扫:每个 L1 内每个二级期起点(整 30 日)都落在新子期
		Object.keys(ZR_YEARS).forEach((st)=>{
			let from = 0; let z1 = zrL2At(st, 0);
			for(let i = 0; i < 6; i++){
				z1 = zrL2At(st, from + 1e-6);
				let prev = z1.l2.sign; let acc = z1.l2.toMonths;
				while(acc < (z1.l1.to - z1.l1.from) * 12){
					const at = zrL2At(st, (from * 360 + 30 * acc) / 360);
					expect(`${st}/${z1.l1.sign}@${acc}:${at.l2.fromMonths}`).toBe(`${st}/${z1.l1.sign}@${acc}:${acc}`);
					prev = at.l2.sign; acc = at.l2.toMonths;
				}
				expect(prev).toBeTruthy();
				from = z1.l1.to;
			}
		});
	});
	it('子期在 L1 期满处截断:白羊 L1 180 月,水瓶 L2 自第 169 月起本该 30 月,止于第 180 月并标 truncated', () => {
		const z = zrL2At('aries', 175 / 12);
		expect([z.l2.sign, z.l2.fromMonths, z.l2.toMonths, z.l2.truncated]).toEqual(['aquarius', 169, 180, true]);
		expect(zrL2At('aries', 0.5).l2.truncated).toBe(false);
	});
	it('解结:巨蟹 L1 长 25 年=300 月 > 全轮 211 月 → 跑满一周跳对座摩羯', () => {
		// 全轮月数 = Σ ZR_YEARS = 211;巨蟹起,acc 到 211 月时将回巨蟹 → 跳摩羯
		const z = zrL2At('cancer', (211 + 1) / 12);   // 第 212 个月
		expect(z.l1.sign).toBe('cancer');
		expect(z.loosedBond).toBe(true);
		expect(z.l2.sign).toBe('capricorn');
	});
	it('解结每级只跳一次:摩羯 L1 27 年=324 月,211 月跳巨蟹、巨蟹→射手 99 月后照序回摩羯本座(不再跳)', () => {
		const z = zrL2At('capricorn', (211 + 99 + 0.5) / 12);
		expect(z.l1.sign).toBe('capricorn');
		expect(z.loosedBond).toBe(true);
		expect(z.l2.sign).toBe('capricorn');
		const zq = zrL2At('aquarius', (211 + 101 + 0.5) / 12);   // 水瓶 30 年:211 月跳狮子,狮子→摩羯 101 月后回水瓶
		expect(zq.l2.sign).toBe('aquarius');
	});
	it('从精神点释放时峰期按福点量:精神点狮子 / 福点白羊,L2 狮子距福点第 5 座 → 非峰;不给参照时按释放点自身 → 峰', () => {
		const z = zrL2At('leo', 0.5, 'aries');
		expect(z.l2.sign).toBe('leo');
		expect(z.l2Peak).toBe(false);
		expect(z.l1Peak).toBe(false);
		const zSelf = zrL2At('leo', 0.5);
		expect(zSelf.l2Peak).toBe(true);
		const zCancer = zrL2At('leo', 19 + 0.5, 'aries');   // 狮子 L1 19 年后入处女 L1;处女距白羊第 6 座
		expect(zCancer.l1.sign).toBe('virgo');
		expect(zCancer.l1Peak).toBe(false);
		expect(zrL2At('capricorn', 0.5, 'aries').l2Peak).toBe(true);   // 摩羯距白羊第 10 座 = 角
	});
	it('释放年 = 360 日(与后端 zreleasing / 黄道星释页同一口径):福点巨蟹、2000-01-01 生,2040-01-01(40 周岁)→ L1 狮子、L2 巨蟹', () => {
		// 按定义另算:14610 日 ÷ 360 = 40.583 释放年;巨蟹 L1 25 年后入狮子,狮子内第 (40.583−25)×12 = 187 个月,
		// 狮子起逐座累计 19/39/47/62/74/101/131/143/158/166/186 → 第 187 月入巨蟹。按回归年(40.0)算会落双子 —— 此前的错法
		expect(zrYearsAt('2000-01-01', '2040-01-01')).toBeCloseTo(14610 / 360, 9);
		const z = zrL2At('cancer', zrYearsAt('2000-01-01', '2040-01-01'));
		expect(z.l1.sign).toBe('leo');
		expect(z.l2.sign).toBe('cancer');
		expect(zrL2At('cancer', 40.0).l2.sign).toBe('gemini');   // 对照:回归年口径落在别的期
		expect(zrYearsToAge(25)).toBeCloseTo(25 * 360 / 365.2425, 9);
	});
	it('回归常数:日返 365.25/月返 27.32(恒星月,非 29.5)', () => {
		expect(SOLAR_RETURN_DAYS).toBe(365.25);
		expect(Math.abs(LUNAR_RETURN_DAYS - 27.3217)).toBeLessThan(0.001);
	});
});

describe('合参段接线', () => {
	it('本命合参含月限/法达子运/ZR L2 新行且全部落 timelord 组;过运行不落', () => {
		const natal = buildMockResult();
		natal.params = { ...natal.params, date: '2000-03-15' };   // 25 岁本命
		const j = runElection(buildMockResult(), 'marriage', buildFacts(natal));
		const texts = j.natal.notes.map((n) => n.text).join('|');
		expect(texts).toContain('月限');
		expect(texts).toContain('法达子运');
		expect(texts).toContain('ZR 自福点 L2');
		const tl = j.natal.notes.filter((n) => n.kind === 'timelord');
		expect(tl.length).toBeGreaterThanOrEqual(6);
		expect(j.natal.notes.some((n) => n.kind === 'transit')).toBe(true);
	});
	it('ZR 释放点口径切精神点:文案随切;夜序制经 electionParams 透传', () => {
		const natal = buildMockResult();
		natal.params = { ...natal.params, date: '2000-03-15' };
		const j = runElection(buildMockResult(), 'marriage', buildFacts(natal), null, { electionParams: { zrLot: 'spirit' } });
		expect(j.natal.notes.map((n) => n.text).join('|')).toContain('ZR 自精神点 L2');
	});
});
