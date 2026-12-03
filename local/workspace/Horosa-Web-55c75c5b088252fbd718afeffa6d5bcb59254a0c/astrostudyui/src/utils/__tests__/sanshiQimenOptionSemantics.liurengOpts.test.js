// 六壬挂载齿轮(六壬 / 三式合一六壬子组)「换将 / 分昼夜 / 十二长生」的语义证据。
// 换将:中气过宫 = 太阳所在黄道宫取将;节气换将 = 提前半月(太阳黄经 +15° 取宫);日躔 = 恒星黄道(减岁差,本世纪约 24°)取宫。
// 分昼夜:晨昏 = 日出日落(星历昼夜);卯酉 = 卯至申六时为昼;寅申 = 寅至未六时为昼 —— 昼用昼贵、夜用夜贵。
// 十二长生:木长生亥、火长生寅、金长生巳、水土长生申,顺行 沐浴 冠带 临官 帝旺 衰 病 死 墓 绝 胎 养;自动 = 日干五行。
// 期望在本文件另算;链路:齿轮覆盖 → mergeOptionsIntoPayload → regenerateCaseTechniqueSnapshot('liureng')(六壬)/
// regenerateSanshiUnifiedSnapshot(三式合一)→ /liureng/gods(换成固定四柱与太阳)→ 快照里的天地盘 / 贵神 / 十二长生表。
jest.mock('../request', () => ({ __esModule: true, default: jest.fn(async (url)=>{
	if(`${url}`.indexOf('/liureng/gods') >= 0){ return { Result: { liureng: JSON.parse(JSON.stringify(global.__g11Lr)) } }; }
	return { Result: null };
}) }));

const TMS = require('../techniqueMountSettings');
const { regenerateCaseTechniqueSnapshot } = require('../aiAnalysisContext/regenCase');
const { regenerateSanshiUnifiedSnapshot } = require('../aiAnalysisContext/regenDivination');
const LRConst = require('../../components/liureng/LRConst');

const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const SIGN_ZHI = ['戌', '酉', '申', '未', '午', '巳', '辰', '卯', '寅', '丑', '子', '亥'];   // 白羊戌 … 双鱼亥(太阳过宫之将)
const signZhiOf = (lon)=>SIGN_ZHI[Math.floor((((lon % 360) + 360) % 360) / 30)];
const PLACE = { zone: '+08:00', lat: '39n54', lon: '116e23', gpsLat: 39.9, gpsLon: 116.4, gender: 1 };
const DAY = '戊戌';
const fixture = (time, isDiurnal, sunLon)=>({
	nongli: { time, dayGanZi: DAY, monthGanZi: '己亥', yearGanZi: '丙午', yearJieqi: '丙午', jieqi: '立冬', birth: '2026-11-20' },
	objects: [{ id: 'Sun', sign: SIGNS[Math.floor(sunLon / 30)], lon: sunLon }], isDiurnal,
});
const tableAfter = (text, head)=>{
	const t = `${text || ''}`; const i = t.indexOf(head);
	if(i < 0){ return {}; }
	const rest = t.slice(i + head.length).split('\n');
	const rows = {};
	for(let k = 1; k < rest.length; k += 1){
		const l = rest[k];
		if(/^(\[|■)/.test(l)){ break; }
		const m = l.match(/^\| \d+ \| (.) \| (.) \| ([^|]+) \|/);
		if(m){ rows[m[1]] = { tian: m[2], god: m[3].trim() }; }
	}
	return rows;
};
// 两处挂载:六壬(齿轮落 payload 顶层)/ 三式合一(落 payload.options,六壬子组锁正时正将)
const SITES = [
	{ tech: 'liureng', head: '[十二地盘/十二天盘/十二贵神对应]', run: async (rec, gear, stored)=>{
		const merged = TMS.mergeOptionsIntoPayload({ ...(stored || {}) }, 'liureng', gear);
		Object.keys(gear).forEach((k)=>expect(`liureng.${k}=${merged[k]}`).toBe(`liureng.${k}=${gear[k]}`));
		return regenerateCaseTechniqueSnapshot(rec, 'liureng', merged);
	} },
	{ tech: 'sanshiunited', head: '■ 十二地盘/十二天盘/十二贵神对应', run: async (rec, gear, stored)=>{
		const merged = TMS.mergeOptionsIntoPayload({ options: { timeAlg: 1, ...(stored || {}) } }, 'sanshiunited', gear);
		Object.keys(gear).forEach((k)=>expect(`sanshiunited.${k}=${merged.options[k]}`).toBe(`sanshiunited.${k}=${gear[k]}`));
		return regenerateSanshiUnifiedSnapshot(rec, merged);
	} },
];

beforeEach(()=>{ window.localStorage.clear(); });

describe('六壬挂载齿轮 · 换将 / 分昼夜', ()=>{
	test('六壬齿轮语义·换将 中气过宫 / 节气换将 / 日躔:正时正将下占时支上所临之将 = 按三法另取的月将', async ()=>{
		// 太阳黄经 232°(天蝎 2°):中气 → 天蝎卯将;节气 → 247° 人马寅将;日躔 → 232° − 岁差(23.5°~25° 皆)落天秤辰将
		const LON = 232;
		global.__g11Lr = fixture('己未', true, LON);
		const WANT = { zhongqi: signZhiOf(LON), jieqi: signZhiOf(LON + 15), richan: signZhiOf(LON - 24.2) };
		expect([signZhiOf(LON - 23.5), signZhiOf(LON - 25)]).toEqual([WANT.richan, WANT.richan]);
		expect(new Set(Object.values(WANT)).size).toBe(3);
		const rec = { cid: 'g11-lr2', name: 'QA', ...PLACE, divTime: '2026-11-20 14:30:00' };
		for(const site of SITES){
			for(const v of ['zhongqi', 'jieqi', 'richan']){
				const text = await site.run(rec, { yueJiangMethod: v }, { yueJiangMethod: v === 'zhongqi' ? 'jieqi' : 'zhongqi' });
				const rows = tableAfter(text, site.head);
				expect(Object.keys(rows).length).toBe(12);
				expect(`${site.tech}.${v}:${rows['未'].tian}`).toBe(`${site.tech}.${v}:${WANT[v]}`);
			}
		}
	});
	test('六壬齿轮语义·分昼夜 晨昏 / 卯酉 / 寅申:按所判昼夜取昼贵或夜贵,贵人临其支', async ()=>{
		// 星占法贵人(缺省):戊日昼贵午、夜贵寅。卯时 06:30 日未出(星历夜)· 申时 15:30 日在天(星历昼)
		const gui = { day: LRConst.DayGui[DAY[0]], night: LRConst.NightGui[DAY[0]] };
		expect(gui).toEqual({ day: '午', night: '寅' });
		// 两个窗口的四条边界两侧都放一张盘(卯酉:寅夜 | 卯昼 … 申昼 | 酉夜;寅申:丑夜 | 寅昼 … 未昼 | 申夜),
		// 窗口错一位(卯至酉 / 辰至申 / 丑至未 / 寅至申 …)或恒取昼贵都会在某一张上取错贵人。
		// 夏至前后的四张(太阳双子):酉时 17:30 日未落(星历昼)、寅时 04:30 日未出(星历夜)—— 晨昏在酉时与卯酉档分开。
		const CASES = [
			{ at: '2026-11-20 06:30:00', time: '乙卯', diurnal: false, sun: 238, want: { chenhun: 'night', maoyou: 'day', yinshen: 'day' } },
			{ at: '2026-11-20 15:30:00', time: '庚申', diurnal: true, sun: 238, want: { chenhun: 'day', maoyou: 'day', yinshen: 'night' } },
			{ at: '2026-06-20 17:30:00', time: '辛酉', diurnal: true, sun: 88, want: { chenhun: 'day', maoyou: 'night', yinshen: 'night' } },
			{ at: '2026-06-20 04:30:00', time: '甲寅', diurnal: false, sun: 88, want: { chenhun: 'night', maoyou: 'night', yinshen: 'day' } },
			{ at: '2026-06-20 13:30:00', time: '己未', diurnal: true, sun: 88, want: { chenhun: 'day', maoyou: 'day', yinshen: 'day' } },
			{ at: '2026-06-20 01:30:00', time: '癸丑', diurnal: false, sun: 88, want: { chenhun: 'night', maoyou: 'night', yinshen: 'night' } },
		];
		// 期望按定义另算:卯酉 = 卯至申六时为昼,寅申 = 寅至未六时为昼(与上面 want 逐格相同,防手写表抄错)
		const inWin = (z, from)=>((ZHI.indexOf(z) - ZHI.indexOf(from) + 12) % 12) < 6;
		CASES.forEach((c)=>expect([c.time, inWin(c.time[1], '卯') ? 'day' : 'night', inWin(c.time[1], '寅') ? 'day' : 'night']).toEqual([c.time, c.want.maoyou, c.want.yinshen]));
		for(const site of SITES){
			for(const c of CASES){
				global.__g11Lr = fixture(c.time, c.diurnal, c.sun);
				const rec = { cid: `g11-lr3-${c.time}`, name: 'QA', ...PLACE, divTime: c.at };
				for(const v of ['chenhun', 'maoyou', 'yinshen']){
					const text = await site.run(rec, { fenZhouYe: v }, { fenZhouYe: v === 'chenhun' ? 'maoyou' : 'chenhun' });
					const rows = tableAfter(text, site.head);
					const guiRow = Object.keys(rows).find((z)=>rows[z].god === '贵人');
					expect(`${site.tech}.${v}@${c.time}:${rows[guiRow].tian}`).toBe(`${site.tech}.${v}@${c.time}:${gui[c.want[v]]}`);
				}
			}
		}
	});
});

describe('六壬挂载齿轮 · 十二长生', ()=>{
	test('六壬齿轮语义·十二长生 自动 / 土 / 金 / 水 / 木 / 火:长生起支按五行,顺行十二位;自动 = 日干五行', async ()=>{
		const START = { 木: '亥', 火: '寅', 金: '巳', 水: '申', 土: '申' };
		const PHASE = ['长生', '沐浴', '冠带', '临官', '帝旺', '衰', '病', '死', '墓', '绝', '胎', '养'];
		global.__g11Lr = fixture('己未', true, 238);
		const rec = { cid: 'g11-lr4', name: 'QA', ...PLACE, divTime: '2026-11-20 14:30:00' };
		const field = TMS.getTechniqueSettingsSchema('liureng').fields.find((f)=>f.name === 'wuxing');
		expect(field.options.map((o)=>o.value)).toEqual(['auto', '土', '金', '水', '木', '火', 'auto_gan', '甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸']);
		// 十干长生(《三命通会》卷二):阳干顺、阴干逆;戊随丙生寅、己随丁生酉
		const GAN_START = { 甲: '亥', 乙: '午', 丙: '寅', 丁: '酉', 戊: '寅', 己: '酉', 庚: '巳', 辛: '子', 壬: '申', 癸: '卯' };
		const GANS = '甲乙丙丁戊己庚辛壬癸';
		for(const o of field.options){
			const gan = o.value === 'auto_gan' ? '戊' : (GAN_START[o.value] ? o.value : '');   // 戊日
			if(gan){
				const merged = TMS.mergeOptionsIntoPayload({ wuxing: '木' }, 'liureng', { wuxing: o.value });
				expect(merged.wuxing).toBe(o.value);
				const text = await regenerateCaseTechniqueSnapshot(rec, 'liureng', merged);
				const step = GANS.indexOf(gan) % 2 === 0 ? 1 : 11;
				expect(text).toContain(`十二长生：十干·${gan}（${step === 1 ? '阳顺' : '阴逆'}）`);
				const sec = `${text}`.split('[十二长生]')[1] || '';
				const got = {};
				sec.split('\n').forEach((l)=>{ const m = l.match(/^\| (长生|沐浴|冠带|临官|帝旺|衰|病|死|墓|绝|胎|养) \| (.) \|/); if(m){ got[m[1]] = m[2]; } });
				PHASE.forEach((ph, i)=>expect(`${o.value}:${ph}=${got[ph]}`).toBe(`${o.value}:${ph}=${ZHI[(ZHI.indexOf(GAN_START[gan]) + step * i) % 12]}`));
				continue;
			}
			const merged = TMS.mergeOptionsIntoPayload({ wuxing: o.value === '木' ? '火' : '木' }, 'liureng', { wuxing: o.value });
			expect(merged.wuxing).toBe(o.value);
			const text = await regenerateCaseTechniqueSnapshot(rec, 'liureng', merged);
			const elem = o.value === 'auto' ? '土' : o.value;   // 戊日 → 土
			if(o.value !== 'auto'){ expect(o.label).toContain(o.value); }
			expect(text).toContain(`十二长生五行：${elem}`);
			const sec = `${text}`.split('[十二长生]')[1] || '';
			const got = {};
			sec.split('\n').forEach((l)=>{ const m = l.match(/^\| (长生|沐浴|冠带|临官|帝旺|衰|病|死|墓|绝|胎|养) \| (.) \|/); if(m){ got[m[1]] = m[2]; } });
			PHASE.forEach((ph, i)=>expect(`${o.value}:${ph}=${got[ph]}`).toBe(`${o.value}:${ph}=${ZHI[(ZHI.indexOf(START[elem]) + i) % 12]}`));
		}
		// 上面那盘日干、日支、时干、时支全是土,「自动」取哪一项都印土 —— 另取一盘把五项分开:
		// 2026-12-16 11:30 丙午年 庚子月 甲子日 庚午时(太阳人马、大雪后):日干甲木;日支子水、时干庚金、时支午火、月支子水,都不是木。
		// 自动 = 日干五行 → 木、长生起亥;取日支 / 时干 / 时支 / 月支或恒土的实现分别印水 / 金 / 火 / 水 / 土。
		const WX = { 甲: '木', 乙: '木', 丙: '火', 丁: '火', 戊: '土', 己: '土', 庚: '金', 辛: '金', 壬: '水', 癸: '水', 子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火', 午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水' };
		const F2 = { time: '庚午', day: '甲子', month: '庚子', year: '丙午' };
		expect([WX[F2.day[1]], WX[F2.time[0]], WX[F2.time[1]], WX[F2.month[1]], '土'].filter((x)=>x === WX[F2.day[0]])).toEqual([]);
		global.__g11Lr = { nongli: { time: F2.time, dayGanZi: F2.day, monthGanZi: F2.month, yearGanZi: F2.year, yearJieqi: F2.year, jieqi: '大雪', birth: '2026-12-16' },
			objects: [{ id: 'Sun', sign: 'Sagittarius', lon: 264 }], isDiurnal: true };
		const rec2 = { cid: 'g11-lr4b', name: 'QA', ...PLACE, divTime: '2026-12-16 11:30:00' };
		for(const v of ['auto', '土', '金']){
			const text = await regenerateCaseTechniqueSnapshot(rec2, 'liureng', TMS.mergeOptionsIntoPayload({ wuxing: v === '土' ? '金' : '土' }, 'liureng', { wuxing: v }));
			const elem = v === 'auto' ? WX[F2.day[0]] : v;
			expect(`${v}:${elem}`).toBe(v === 'auto' ? 'auto:木' : `${v}:${v}`);
			expect(text).toContain(`十二长生五行：${elem}`);
			const sec = `${text}`.split('[十二长生]')[1] || '';
			const got = {};
			sec.split('\n').forEach((l)=>{ const m = l.match(/^\| (长生|沐浴|冠带|临官|帝旺|衰|病|死|墓|绝|胎|养) \| (.) \|/); if(m){ got[m[1]] = m[2]; } });
			PHASE.forEach((ph, i)=>expect(`甲日 ${v}:${ph}=${got[ph]}`).toBe(`甲日 ${v}:${ph}=${ZHI[(ZHI.indexOf(START[elem]) + i) % 12]}`));
		}
	});
});
