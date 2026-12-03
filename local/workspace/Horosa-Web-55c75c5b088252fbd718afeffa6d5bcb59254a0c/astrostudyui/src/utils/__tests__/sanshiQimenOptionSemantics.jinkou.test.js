// 金口诀挂载齿轮「地分 / 月将 / 占时 / 月将换将」的语义证据。
// 金口诀四位起法(古法):地分 = 所立之方(缺省按占时支);人元 = 以日干起五子元遁(甲己甲子、乙庚丙子、丙辛戊子、丁壬庚子、
// 戊癸壬子)数至地分所得之干;将神 = 月将加占时,顺数至地分所得之支;月将按中气换(霜降后卯将,至小雪方换寅将),
// 交节即换则立冬一交即寅将。本文件按上述规则另算,与挂载重算产出的四位逐一核对。
// 链路:齿轮覆盖 → mergeOptionsIntoPayload(金口诀齿轮落 payload 顶层)→ regenerateCaseTechniqueSnapshot('jinkou')
// → /liureng/gods(换成固定四柱与节气)→ buildJinKouData(截住其产出)→ 快照。
jest.mock('../request', () => ({ __esModule: true, default: jest.fn(async (url)=>{
	if(`${url}`.indexOf('/liureng/gods') >= 0){ return { Result: { liureng: JSON.parse(JSON.stringify(global.__g11Jinkou)) } }; }
	return { Result: null };
}) }));
const cap = { data: [] };
jest.mock('../../components/jinkou/JinKouCalc', ()=>{
	const actual = jest.requireActual('../../components/jinkou/JinKouCalc');
	return { ...actual, buildJinKouData: jest.fn((l, o)=>{ const r = actual.buildJinKouData(l, o); cap.data.push(r); return r; }) };
});

const TMS = require('../techniqueMountSettings');
const { regenerateCaseTechniqueSnapshot } = require('../aiAnalysisContext/regenCase');

const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
const GAN = '甲乙丙丁戊己庚辛壬癸'.split('');
const WUZI = { 甲: '甲', 己: '甲', 乙: '丙', 庚: '丙', 丙: '戊', 辛: '戊', 丁: '庚', 壬: '庚', 戊: '壬', 癸: '壬' };   // 五子元遁
// 2026-11-20 14:30:日戊戌 · 时己未;节气立冬(11-07)后、小雪(11-22)前
const AT = '2026-11-20 14:30:00';
const DAY = '戊戌'; const TIME_ZHI = '未';
global.__g11Jinkou = {
	nongli: { time: '己未', dayGanZi: DAY, monthGanZi: '己亥', yearGanZi: '丙午', yearJieqi: '丙午', jieqi: '立冬', birth: AT },
	objects: [{ id: 'Sun', sign: 'Scorpio', lon: 238 }], isDiurnal: true,
};
// 中气换将(霜降中气起卯将,立冬仍卯);交节即换(立冬一交即寅将)
const ZHONGQI_YUE = '卯'; const JIAOJIE_YUE = '寅';
const renYuan = (diFen)=>GAN[(GAN.indexOf(WUZI[DAY[0]]) + ZHI.indexOf(diFen)) % 10];
const jiangShen = (yue, shi, diFen)=>ZHI[(ZHI.indexOf(yue) + ZHI.indexOf(diFen) - ZHI.indexOf(shi) + 24) % 12];

const PLACE = { zone: '+08:00', lat: '39n54', lon: '116e23', gpsLat: 39.9, gpsLon: 116.4, gender: 1 };
const rec = { cid: 'g11-jk', name: 'QA', ...PLACE, divTime: AT };
const four = (d)=>d.rows.reduce((acc, r)=>{ acc[r.label] = r.content; return acc; }, {});
async function jk(gear, stored){
	const merged = TMS.mergeOptionsIntoPayload({ ...(stored || {}) }, 'jinkou', gear);
	Object.keys(gear).forEach((k)=>expect(`${k}=${merged[k]}`).toBe(`${k}=${gear[k]}`));
	cap.data.length = 0;
	const text = await regenerateCaseTechniqueSnapshot(rec, 'jinkou', merged);
	expect(`${text}`.length).toBeGreaterThan(0);
	expect(cap.data.length).toBe(1);
	return four(cap.data[0]);
}
const values = (name)=>TMS.getTechniqueSettingsSchema('jinkou').fields.find((f)=>f.name === name).options.map((o)=>o.value);

beforeEach(()=>{ window.localStorage.clear(); });

describe('金口诀挂载齿轮 · 四位起法', ()=>{
	test('金口诀齿轮语义·地分 自动 / 十二支:地分 = 所选之支(自动 = 占时支);人元 = 日干五子元遁至地分;将神 = 月将加占时顺数至地分', async ()=>{
		expect(values('diFen')).toEqual(['auto', ...ZHI]);
		for(const v of values('diFen')){
			const got = await jk({ diFen: v }, { diFen: v === '子' ? '丑' : '子' });
			const di = v === 'auto' ? TIME_ZHI : v;
			expect(`${v}:${got['地分']}/${got['人元']}/${got['将神']}`).toBe(`${v}:${di}/${renYuan(di)}/${jiangShen(ZHONGQI_YUE, TIME_ZHI, di)}`);
		}
	});
	test('金口诀齿轮语义·月将 自动 / 十二支:将神 = 所选月将加占时顺数至地分;自动 = 中气换将(霜降后卯将)', async ()=>{
		expect(values('yueJiang')).toEqual(['auto', ...ZHI]);
		for(const v of values('yueJiang')){
			const got = await jk({ yueJiang: v, diFen: '子' }, { yueJiang: v === '子' ? '丑' : '子', diFen: '丑' });
			const yue = v === 'auto' ? ZHONGQI_YUE : v;
			expect(`${v}:${got['将神']}`).toBe(`${v}:${jiangShen(yue, TIME_ZHI, '子')}`);
			expect(got['地分']).toBe('子');
		}
	});
	test('金口诀齿轮语义·占时 自动 / 十二支:将神 = 月将加所选占时顺数至地分;自动 = 起课时辰', async ()=>{
		expect(values('zhanShi')).toEqual(['auto', ...ZHI]);
		for(const v of values('zhanShi')){
			const got = await jk({ zhanShi: v, diFen: '子' }, { zhanShi: v === '子' ? '丑' : '子', diFen: '丑' });
			const shi = v === 'auto' ? TIME_ZHI : v;
			expect(`${v}:${got['将神']}`).toBe(`${v}:${jiangShen(ZHONGQI_YUE, shi, '子')}`);
			expect(got['人元']).toBe(renYuan('子'));   // 人元只看日干与地分,不随占时
		}
	});
	test('金口诀齿轮语义·月将换将 中气换将 / 交节即换:立冬后小雪前,中气换将仍卯将、交节即换已寅将', async ()=>{
		for(const v of values('schoolYueJiang')){
			const got = await jk({ schoolYueJiang: v, diFen: '子' }, { schoolYueJiang: v === 'zhongqi' ? 'jiaojie' : 'zhongqi', diFen: '丑' });
			expect(`${v}:${got['将神']}`).toBe(`${v}:${jiangShen(v === 'jiaojie' ? JIAOJIE_YUE : ZHONGQI_YUE, TIME_ZHI, '子')}`);
		}
	});
});

describe('金口诀挂载齿轮 · 十二长生 / 问测人', ()=>{
	const PHASE = ['长生', '沐浴', '冠带', '临官', '帝旺', '衰', '病', '死', '墓', '绝', '胎', '养'];
	const zsTable = (text)=>{
		const sec = `${text}`.split('[十二长生]')[1] || '';
		const got = {};
		sec.split('\n').forEach((l)=>{ const m = l.match(/^\| (长生|沐浴|冠带|临官|帝旺|衰|病|死|墓|绝|胎|养) \| (.) \|/); if(m){ got[m[1]] = m[2]; } });
		return got;
	};
	const run = async (gear, stored)=>{
		const merged = TMS.mergeOptionsIntoPayload({ ...(stored || {}) }, 'jinkou', gear);
		Object.keys(gear).forEach((k)=>expect(`${k}=${merged[k]}`).toBe(`${k}=${gear[k]}`));
		return regenerateCaseTechniqueSnapshot(rec, 'jinkou', merged);
	};
	test('金口诀齿轮语义·十二长生 自动 / 五行 / 十干 与 土长生 水土同宫 / 火土同宫:五行长生顺行(土随所选派起申或寅);十干长生阳顺阴逆(《三命通会》:戊随丙生寅、己随丁生酉,不随土长生流派)', async ()=>{
		const START = { 木: '亥', 火: '寅', 金: '巳', 水: '申' };
		const GAN_START = { 甲: '亥', 乙: '午', 丙: '寅', 丁: '酉', 戊: '寅', 己: '酉', 庚: '巳', 辛: '子', 壬: '申', 癸: '卯' };
		const GANS = '甲乙丙丁戊己庚辛壬癸';
		for(const v of values('wuxing')){
			const text = await run({ wuxing: v }, { wuxing: v === '木' ? '火' : '木' });
			const got = zsTable(text);
			const gan = v === 'auto_gan' ? '戊' : (GAN_START[v] ? v : '');   // 戊日
			if(gan){
				const step = GANS.indexOf(gan) % 2 === 0 ? 1 : 11;
				PHASE.forEach((ph, i)=>expect(`${v}:${ph}=${got[ph]}`).toBe(`${v}:${ph}=${ZHI[(ZHI.indexOf(GAN_START[gan]) + step * i) % 12]}`));
				expect(text).toContain(`十二长生：十干·${gan}（${step === 1 ? '阳顺' : '阴逆'}）`);
				continue;
			}
			const elem = v === 'auto' ? '土' : v;   // 戊日 → 土
			const start = elem === '土' ? '申' : START[elem];
			PHASE.forEach((ph, i)=>expect(`${v}:${ph}=${got[ph]}`).toBe(`${v}:${ph}=${ZHI[(ZHI.indexOf(start) + i) % 12]}`));
		}
		// 上面那盘日干戊、日支戌、时干己、时支未全是土(月支亥是水,而水土长生同在申):「自动」取哪一项都对得上 ——
		// 另取 2026-12-16 11:30 丙午年 庚子月 甲子日 庚午时:日干甲木;日支子水、时干庚金、时支午火、月支子水都不是木,
		// 自动 = 日干五行 → 木、长生起亥;取日支 / 时干 / 时支 / 月支或恒土的实现分别起申 / 巳 / 寅 / 申 / 申。
		{
			const saved = global.__g11Jinkou;
			global.__g11Jinkou = { nongli: { time: '庚午', dayGanZi: '甲子', monthGanZi: '庚子', yearGanZi: '丙午', yearJieqi: '丙午', jieqi: '大雪', birth: '2026-12-16 11:30:00' },
				objects: [{ id: 'Sun', sign: 'Sagittarius', lon: 264 }], isDiurnal: true };
			try{
				const rec2 = { cid: 'g11-jk-b', name: 'QA', ...PLACE, divTime: '2026-12-16 11:30:00' };
				for(const v of ['auto', '金']){
					const merged = TMS.mergeOptionsIntoPayload({ wuxing: v === '金' ? '火' : '金' }, 'jinkou', { wuxing: v });
					const got = zsTable(await regenerateCaseTechniqueSnapshot(rec2, 'jinkou', merged));
					const start = v === 'auto' ? START.木 : START[v];
					PHASE.forEach((ph, i)=>expect(`甲日 ${v}:${ph}=${got[ph]}`).toBe(`甲日 ${v}:${ph}=${ZHI[(ZHI.indexOf(start) + i) % 12]}`));
				}
			}finally{ global.__g11Jinkou = saved; }
		}
		for(const v of values('soilChangSheng')){
			const text = await run({ soilChangSheng: v }, { wuxing: '土', soilChangSheng: v === 'shen' ? 'yin' : 'shen' });
			const got = zsTable(text);
			const start = v === 'yin' ? '寅' : '申';
			PHASE.forEach((ph, i)=>expect(`${v}:${ph}=${got[ph]}`).toBe(`${v}:${ph}=${ZHI[(ZHI.indexOf(start) + i) % 12]}`));
		}
	});
	test('金口诀齿轮语义·问测人出生 / 性别:行年 = 男一岁丙寅顺行、女一岁壬申逆行,按出生与起课年差推', async ()=>{
		const gz = (i)=>`${GAN[((i % 10) + 10) % 10]}${ZHI[((i % 12) + 12) % 12]}`;
		const idx = (g)=>{ for(let i = 0; i < 60; i += 1){ if(gz(i) === g){ return i; } } return -1; };
		for(const [birth, diff] of [['1996-06-01', 30], ['1981-03-15', 45]]){
			for(const g of ['male', 'female']){
				const text = await run({ querentBirth: birth, querentGender: g }, { querentGender: g === 'male' ? 'female' : 'male' });
				const want = g === 'male' ? gz(idx('丙寅') + diff) : gz(idx('壬申') - diff);
				expect(`${birth}:${g}:${(`${text}`.split('\n').find((l)=>l.indexOf('行年干支：') === 0) || '')}`).toBe(`${birth}:${g}:行年干支：${want}`);
			}
		}
	});
});
