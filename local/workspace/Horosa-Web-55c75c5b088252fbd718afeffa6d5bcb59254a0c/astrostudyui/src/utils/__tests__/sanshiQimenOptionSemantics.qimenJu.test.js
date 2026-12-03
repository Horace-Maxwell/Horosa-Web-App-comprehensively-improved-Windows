// 奇门齿轮 · 三式合一奇门子组:起局 / 时间类档位的语义证据(排盘家 / 起局法 / 置闰天数 / 年家 · 月家 · 日家定局 / 刻家分遁 /
// 子正换时 / 金函八门排法 / 时间算法 / 日界 / 晚子时 / 盘类 / 相关人员)。
// 每一档都走 AI 挂载重算的同一条链:齿轮覆盖 → mergeOptionsIntoPayload → computeQimenPanForCase → calcDunJia,两个技法各跑一遍。
// 期望按古法另算:局数用《烟波钓叟歌》阴阳遁局表(冬至惊蛰一七四…),元由日柱符头定(拆补)/ 交节时刻每五日一元(茅山)/
// 超神接气、至前超神满阈值即置闰(置闰);年家三元、年紫白、月紫白;日家「至甲子」六十日块;节气交节时刻取天文历表。
// 日柱一律按儒略日另算,时柱按五鼠遁另算。
jest.mock('../request', () => ({ __esModule: true, default: jest.fn(async () => ({ Result: null })) }));   // 后端离线 → 本地农历
jest.mock('../aiAnalysisSources', ()=>{
	const actual = jest.requireActual('../aiAnalysisSources');
	// 相关人员:命盘档案(出生时刻)。1985-01-20 在乙丑年立春(1985-02-04)之前,年柱仍是甲子
	const charts = { 'g11-a': { name: '甲某', birth: '1984-06-01 08:00:00' }, 'g11-b': { name: '乙某', birth: '1990-08-10 10:00:00' }, 'g11-c': { name: '丙某', birth: '1985-01-20 10:00:00' } };
	return { __esModule: true, ...actual, findAnalysisSourceById: (id)=>(charts[id] ? { id, sourceType: 'chart', title: charts[id].name, record: { cid: id, ...charts[id] } } : null) };
});

const TMS = require('../techniqueMountSettings');
const { computeQimenPanForCase } = require('../aiAnalysisContext/regenDivination');
const { computeProtect } = require('../../components/dunjia/DunJiaFaCalc');

const TECHS = ['qimen', 'sanshiunited'];
const GAN = '甲乙丙丁戊己庚辛壬癸'.split('');
const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
const CN = '一二三四五六七八九';
const gzOf = (i)=>`${GAN[((i % 10) + 10) % 10]}${ZHI[((i % 12) + 12) % 12]}`;
const gzIndex = (gz)=>{ for(let i = 0; i < 60; i += 1){ if(gzOf(i) === gz){ return i; } } return -1; };
const jdn = (y, m, d)=>{ const a = Math.floor((14 - m) / 12); const yy = y + 4800 - a; const mm = m + 12 * a - 3; return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045; };
const dayIdx = (s)=>{ const [y, m, d] = s.split('-').map(Number); return ((jdn(y, m, d) + 49) % 60 + 60) % 60; };   // 1949-10-01 甲子
const dayGZ = (s)=>gzOf(dayIdx(s));
const hourGZ = (dayGz, hour)=>{ const b = Math.floor((hour + 1) / 2) % 12; return `${GAN[((GAN.indexOf(dayGz[0]) % 5) * 2 + b) % 10]}${ZHI[b]}`; };   // 五鼠遁
const daysBetween = (a, b)=>{ const [y1, m1, d1] = a.split('-').map(Number); const [y2, m2, d2] = b.split('-').map(Number); return jdn(y2, m2, d2) - jdn(y1, m1, d1); };
const nextDay = (s)=>{ const [y, m, d] = s.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1, d + 1)); return dt.toISOString().slice(0, 10); };
// 三元符头:日柱序 %15 — 0..4 上元 · 5..9 中元 · 10..14 下元(甲子己卯甲午己酉为上元符头)
const yuanOfDay = (s)=>['上元', '中元', '下元'][Math.floor((dayIdx(s) % 15) / 5)];
// 《烟波钓叟歌》阴阳遁局表
const JU = { 冬至: '一七四', 惊蛰: '一七四', 小寒: '二八五', 大寒: '三九六', 春分: '三九六', 雨水: '九六三', 清明: '四一七', 立夏: '四一七', 立春: '八五二', 谷雨: '五二八', 小满: '五二八', 芒种: '六三九',
	夏至: '九三六', 白露: '九三六', 小暑: '八二五', 大暑: '七一四', 秋分: '七一四', 立秋: '二五八', 处暑: '一四七', 霜降: '五八二', 小雪: '五八二', 大雪: '四七一', 寒露: '六九三', 立冬: '六九三' };
const YANG_JQ = ['冬至', '小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种'];
const juText = (jq, yuanIdx)=>`${YANG_JQ.includes(jq) ? '阳遁' : '阴遁'}${JU[jq][yuanIdx]}局${['上元', '中元', '下元'][yuanIdx]}`;
const DUNYI = { 甲子: '戊', 甲戌: '己', 甲申: '庚', 甲午: '辛', 甲辰: '壬', 甲寅: '癸' };
const xunHead = (gz)=>{ const i = gzIndex(gz); return gzOf(i - (i % 10)); };
const LUOSHU = { 坎: 1, 坤: 2, 震: 3, 巽: 4, 中: 5, 乾: 6, 兑: 7, 艮: 8, 离: 9 };
const HOME_STAR = { 坎: '蓬', 坤: '芮', 震: '冲', 巽: '辅', 中: '禽', 乾: '心', 兑: '柱', 艮: '任', 离: '英' };
const GUA_OF_LUOSHU = Object.keys(LUOSHU).reduce((a, g)=>{ a[LUOSHU[g]] = g; return a; }, {});
// 地盘:阳遁 戊起局数宫,六仪三奇(戊己庚辛壬癸丁丙乙)顺布九宫;阴遁逆布
const earthOf = (yang, ju)=>{ const out = {}; '戊己庚辛壬癸丁丙乙'.split('').forEach((g, i)=>{ out[GUA_OF_LUOSHU[(((ju - 1 + (yang ? i : -i)) % 9) + 9) % 9 + 1]] = g; }); return out; };

const PLACE = { zone: '+08:00', lat: '39n54', lon: '120e00', gpsLat: 39.9, gpsLon: 120, gender: 1 };
const rec = (divTime, extra)=>({ cid: 'g11-qimen-ju', name: 'QA', ...PLACE, divTime, ...(extra || {}) });
const BASE = { timeAlg: 1, paiPanType: 3, school: '转盘', qijuMethod: 'chaibu' };
const fieldOf = (tech, name)=>(TMS.getTechniqueSettingsSchema(tech).fields || []).find((f)=>f.name === name);
const norm = (tech, name, v)=>{ const f = fieldOf(tech, name); return f && typeof f.normalize === 'function' ? f.normalize(v) : v; };
const values = (tech, name)=>fieldOf(tech, name).options.map((o)=>o.value);
const labelOf = (tech, name, v)=>(fieldOf(tech, name).options.find((o)=>`${o.value}` === `${v}`) || {}).label;
async function gearPan(tech, at, stored, gear, extra){
	const merged = TMS.mergeOptionsIntoPayload({ options: { ...BASE, ...stored } }, tech, gear);
	Object.keys(gear).forEach((k)=>{ expect(`${tech}.${k}=${JSON.stringify(merged.options[k])}`).toBe(`${tech}.${k}=${JSON.stringify(norm(tech, k, gear[k]))}`); });
	return computeQimenPanForCase(rec(at, extra), merged);
}
const byGua = (pan, key)=>pan.cells.reduce((acc, c)=>{ acc[c.palaceName] = c[key]; return acc; }, {});
const guaOfNum = (pan, n)=>(pan.cells.find((c)=>c.palaceNum === n) || {}).palaceName;

beforeEach(()=>{ window.localStorage.clear(); });

describe('奇门齿轮语义 · 排盘家(值符值使锚柱)', ()=>{
	// 2026-02-17 19:30:年丙午 · 月庚寅 · 日壬戌 · 时庚戌
	const AT = '2026-02-17 19:30:00';
	const PILLAR = { 0: '丙午', 1: '庚寅', 2: dayGZ('2026-02-17'), 3: hourGZ(dayGZ('2026-02-17'), 19) };
	test('奇门齿轮语义·排盘 年家 / 月家 / 日家 / 时家:值符 = 锚柱旬首遁仪所在宫的本位星,落锚柱天干之宫;地盘按局数阳顺阴逆布六仪三奇', async ()=>{
		expect(PILLAR[2]).toBe('壬戌');
		expect(PILLAR[3]).toBe('庚戌');
		for(const tech of TECHS){
			for(const v of [0, 1, 2, 3]){
				const pan = await gearPan(tech, AT, { paiPanType: v === 3 ? 0 : 3 }, { paiPanType: v });
				const yang = pan.yinYangDun === '阳遁';
				const ju = CN.indexOf(pan.juShu) + 1;
				const earth = byGua(pan, 'diGan');
				expect(earth).toEqual(earthOf(yang, ju));
				const pillar = PILLAR[v];
				const dun = DUNYI[xunHead(pillar)];
				const homeGua = Object.keys(earth).find((g)=>earth[g] === dun);
				const star = HOME_STAR[homeGua];
				expect(pan.zhiFu.replace(/^天/, '').replace('内', '芮')).toBe(star === '禽' ? '芮' : star);
				// 值符随锚柱天干(甲则随遁仪);天干在中五则寄坤
				const stemGua = Object.keys(earth).find((g)=>earth[g] === (pillar[0] === '甲' ? dun : pillar[0]));
				const stars = byGua(pan, 'tianXing');
				expect(`${tech}.${v}:${(stars[stemGua === '中' ? '坤' : stemGua] || '').replace('内', '芮')}`).toBe(`${tech}.${v}:${star === '禽' ? '芮' : star}`);
				// 家法定局:年家 = 三元(2026 在 1984–2043 下元甲子)阴遁七局;月家 = 年符头(甲辰 → 辰 → 下元阴四);
				// 日家 = 冬至后至甲子起 60 日一块(2025-12-21 冬至恰甲子日;02-17 在第一块 → 阳一);时家(拆补)= 立春 + 日符头元
				const want = { 0: '阴遁七局', 1: '阴遁四局', 2: '阳遁一局', 3: juText('立春', ['上元', '中元', '下元'].indexOf(yuanOfDay('2026-02-17'))).slice(0, 4) }[v];
				expect(`${tech}.${v}:${pan.juText.slice(0, 4)}`).toBe(`${tech}.${v}:${want}`);
				expect(pan.options.paiPanLabel).toBe(labelOf(tech, 'paiPanType', v));
			}
		}
	});
});

describe('奇门齿轮语义 · 起局法 / 置闰天数', ()=>{
	// 节气交节时刻(东八区,天文历表):2024 冬至 12-21 17:20(己未日)· 2025 立春 02-03 22:10 · 2026 芒种 06-05 23:48 · 2026 夏至 06-21 16:24
	test('奇门齿轮语义·起局 拆补 / 茅山 / 置闰 / 无闰:三张盘上各法按定义推出的局', async ()=>{
		expect(dayGZ('2024-12-21')).toBe('己未');
		expect(dayGZ('2026-06-19')).toBe('甲子');
		const CASES = [
			{ at: '2026-06-20 12:00:00', want: {
				chaibu: juText('芒种', 0),    // 历法仍在芒种;乙丑日符头甲子 → 上元
				maoshan: juText('芒种', 2),   // 芒种交节后 14 日半 → 第三个五日 → 下元
				zhirun: juText('夏至', 0),    // 夏至前两日甲子符头已到(超神 2 日,不满 9 日不闰)→ 夏至上元
				wurun: juText('夏至', 0) } },
			{ at: '2026-06-25 12:00:00', want: {
				chaibu: juText('夏至', 1),    // 庚午日符头己巳 → 中元
				maoshan: juText('夏至', 0),   // 夏至交节后 3 日 20 时 → 上元
				zhirun: juText('夏至', 1),    // 超神链:06-19 甲子上元、06-24 己巳中元
				wurun: juText('夏至', 1) } },
			{ at: '2025-02-05 12:00:00', want: {
				chaibu: juText('立春', 2),    // 乙巳日符头甲辰 → 下元
				maoshan: juText('立春', 0),   // 立春交节后 1 日 14 时 → 上元
				// 2024 冬至(己未)前最近上元符头己酉在 12-11,超神 10 日 ≥ 9 → 大雪置闰,冬至上元延至甲子 12-26;
				// 小寒己卯 01-10、大寒甲午 01-25,02-04 甲辰起大寒下元
				zhirun: juText('大寒', 2),
				// 不置闰:立春前最近上元符头甲午 01-25 起立春上元,02-04 甲辰下元
				wurun: juText('立春', 2) } },
		];
		expect(daysBetween('2024-12-11', '2024-12-21')).toBe(10);
		expect(dayGZ('2024-12-11')).toBe('己酉');
		expect(dayGZ('2025-01-25')).toBe('甲午');
		for(const tech of TECHS){
			for(const c of CASES){
				for(const m of ['chaibu', 'maoshan', 'zhirun', 'wurun']){
					const pan = await gearPan(tech, c.at, { qijuMethod: 'shuzi' }, { qijuMethod: m });
					expect(`${tech}.${m}@${c.at}:${pan.juText}`).toBe(`${tech}.${m}@${c.at}:${c.want[m]}`);
					expect(pan.options.qijuMethodLabel).toBe(labelOf(tech, 'qijuMethod', m));
				}
			}
		}
	});
	test('奇门齿轮语义·置闰天数 满 8 / 9 / 10 天:至前超神满该天数才置闰(重复芒种三元),否则直接入夏至', async ()=>{
		// 2013 夏至 06-21(戊午日):前最近上元符头己酉 06-12,超神 9 日;2010 夏至 06-21(壬寅日):前最近上元符头甲午 06-13,超神 8 日
		expect(dayGZ('2013-06-21')).toBe('戊午');
		expect(dayGZ('2013-06-12')).toBe('己酉');
		expect(dayGZ('2010-06-21')).toBe('壬寅');
		expect(dayGZ('2010-06-13')).toBe('甲午');
		const leapAt = (gap, n)=>gap >= n;
		// 06-22:距符头 10 日(2013)→ 下元;9 日(2010)→ 中元。置闰 = 仍是芒种(阳遁),不闰 = 夏至(阴遁)
		const CASES = [{ at: '2013-06-22 12:00:00', gap: 9, yuan: 2 }, { at: '2010-06-22 12:00:00', gap: 8, yuan: 1 }];
		for(const tech of TECHS){
			for(const n of values(tech, 'zhirunLeapDays')){
				for(const c of CASES){
					const pan = await gearPan(tech, c.at, { qijuMethod: 'zhirun', zhirunLeapDays: n === 9 ? 10 : 9 }, { zhirunLeapDays: n });
					const want = juText(leapAt(c.gap, n) ? '芒种' : '夏至', c.yuan);
					expect(`${tech}.${n}@${c.at}:${pan.juText}`).toBe(`${tech}.${n}@${c.at}:${want}`);
					expect(labelOf(tech, 'zhirunLeapDays', n)).toContain(`满${n}天`);
				}
			}
		}
	});
});

describe('奇门齿轮语义 · 年家 / 月家 / 日家定局', ()=>{
	test('奇门齿轮语义·年家定局 六十年一局 / 一年一局:三元甲子(上 1864 · 中 1924 · 下 1984)起一 / 四 / 七局;逐年 = 年紫白入中(1984 七赤逐年逆退)', async ()=>{
		const sanyuan = (y)=>[1, 4, 7][Math.floor((((y - 1864) % 180) + 180) % 180 / 60)];
		const yinian = (y)=>((((7 - 1 - (y - 1984)) % 9) + 9) % 9) + 1;
		expect([yinian(2025), yinian(2026)]).toEqual([2, 1]);   // 2025 二黑、2026 一白入中
		for(const tech of TECHS){
			for(const y of [1983, 1984, 2025, 2026]){
				for(const v of values(tech, 'yearJiaJu')){
					const pan = await gearPan(tech, `${y}-08-10 10:30:00`, { paiPanType: 0, yearJiaJu: v === 'yinian' ? 'sanyuan' : 'yinian' }, { yearJiaJu: v });
					const ju = v === 'yinian' ? yinian(y) : sanyuan(y);
					expect(`${tech}.${v}@${y}:${pan.juText.slice(0, 4)}`).toBe(`${tech}.${v}@${y}:阴遁${CN[ju - 1]}局`);
				}
			}
		}
	});
	test('奇门齿轮语义·月家起局 年符头 / 年支 / 逐月换局:符头支 子午卯酉七 · 寅申巳亥一 · 辰戌丑未四;逐月 = 月紫白(仲年正月八白、孟年二黑、季年五黄,逐月逆退)', async ()=>{
		const BY_ZHI = (z)=>('子午卯酉'.includes(z) ? 7 : ('寅申巳亥'.includes(z) ? 1 : 4));
		const FIRST = (z)=>('子午卯酉'.includes(z) ? 8 : ('寅申巳亥'.includes(z) ? 2 : 5));
		// 2026 丙午年:年符头 = 最近的甲 / 己年 = 甲辰(2024);寅月 = 正月、申月 = 七月
		const CASES = [{ at: '2026-02-17 10:30:00', monthNo: 1 }, { at: '2026-08-10 10:30:00', monthNo: 7 }];
		for(const tech of TECHS){
			for(const c of CASES){
				for(const v of values(tech, 'yueJiaQiJuType')){
					const pan = await gearPan(tech, c.at, { paiPanType: 1, yueJiaQiJuType: (v + 1) % 3 }, { yueJiaQiJuType: v });
					const ju = v === 0 ? BY_ZHI('辰') : (v === 1 ? BY_ZHI('午') : ((((FIRST('午') - 1 - (c.monthNo - 1)) % 9) + 9) % 9) + 1);
					expect(`${tech}.${v}@${c.at}:${pan.juText.slice(0, 4)}`).toBe(`${tech}.${v}@${c.at}:阴遁${CN[ju - 1]}局`);
				}
			}
		}
	});
	test('奇门齿轮语义·日家定局 六十日一局 / 一日一局:自至甲子起每六十日一块(阳一七四 · 阴九三六);一日一局自至甲子逐日阳进阴退', async ()=>{
		// 至日:2025-12-21 冬至(甲子日,至甲子即当日)· 2026-06-21 夏至(丙寅日,至甲子 = 06-19)
		expect(dayGZ('2025-12-21')).toBe('甲子');
		expect(dayGZ('2026-06-19')).toBe('甲子');
		const CASES = [
			{ d: '2026-02-19', jz: '2025-12-21', yang: true }, { d: '2026-02-24', jz: '2025-12-21', yang: true },
			{ d: '2026-03-01', jz: '2025-12-21', yang: true }, { d: '2026-03-15', jz: '2025-12-21', yang: true },
			{ d: '2026-08-10', jz: '2026-06-19', yang: false },
		];
		for(const tech of TECHS){
			for(const c of CASES){
				const n = daysBetween(c.jz, c.d);
				const yiyuan = (c.yang ? [1, 7, 4] : [9, 3, 6])[Math.floor(n / 60) % 3];
				const yitian = c.yang ? ((n % 9) + 1) : ((((8 - n) % 9) + 9) % 9) + 1;
				for(const [v, ju] of [['yiyuan', yiyuan], ['yitian', yitian]]){
					const pan = await gearPan(tech, `${c.d} 10:30:00`, { paiPanType: 2, dayJiaJu: 'shitian' }, { dayJiaJu: v });
					expect(`${tech}.${v}@${c.d}:${pan.juText.slice(0, 4)}`).toBe(`${tech}.${v}@${c.d}:${c.yang ? '阳' : '阴'}遁${CN[ju - 1]}局`);
				}
			}
		}
	});
});

describe('奇门齿轮语义 · 刻家 / 金函', ()=>{
	test('奇门齿轮语义·刻家分遁 子后阳午后阴 / 按节气:同一惊蛰阳遁时段,申时按子午分为阴遁、按节气为阳遁;逐刻局 = 时家局阳进阴退', async ()=>{
		const AT = '2026-03-15 15:30:00';   // 申时第 3 刻(15:00 起每 12 分一刻)
		for(const tech of TECHS){
			const shi = await gearPan(tech, AT, { paiPanType: 0 }, { paiPanType: 3 });
			expect(shi.yinYangDun).toBe('阳遁');
			const base = CN.indexOf(shi.juShu) + 1;
			for(const v of values(tech, 'keJiaFenDun')){
				const pan = await gearPan(tech, AT, { paiPanType: 4, keJiaFenDun: v === 'zihou' ? 'jieqi' : 'zihou' }, { keJiaFenDun: v });
				expect(pan.keIndex).toBe(3);
				const yang = v === 'jieqi' ? true : '子丑寅卯辰巳'.includes('申');
				const ju = yang ? ((base - 1 + 2) % 9) + 1 : ((((base - 1 - 2) % 9) + 9) % 9) + 1;
				expect(`${tech}.${v}:${pan.juText.slice(0, 4)}`).toBe(`${tech}.${v}:${yang ? '阳' : '阴'}遁${CN[ju - 1]}局`);
			}
		}
	});
	test('奇门齿轮语义·子正换时 23 点起 / 0 点换时:01:30 在前者属丑时第 3 刻,在后者属子时(00–02)第 8 刻', async ()=>{
		const AT = '2026-03-15 01:30:00';
		const day = dayGZ('2026-03-15');
		for(const tech of TECHS){
			for(const v of [0, 1]){
				const pan = await gearPan(tech, AT, { paiPanType: 4, keZiZhengHuanShi: 1 - v }, { keZiZhengHuanShi: v });
				expect(`${tech}.${v}:${pan.keTimeGanZhi}`).toBe(`${tech}.${v}:${v ? hourGZ(day, 0) : hourGZ(day, 1)}`);
				expect(pan.keIndex).toBe(v ? Math.floor(90 / 12) + 1 : Math.floor(30 / 12) + 1);
			}
		}
	});
	test('奇门齿轮语义·金函八门排法 全顺变体:休门北起,休生伤杜景死惊开顺布八方(各门居本位)', async ()=>{
		const HOME = { 坎: '休', 艮: '生', 震: '伤', 巽: '杜', 离: '景', 坤: '死', 兑: '惊', 乾: '开' };
		for(const tech of TECHS){
			for(const at of ['2026-02-17 10:30:00', '2026-08-10 10:30:00']){
				const pan = await gearPan(tech, at, { paiPanType: 6, jinhanMenPai: 'book' }, { jinhanMenPai: 'shun' });
				expect(pan.isJinhan).toBe(true);
				expect(byGua(pan, 'door')).toEqual({ ...HOME, 中: '' });
				expect(pan.options.jinhanMenPaiLabel).toBe(labelOf(tech, 'jinhanMenPai', 'shun'));
			}
		}
	});
});

describe('奇门齿轮语义 · 时间', ()=>{
	test('奇门齿轮语义·时间算法 真太阳时 / 直接时间:东经 80° 钟表 13:10 的真太阳时约 10:16(经差 −160 分、二月均时差约 −14 分)→ 巳时;直接时间 → 未时', async ()=>{
		const AT = '2026-02-17 13:10:00';
		const day = dayGZ('2026-02-17');
		const lmt = 13 * 60 + 10 + (80 - 120) * 4;   // 地方平时(分):10:30;均时差 ±20 分内都落巳时(09–11)
		expect(Math.floor((lmt - 20) / 60)).toBe(10);
		expect(Math.floor((lmt + 20) / 60)).toBe(10);
		for(const tech of TECHS){
			for(const v of [0, 1]){
				const pan = await gearPan(tech, AT, { timeAlg: 1 - v }, { timeAlg: v }, { lon: '80e00', gpsLon: 80 });
				expect(`${tech}.${v}:${pan.ganzhi.time}`).toBe(`${tech}.${v}:${v === 1 ? hourGZ(day, 13) : hourGZ(day, 10)}`);
			}
		}
	});
	test('奇门齿轮语义·日界 与 晚子时:23:30 时 23 点换日 → 日柱进次日;晚子时开 → 时柱按次日日干起子时,关 → 按当日日干', async ()=>{
		const AT = '2026-02-17 23:30:00';
		const today = dayGZ('2026-02-17'); const tomorrow = dayGZ(nextDay('2026-02-17'));
		for(const tech of TECHS){
			for(const a of [0, 1]){
				for(const l of [0, 1]){
					const pan = await gearPan(tech, AT, { after23NewDay: 1 - a, lateZiHourUseNextDay: 1 - l }, { after23NewDay: a, lateZiHourUseNextDay: l });
					expect(`${tech}.a${a}l${l}:${pan.ganzhi.day}`).toBe(`${tech}.a${a}l${l}:${a ? tomorrow : today}`);
					expect(`${tech}.a${a}l${l}:${pan.ganzhi.time}`).toBe(`${tech}.a${a}l${l}:${hourGZ(l ? tomorrow : today, 0)}`);
				}
			}
		}
	});
});

describe('奇门齿轮语义 · 盘类 / 相关人员', ()=>{
	test('奇门齿轮语义·盘类 事盘 / 命盘:法奇门护身取象 事局 = 日干实质 · 时干表象;命局 = 日干内心 · 时干外在', async ()=>{
		for(const tech of TECHS){
			for(const v of values(tech, 'chartCategory')){
				const pan = await gearPan(tech, '2026-02-17 19:30:00', { chartCategory: v === 'ming' ? 'shi' : 'ming' }, { chartCategory: v });
				const labels = computeProtect(pan).map((r)=>r.label).join('|');
				const want = v === 'ming' ? ['日干·内心', '时干·外在'] : ['日干·实质', '时干·表象'];
				want.forEach((w)=>expect(`${tech}.${v}:${labels.includes(w)}`).toBe(`${tech}.${v}:true`));
				expect(labelOf(tech, 'chartCategory', v)).toBe(v === 'ming' ? '命盘' : '事盘');
			}
		}
	});
	test('奇门齿轮语义·相关人员 命盘档案 id:按档案出生时刻取生年干(立春换年)进法奇门「生年干」护身行,落天盘同干之宫;留空 = 随存档名单', async ()=>{
		// 年干:甲子 1984 → 甲;庚午 1990 → 庚;1985-01-20 在立春前,仍属甲子年 → 甲
		const WANT = [{ cid: 'g11-a', name: '甲某', yearGan: '甲' }, { cid: 'g11-b', name: '乙某', yearGan: '庚' }, { cid: 'g11-c', name: '丙某', yearGan: '甲' }];
		expect(GAN[(1990 - 4) % 10]).toBe('庚');
		const storedPeople = [{ cid: 'old', name: '存档人', yearGan: '丙' }];
		for(const tech of TECHS){
			const merged = TMS.mergeOptionsIntoPayload({ options: { ...BASE }, faRelatedPeople: storedPeople }, tech, { relatedRecordIds: 'g11-a, g11-b,g11-c,nope' });
			expect(merged.options.relatedRecordIds).toBe('g11-a, g11-b,g11-c,nope');
			const pan = await computeQimenPanForCase(rec('2026-02-17 19:30:00'), merged);
			expect(pan.faRelatedPeople).toEqual(WANT);
			const rows = computeProtect(pan);
			const sky = byGua(pan, 'tianGan');
			WANT.forEach((p)=>{
				const row = rows.find((r)=>`${r.label || ''}` === `生年干·${p.name}`);
				expect(`${tech}:${p.name}:${!!row}`).toBe(`${tech}:${p.name}:true`);
				expect(row.gan).toBe(p.yearGan);
				// 甲遁于值符;其余干落天盘同干之宫
				const wantPalace = p.yearGan === '甲' ? pan.zhiFuPalace : pan.cells.find((c)=>c.palaceName === Object.keys(sky).find((g)=>sky[g] === p.yearGan)).palaceNum;
				expect(row.palaceNum).toBe(wantPalace);
			});
			// 留空 = 随存档名单(不算覆盖、不下发)
			const blank = TMS.mergeOptionsIntoPayload({ options: { ...BASE }, faRelatedPeople: storedPeople }, tech, { relatedRecordIds: '' });
			expect(blank.options.relatedRecordIds).toBeUndefined();
			expect((await computeQimenPanForCase(rec('2026-02-17 19:30:00'), blank)).faRelatedPeople).toEqual(storedPeople);
		}
	});
});
