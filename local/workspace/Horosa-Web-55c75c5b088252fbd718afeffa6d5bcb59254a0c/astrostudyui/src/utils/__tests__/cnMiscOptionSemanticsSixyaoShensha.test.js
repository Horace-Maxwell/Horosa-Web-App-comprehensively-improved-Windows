// 六爻挂载齿轮「神煞 / 贵人 / 土长生 / 定年界线」各档的语义证。
// 走挂载真路径:存卦事盘 payload.gua + 齿轮值 → mergeOptionsIntoPayload(落 payload.liuyaoSettings)
//   → regenerateCaseTechniqueSnapshot('sixyao') → 爻表(| 爻 | 六神 | 地支 | 五行 | 六亲 | 世应 | 旺衰 | 状态 | 伏神 | 神煞 |)。
// 独立期望(按通行神煞起例另算,与引擎表无关):
//   天乙贵人(日干 / 年干):甲戊庚牛羊、乙己鼠猴乡、丙丁猪鸡位、壬癸兔蛇藏、六辛逢马虎;「庚辛逢马虎」一派庚取寅午;
//   禄神:甲寅 乙卯 丙戊巳 丁己午 庚申 辛酉 壬亥 癸子;羊刃(阳干):甲卯 丙戊午 庚酉 壬子;
//   文昌:甲巳 乙午 丙戊申 丁己酉 庚亥 辛子 壬寅 癸卯;
//   以三合局(申子辰 / 寅午戌 / 巳酉丑 / 亥卯未)起:驿马 寅申亥巳、桃花(咸池)酉卯午子、将星 子午酉卯、
//   华盖 辰戌丑未、劫煞 巳亥寅申、亡神 亥巳申寅;
//   十二长生:金巳 木亥 水申 火寅;土随水(长生申)或随火(长生寅),「状态」= 该爻五行在日建上的长生位。
// 乾为天(子寅辰午申戌)+ 坤为地(未巳卯丑亥酉)两卦合起来十二支俱全,每一项神煞至少落中一爻。
jest.mock('../request', ()=>({ __esModule: true, default: jest.fn(async ()=>null) }));
import { mergeOptionsIntoPayload, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateCaseTechniqueSnapshot } from '../aiAnalysisContext/regenCase';
import { buildLinesGua } from '../../components/guazhan/main/gua';
import { normalizeLiuyaoSettings } from '../../components/gua/liuyaoSchools';

const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
const RECORD = { cid: 'case-sixyao-ss', divTime: '2026-03-10 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' };
const nongli = (day, year, yearLunar)=>({ birth: '2026-03-10 10:00:00', yearJieqi: year, yearGanZi: yearLunar || year, monthGanZi: '辛卯', dayGanZi: day, timeGanZi: '己巳', time: '己巳' });
const guaOf = (lines, nl)=>({ ...buildLinesGua(lines, [], nl), liuyaoSettings: normalizeLiuyaoSettings(null) });
const QIAN = [1, 1, 1, 1, 1, 1]; const KUN = [0, 0, 0, 0, 0, 0];
const fieldOf = (name)=>getTechniqueSettingsSchema('sixyao').fields.find((f)=>f.name === name);
const ALL_SET = ()=>fieldOf('shenshaSet').options.map((o)=>o.value);

async function rows(gear, nl){
	const out = [];
	for(const lines of [QIAN, KUN]){
		const payload = mergeOptionsIntoPayload({ gua: guaOf(lines, nl) }, 'sixyao', gear);
		const txt = `${await regenerateCaseTechniqueSnapshot(RECORD, 'sixyao', payload)}`;
		txt.split('\n').filter((l)=>/^\| 第\d爻 \|/.test(l)).forEach((l)=>{
			const c = l.split('|').map((x)=>x.trim());
			const stateTags = c[8] === '—' ? [] : c[8].split(/[、,，·\s]+/).filter(Boolean);
			out.push({ zhi: c[3], wx: c[4], stage: stateTags.find((t)=>STAGES.includes(t)) || null, shensha: c[10] === '—' ? [] : c[10].split(/[、,，·\s]+/).filter(Boolean) });
		});
	}
	return out;
}

// —— 通行起例(独立另算) ——
const SANHE = { 申: 0, 子: 0, 辰: 0, 寅: 1, 午: 1, 戌: 1, 巳: 2, 酉: 2, 丑: 2, 亥: 3, 卯: 3, 未: 3 };
const BY_SANHE = { 驿马: ['寅', '申', '亥', '巳'], 桃花: ['酉', '卯', '午', '子'], 将星: ['子', '午', '酉', '卯'], 华盖: ['辰', '戌', '丑', '未'], 劫煞: ['巳', '亥', '寅', '申'], 亡神: ['亥', '巳', '申', '寅'] };
const GUIREN = { 甲: '丑未', 戊: '丑未', 庚: '丑未', 乙: '子申', 己: '子申', 丙: '亥酉', 丁: '亥酉', 壬: '卯巳', 癸: '卯巳', 辛: '午寅' };
const LU = { 甲: '寅', 乙: '卯', 丙: '巳', 戊: '巳', 丁: '午', 己: '午', 庚: '申', 辛: '酉', 壬: '亥', 癸: '子' };
const REN = { 甲: '卯', 丙: '午', 戊: '午', 庚: '酉', 壬: '子' };
const WENCHANG = { 甲: '巳', 乙: '午', 丙: '申', 戊: '申', 丁: '酉', 己: '酉', 庚: '亥', 辛: '子', 壬: '寅', 癸: '卯' };
function expectedBranches(item, gz, opts){
	const gan = gz[0]; const zhi = gz[1];
	if(item === '天乙贵人'){ return (gan === '庚' && opts && opts.gengMaHu ? '寅午' : GUIREN[gan]).split(''); }
	if(item === '禄神'){ return [LU[gan]]; }
	if(item === '羊刃'){ return REN[gan] ? [REN[gan]] : null; }   // 阴干羊刃各家不一,不在本证之列
	if(item === '文昌'){ return [WENCHANG[gan]]; }
	if(BY_SANHE[item]){ return [BY_SANHE[item][SANHE[zhi]]]; }
	return null;
}
const STAGES = ['长生', '沐浴', '冠带', '临官', '帝旺', '衰', '病', '死', '墓', '绝', '胎', '养'];
const CHANGSHENG = { 金: '巳', 木: '亥', 水: '申', 火: '寅' };
const stageOf = (wx, dayZhi, tu)=>{
	const start = wx === '土' ? (tu === 'fire' ? '寅' : '申') : CHANGSHENG[wx];
	return STAGES[(ZHI.indexOf(dayZhi) - ZHI.indexOf(start) + 12) % 12];
};

beforeEach(()=>{ window.localStorage.clear(); });

describe('六爻神煞集逐档:所选神煞落在通行起例所指之支', ()=>{
	test('六爻神煞集逐档(日干支起)', async ()=>{
		const DAY = '甲子';
		const set = ALL_SET();
		expect(set).toEqual(['天乙贵人', '禄神', '羊刃', '驿马', '桃花', '将星', '华盖', '劫煞', '亡神', '文昌']);
		for(const item of set){
			const got = await rows({ shenshaOn: 1, shenshaBase: 'day', shenshaSet: [item] }, nongli(DAY, '丙午'));
			const want = expectedBranches(item, DAY);
			const hit = got.filter((r)=>r.shensha.includes(item)).map((r)=>r.zhi).sort();
			expect(`${item}:${hit.join('')}`).toBe(`${item}:${got.filter((r)=>want.includes(r.zhi)).map((r)=>r.zhi).sort().join('')}`);
			expect(`${item}:${hit.length > 0}`).toBe(`${item}:true`);   // 两卦十二支俱全,每项至少落中一爻
			// 只选这一项:别的神煞一律不出
			expect(`${item}:${got.every((r)=>r.shensha.every((x)=>x === item))}`).toBe(`${item}:true`);
		}
	});
	test('六爻神煞起例逐档:以年干支起 = 按年柱另算(日 / 年两柱不同,结果真分得开)', async ()=>{
		const DAY = '甲子'; const YEAR = '丙午';
		for(const base of ['day', 'year']){
			const gz = base === 'day' ? DAY : YEAR;
			const got = await rows({ shenshaOn: 1, shenshaBase: base, shenshaSet: ['驿马', '禄神'] }, nongli(DAY, YEAR));
			['驿马', '禄神'].forEach((item)=>{
				const want = expectedBranches(item, gz);
				expect(`${base}/${item}:${got.filter((r)=>r.shensha.includes(item)).map((r)=>r.zhi).sort().join('')}`)
					.toBe(`${base}/${item}:${got.filter((r)=>want.includes(r.zhi)).map((r)=>r.zhi).sort().join('')}`);
			});
		}
		expect(expectedBranches('驿马', DAY)).not.toEqual(expectedBranches('驿马', YEAR));
	});
	test('六爻基础神煞开关:关 = 神煞列全空;开 = 按所选出', async ()=>{
		const nl = nongli('甲子', '丙午');
		const off = await rows({ shenshaOn: 0, shenshaSet: ALL_SET() }, nl);
		expect(off.every((r)=>r.shensha.length === 0)).toBe(true);
		const on = await rows({ shenshaOn: 1, shenshaSet: ALL_SET() }, nl);
		expect(on.some((r)=>r.shensha.length > 0)).toBe(true);
	});
});

describe('六爻贵人歌诀逐档:庚日贵人 甲戊庚牛羊(丑未)/ 庚辛逢马虎(寅午)', ()=>{
	test('六爻贵人歌诀逐档', async ()=>{
		const DAY = '庚午';
		expect(fieldOf('guirenFa').options.map((o)=>o.value)).toEqual(['standard', 'geng_ma_hu']);
		for(const fa of ['standard', 'geng_ma_hu']){
			const got = await rows({ shenshaOn: 1, shenshaSet: ['天乙贵人'], guirenFa: fa }, nongli(DAY, '丙午'));
			const want = expectedBranches('天乙贵人', DAY, { gengMaHu: fa === 'geng_ma_hu' });
			expect(`${fa}:${got.filter((r)=>r.shensha.includes('天乙贵人')).map((r)=>r.zhi).sort().join('')}`).toBe(`${fa}:${want.slice().sort().join('')}`);
		}
	});
});

describe('六爻土长生逐档:状态 = 该爻五行在日建上的长生位(土随水 / 随火);不标 = 不出', ()=>{
	test('六爻土长生逐档', async ()=>{
		const DAY = '甲子';
		expect(fieldOf('tuChangsheng').options.map((o)=>o.value)).toEqual(['water', 'fire', 'off']);
		for(const tu of ['water', 'fire']){
			const got = await rows({ tuChangsheng: tu }, nongli(DAY, '丙午'));
			got.forEach((r)=>{ expect(`${tu}/${r.zhi}${r.wx}:${r.stage}`).toBe(`${tu}/${r.zhi}${r.wx}:${stageOf(r.wx, DAY[1], tu)}`); });
			expect(got.some((r)=>r.wx === '土')).toBe(true);
		}
		const off = await rows({ tuChangsheng: 'off' }, nongli(DAY, '丙午'));
		off.forEach((r)=>{ expect(`${r.zhi}:${r.stage}`).toBe(`${r.zhi}:null`); });
	});
});

describe('六爻定年界线逐档:立春换岁 / 正月初一(立春后、初一前起卦,两档年柱不同)', ()=>{
	test('六爻定年界线逐档', async ()=>{
		// 立春后、正月初一前:按节气已是丙午年,按农历仍是乙巳年
		const nl = nongli('甲子', '丙午', '乙巳');
		expect(fieldOf('yearBoundary').options.map((o)=>o.value)).toEqual(['lichun', 'lunar']);
		for(const yb of ['lichun', 'lunar']){
			const yearGz = yb === 'lichun' ? '丙午' : '乙巳';
			const got = await rows({ shenshaOn: 1, shenshaBase: 'year', shenshaSet: ['驿马'], yearBoundary: yb }, nl);
			const want = expectedBranches('驿马', yearGz);
			expect(`${yb}:${got.filter((r)=>r.shensha.includes('驿马')).map((r)=>r.zhi).sort().join('')}`).toBe(`${yb}:${got.filter((r)=>want.includes(r.zhi)).map((r)=>r.zhi).sort().join('')}`);
		}
		expect(expectedBranches('驿马', '丙午')).not.toEqual(expectedBranches('驿马', '乙巳'));
	});
});
