// 六壬挂载齿轮「起课法」二十六法 + 选时 · 事发支 + 演数 / 报数 + 问测人出生 / 性别 的语义证据。
// 古法:每一起课法 =「天盘起支 X 加于地盘临位 Y」,法名就写着 X、Y 是什么(月将 / 月建 / 太岁 / 日干寄宫 / 岁干寄宫 /
// 本命 / 行年 / 正时 / 日支),天盘整体随之转动。本测试按法名在本文件另取 X、Y(四柱、月将、十干寄宫、本命 = 生年支、
// 行年 = 男一岁丙寅顺行 / 女一岁壬申逆行、次客筹法、演数阳日顺阴日逆、报数 ÷12 子一至亥十二),
// 再读快照 [十二地盘/十二天盘/十二贵神对应] 表:地盘 Y 那一行的天盘必须是 X,且十二行整体是同一个转动。
// 链路:齿轮覆盖 → mergeOptionsIntoPayload(六壬齿轮落 payload 顶层)→ regenerateCaseTechniqueSnapshot('liureng')
// → /liureng/gods(换成固定的四柱与太阳座)→ buildLiuRengSnapshotText。
jest.mock('../request', () => ({ __esModule: true, default: jest.fn(async (url)=>{
	if(`${url}`.indexOf('/liureng/gods') >= 0){ return { Result: { liureng: JSON.parse(JSON.stringify(global.__g11Liureng)) } }; }
	return { Result: null };
}) }));

const TMS = require('../techniqueMountSettings');
const { regenerateCaseTechniqueSnapshot } = require('../aiAnalysisContext/regenCase');
const { QI_METHODS } = require('../../components/lrzhan/main/castLayout');

const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
const GAN = '甲乙丙丁戊己庚辛壬癸'.split('');
const gzOf = (i)=>`${GAN[((i % 10) + 10) % 10]}${ZHI[((i % 12) + 12) % 12]}`;
const gzIndex = (gz)=>{ for(let i = 0; i < 60; i += 1){ if(gzOf(i) === gz){ return i; } } return -1; };
const JI = { 甲: '寅', 乙: '辰', 丙: '巳', 丁: '未', 戊: '巳', 己: '未', 庚: '申', 辛: '戌', 壬: '亥', 癸: '丑' };   // 十干寄宫
const SIGN_ZHI = { Aries: '戌', Taurus: '酉', Gemini: '申', Cancer: '未', Leo: '午', Virgo: '巳', Libra: '辰', Scorpio: '卯', Sagittarius: '寅', Capricorn: '丑', Aquarius: '子', Pisces: '亥' };   // 太阳所在宫 → 月将

// 起课时刻 2026-11-20 14:30:年丙午 · 月己亥 · 日戊戌 · 时己未;太阳在天蝎(小雪前)→ 月将卯
const AT = '2026-11-20 14:30:00';
const FOUR = { year: '丙午', month: '己亥', day: '戊戌', time: '己未' };
global.__g11Liureng = {
	nongli: { time: FOUR.time, dayGanZi: FOUR.day, monthGanZi: FOUR.month, yearGanZi: FOUR.year, yearJieqi: FOUR.year, birth: AT },
	objects: [{ id: 'Sun', sign: 'Scorpio', lon: 238 }], isDiurnal: true,
};
const YUE = SIGN_ZHI.Scorpio;
// 问测人 1996-06-01 生:本命 = 丙子年支子;2026 起课,行年(年差 30,即虚岁 31)男 丙寅顺数三十位、女 壬申逆数三十位
const BIRTH = '1996-06-01';
const BENMING = ZHI[((1996 - 4) % 12 + 12) % 12];
const XINGNIAN = { male: gzOf(gzIndex('丙寅') + 30).charAt(1), female: gzOf(gzIndex('壬申') - 30).charAt(1) };
// 次客筹法:自月将本位起 —— 一筹 = 月将;阳支后三前五、阴支前三后五取二筹 / 三筹
const chou = (zhi, n)=>{ const i = ZHI.indexOf(zhi); const yang = i % 2 === 0; if(n === 1){ return zhi; } const er = yang ? (i + 9) % 12 : (i + 3) % 12; return n === 2 ? ZHI[er] : ZHI[yang ? (er + 5) % 12 : (er + 7) % 12]; };

// 法名 → (X, Y);C = 一张盘的四柱 / 月将 / 本命 / 行年(行年按性别取)
function xyIn(C, key, extra){
	const t = C.four.time[1]; const m = C.four.month[1]; const y = C.four.year[1]; const d = C.four.day[1];
	const jiDay = JI[C.four.day[0]]; const jiYear = JI[C.four.year[0]];
	const bm = C.benming; const xn = C.xingnian[(extra && extra.gender) || C.gender || 'male'];
	const YJ = C.yue;
	const yangDay = '甲丙戊庚壬'.indexOf(C.four.day[0]) >= 0;
	const T = {
		zheng: [YJ, t], bake2: [m, y], bake3: [y, m], bake4: [m, jiDay], bake5: [jiYear, t], bake6: [YJ, jiDay], bake7: [YJ, y],
		bake8: [y, YJ], bake9: [YJ, bm], bake10: [YJ, xn], bake11: [y, bm], bake12: [y, xn], tsjs: [y, t], yjjs: [m, t],
		xnjs: [xn, t], bmjs: [bm, t], cike1: [chou(YJ, 1), t], cike2: [chou(YJ, 2), t], cike3: [chou(YJ, 3), t],
		alnr: [y, d], alns: [y, t], alyr: [m, d], alys: [m, t],
		xuanshi: [YJ, (extra && extra.xuanShiZhi) || t],
		// 演数:阳日顺数、阴日逆数 N 位
		yanshu: [YJ, ZHI[(ZHI.indexOf(t) + (yangDay ? 1 : -1) * (Number(extra && extra.yanShuNum) % 12) + 12) % 12]],
		// 报数:N ÷ 12 取余,子一 … 亥十二(余 0 作亥)
		baoshu: [YJ, ZHI[((Number(extra && extra.yanShuNum) % 12) + 11) % 12]],
	};
	return T[key];
}
const CHART_A = { four: FOUR, yue: YUE, benming: BENMING, xingnian: XINGNIAN, gender: 'male' };
const xyOf = (key, extra)=>xyIn(CHART_A, key, extra);
// 名字里的 X / Y 与上表同义(防止表里把两支写反:法名「A加B」= A 为天盘起支、B 为地盘临位)
const NAME_PART = { 月将: 'yue', 月建: 'm', 太岁: 'y', 日干: 'jiDay', 岁干: 'jiYear', 本命: 'bm', 行年: 'xn', 正时: 't' };

const PLACE = { zone: '+08:00', lat: '39n54', lon: '116e23', gpsLat: 39.9, gpsLon: 116.4, gender: 1 };
const rec = { cid: 'g11-lr', name: 'QA', ...PLACE, divTime: AT };
async function panRows(gear, stored, recOverride){
	const merged = TMS.mergeOptionsIntoPayload({ ...(stored || {}) }, 'liureng', gear);
	Object.keys(gear).forEach((k)=>{ if(gear[k] !== ''){ expect(`${k}=${merged[k]}`).toBe(`${k}=${gear[k]}`); } });
	const text = await regenerateCaseTechniqueSnapshot(recOverride || rec, 'liureng', merged);
	const sec = `${text}`.split('[十二地盘/十二天盘/十二贵神对应]')[1] || '';
	const rows = {};
	sec.split('\n').forEach((l)=>{ const mm = l.match(/^\| \d+ \| (.) \| (.) \| /); if(mm){ rows[mm[1]] = mm[2]; } });
	return { rows, text };
}
const expectTurn = (rows, X, Y, tag)=>{
	expect(Object.keys(rows).length).toBe(12);
	expect(`${tag}:地盘${Y}上=${rows[Y]}`).toBe(`${tag}:地盘${Y}上=${X}`);
	const d = (ZHI.indexOf(X) - ZHI.indexOf(Y) + 12) % 12;   // 十二行同一个转动
	ZHI.forEach((z)=>expect(`${tag}:${z}→${rows[z]}`).toBe(`${tag}:${z}→${ZHI[(ZHI.indexOf(z) + d) % 12]}`));
};

beforeEach(()=>{ window.localStorage.clear(); });

describe('六壬挂载齿轮 · 起课法', ()=>{
	test('六壬起课法语义·起课法各档 天盘起支加地盘临位:按法名另取两支,快照天地盘与之相等', async ()=>{
		const field = TMS.getTechniqueSettingsSchema('liureng').fields.find((f)=>f.name === 'castMethod');
		expect(field.options.map((o)=>[o.value, o.label])).toEqual(QI_METHODS.map((m)=>[m.key, m.name]));
		expect(field.options.length).toBe(26);   // 正时正将 + 十二客②–⑫ + 加时四法 + 次客三筹 + 四柱对齐四法 + 选时 / 演数 / 报数
		const PARTS = { yue: YUE, m: FOUR.month[1], y: FOUR.year[1], jiDay: JI[FOUR.day[0]], jiYear: JI[FOUR.year[0]], bm: BENMING, xn: XINGNIAN.male, t: FOUR.time[1] };
		for(const o of field.options){
			const extra = o.value === 'xuanshi' ? { xuanShiZhi: '酉' } : ((o.value === 'yanshu' || o.value === 'baoshu') ? { yanShuNum: '27' } : {});
			const gear = { castMethod: o.value, querentBirth: BIRTH, querentGender: 'male', ...extra };
			const { rows, text } = await panRows(gear, { castMethod: o.value === 'zheng' ? 'tsjs' : 'zheng', querentGender: 'female' });
			const [X, Y] = xyOf(o.value, extra);
			expectTurn(rows, X, Y, o.value);
			expect(text).toContain(`起课法：${o.label}`);   // 不带「缺…未生效」
			// 「A加B」式法名:A、B 与表里取的两支同义
			const mm = `${o.label}`.replace(/^十二客·/, '').match(/^(月将|月建|太岁|日干|岁干|本命|行年)加(太岁|月建|日干|正时|本命|行年|月将)$/);
			if(mm){ expect([PARTS[NAME_PART[mm[1]]], PARTS[NAME_PART[mm[2]]]]).toEqual([X, Y]); }
		}
	});
	// 只一张盘时二十六法落进十个转动类(原盘日干戊、年干丙同寄巳,日干 / 岁干之混无从分辨;月将卯、太岁午、正时未
	// 又让好几法转动量相同)。另取两张真实起课时刻的盘(四柱按民用历,太阳宫按中气):
	//   乙 2029-09-12 22:30 · 己酉年 癸酉月 乙巳日 丁亥时 · 太阳处女 → 月将巳;问测人女、1963 生 → 本命卯、行年(六十六)寅;阴日(演数逆数)
	//   丙 2026-11-09 02:30 · 丙午年 己亥月 丁亥日 辛丑时 · 太阳天蝎 → 月将卯;问测人男、1995 生 → 本命亥、行年(三十一)酉
	// 两盘都是日干寄宫 ≠ 岁干寄宫。三盘合起来:二十六法除定义上本就同一法的三对外两两分得开,九个取支成分两两至少在一盘上不同
	// (任何一法把一个成分错取成另一个 —— 如月将加日干写成月将加岁干 —— 都会在某一盘上转错)。
	// 定义上同一法的三对(法名不同、取支相同,古法本是一回事,豁免):
	//   正时正将 ≡ 次客·一筹(一筹 = 月将本位,加于正时);太岁加时 ≡ 年时对齐(太岁 = 年支,加于时支);月建加时 ≡ 月时对齐(月建 = 月支,加于时支)
	test('六壬起课法语义·起课法二十六法 三盘判别:每盘按法名另取两支 = 快照天地盘;三盘合起来除定义同义三对外两两可分', async ()=>{
		const charts = [
			{ ...CHART_A, at: AT, rec, gods: global.__g11Liureng, birth: BIRTH },
			{ four: { year: '己酉', month: '癸酉', day: '乙巳', time: '丁亥' }, sign: 'Virgo', at: '2029-09-12 22:30:00', birth: '1963-06-01', gender: 'female' },
			{ four: { year: '丙午', month: '己亥', day: '丁亥', time: '辛丑' }, sign: 'Scorpio', at: '2026-11-09 02:30:00', birth: '1995-06-01', gender: 'male' },
		].map((C, i)=>{
			if(i === 0){ return C; }
			const by = Number(C.birth.slice(0, 4)); const age = Number(C.at.slice(0, 4)) - by;
			const out = { ...C, yue: SIGN_ZHI[C.sign], benming: ZHI[((by - 4) % 12 + 12) % 12],
				xingnian: { male: gzOf(gzIndex('丙寅') + age).charAt(1), female: gzOf(gzIndex('壬申') - age).charAt(1) } };
			out.gods = { nongli: { time: C.four.time, dayGanZi: C.four.day, monthGanZi: C.four.month, yearGanZi: C.four.year, yearJieqi: C.four.year, birth: C.at },
				objects: [{ id: 'Sun', sign: C.sign, lon: Object.keys(SIGN_ZHI).indexOf(C.sign) * 30 + 20 }], isDiurnal: C.at.slice(11, 13) >= '06' && C.at.slice(11, 13) < '18' };
			out.rec = { cid: `g11-lr-${i}`, name: 'QA', ...PLACE, divTime: C.at };
			return out;
		});
		// 判别盘本身合格:乙丙两盘日干寄宫 ≠ 岁干寄宫;乙为阴日
		expect(charts.slice(1).map((C)=>[JI[C.four.day[0]], JI[C.four.year[0]]])).toEqual([['辰', '未'], ['未', '巳']]);
		expect([charts[1].yue, charts[1].benming, charts[1].xingnian.female, charts[2].yue, charts[2].benming, charts[2].xingnian.male]).toEqual(['巳', '卯', '寅', '卯', '亥', '酉']);
		const extraOf = (k)=>(k === 'xuanshi' ? { xuanShiZhi: '酉' } : ((k === 'yanshu' || k === 'baoshu') ? { yanShuNum: '27' } : {}));
		const rotOf = (X, Y)=>(ZHI.indexOf(X) - ZHI.indexOf(Y) + 12) % 12;
		const keys = QI_METHODS.map((m)=>m.key);
		const vec = {};
		const saved = global.__g11Liureng;
		try{
			for(const C of charts){
				global.__g11Liureng = C.gods;
				for(const k of keys){
					const extra = extraOf(k);
					const gear = { castMethod: k, querentBirth: C.birth, querentGender: C.gender, ...extra };
					const { rows, text } = await panRows(gear, { castMethod: k === 'zheng' ? 'tsjs' : 'zheng', querentGender: C.gender === 'male' ? 'female' : 'male' }, C.rec);
					const [X, Y] = xyIn(C, k, extra);
					expectTurn(rows, X, Y, `${C.at}:${k}`);
					expect(`${C.at}:${k}:${/未生效/.test(text)}`).toBe(`${C.at}:${k}:false`);
					(vec[k] = vec[k] || []).push(rotOf(X, Y));
				}
			}
		}finally{ global.__g11Liureng = saved; }
		// 两两可分(定义同义三对豁免)
		const SAME = new Set([['zheng', 'cike1'], ['tsjs', 'alns'], ['yjjs', 'alys']].map((p)=>p.slice().sort().join('|')));
		const clash = [];
		for(let i = 0; i < keys.length; i++){
			for(let j = i + 1; j < keys.length; j++){
				const same = vec[keys[i]].every((r, n)=>r === vec[keys[j]][n]);
				if(same !== SAME.has([keys[i], keys[j]].sort().join('|'))){ clash.push(`${keys[i]}/${keys[j]}`); }
			}
		}
		expect(clash).toEqual([]);
		// 九个取支成分(另加次客二、三筹)两两至少在一盘上不同:一法里任一支错取成别的成分,该盘转动量必变
		const parts = (C)=>({ 月将: C.yue, 月建: C.four.month[1], 太岁: C.four.year[1], 日支: C.four.day[1], 正时: C.four.time[1], 日干寄宫: JI[C.four.day[0]], 岁干寄宫: JI[C.four.year[0]],
			本命: C.benming, 行年: C.xingnian[C.gender], 二筹: chou(C.yue, 2), 三筹: chou(C.yue, 3) });
		const names = Object.keys(parts(charts[0]));
		const stuck = [];
		names.forEach((a, i)=>names.slice(i + 1).forEach((b)=>{ if(charts.every((C)=>parts(C)[a] === parts(C)[b])){ stuck.push(`${a}=${b}`); } }));
		expect(stuck).toEqual([]);
		// 常见的几种错法,逐个在某一盘上转错(上面两条的特例,写出来便于对照)
		const wrong = { bake6: (C)=>[C.yue, JI[C.four.year[0]]], bake4: (C)=>[C.four.month[1], JI[C.four.year[0]]], bake5: (C)=>[JI[C.four.day[0]], C.four.time[1]],
			bake8: (C)=>xyIn(C, 'bake9'), bake9: (C)=>xyIn(C, 'bake8'), alnr: (C)=>xyIn(C, 'zheng'), cike2: (C)=>xyIn(C, 'tsjs') };
		Object.keys(wrong).forEach((k)=>{
			expect(`${k}:${charts.some((C, n)=>rotOf(...wrong[k](C)) !== vec[k][n])}`).toBe(`${k}:true`);
		});
	});
	test('六壬起课法语义·选时 事发支 十三档:选某支 = 月将加于该支;默认 = 用占时支', async ()=>{
		const field = TMS.getTechniqueSettingsSchema('liureng').fields.find((f)=>f.name === 'xuanShiZhi');
		expect(field.options.map((o)=>o.value)).toEqual(['', ...ZHI]);
		for(const o of field.options){
			const stored = { castMethod: 'zheng', xuanShiZhi: o.value === '子' ? '丑' : '子' };
			const gear = { castMethod: 'xuanshi', xuanShiZhi: o.value };
			const merged = TMS.mergeOptionsIntoPayload(stored, 'liureng', gear);
			// 默认档也真下发:空串盖掉存档里的选时支(空 = 用占时支)
			expect(merged.xuanShiZhi).toBe(o.value);
			if(o.value !== ''){ expect(o.label).toBe(`${o.value}时`); }
			const text = await regenerateCaseTechniqueSnapshot(rec, 'liureng', merged);
			const sec = `${text}`.split('[十二地盘/十二天盘/十二贵神对应]')[1] || '';
			const rows = {};
			sec.split('\n').forEach((l)=>{ const mm = l.match(/^\| \d+ \| (.) \| (.) \| /); if(mm){ rows[mm[1]] = mm[2]; } });
			expectTurn(rows, YUE, o.value || FOUR.time[1], `xuanshi:${o.value || '默认'}`);
		}
	});
	test('六壬起课法语义·演数 / 报数 取值:演数 N = 占时支阳日顺数 N 位;报数 N = N÷12 余数定支(子一…亥十二)', async ()=>{
		for(const n of [1, 5, 12, 13, 27, 100]){
			for(const m of ['yanshu', 'baoshu']){
				const { rows, text } = await panRows({ castMethod: m, yanShuNum: `${n}` }, { castMethod: 'zheng' });
				const [X, Y] = xyOf(m, { yanShuNum: n });
				expectTurn(rows, X, Y, `${m}:${n}`);
				expect(text).toContain(`${m === 'baoshu' ? '报数/端法(÷12定支)' : '演数'}：${n}`);
			}
		}
	});
	test('六壬起课法语义·问测人出生 / 性别:本命 = 生年支;行年 男一岁丙寅顺行、女一岁壬申逆行 —— 本命加时 / 行年加时按它起', async ()=>{
		expect(BENMING).toBe('子');
		expect(XINGNIAN).toEqual({ male: '申', female: '寅' });
		for(const g of ['male', 'female']){
			for(const m of ['bmjs', 'xnjs', 'bake9', 'bake10', 'bake11', 'bake12']){
				const { rows } = await panRows({ castMethod: m, querentBirth: BIRTH, querentGender: g }, { castMethod: 'zheng', querentGender: g === 'male' ? 'female' : 'male' });
				const [X, Y] = xyOf(m, { gender: g });
				expectTurn(rows, X, Y, `${m}:${g}`);
			}
		}
		// 两个出生年:本命随之换(1997 丁丑 → 丑)
		const { rows } = await panRows({ castMethod: 'bmjs', querentBirth: '1997-06-01', querentGender: 'male' }, { castMethod: 'zheng', querentGender: 'female' });
		expectTurn(rows, '丑', FOUR.time[1], 'bmjs:1997');
	});
});
