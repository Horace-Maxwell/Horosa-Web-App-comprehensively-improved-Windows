// 印度盘挂载齿轮的选项语义证 · 送达段:挂载分盘 / 附加分盘 / 大运体系 / 大运起点 / 年长 / 交点 / Chara Kāraka。
// 每档经挂载合并(mergeOptionsIntoRecord)→ 无头重算(regenerateChartTechniqueSnapshot)→ 发往 /india/chart 的请求体,
// 恰在引擎读的参数名上带该档的值(缺省档不下发 = 引擎缺省就是这一档);大运体系另核快照「大运」段展示的就是所选体系。
// 引擎收到这些值以后算得对不对(BPHS 分盘规则 / 大运原表 / 起运点 / 年长 / 交点 / 卡拉卡),由
// astropy/tests/test_westernChart_option_semantics_india.py 证。
import { mergeOptionsIntoRecord, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateChartTechniqueSnapshot } from '../aiAnalysisContext';
import { buildFieldObject } from '../aiAnalysisContext/recordFields';
import { buildDashaSnapshotLines } from '../../components/astro/indiaChart/dashaLines';
import * as AstroConst from '../../constants/AstroConst';

const requestMod = require('../request');

const RECORD = { cid: 'i1', name: '甲', birth: '1975-02-10 21:15:00', zone: '-08:00', lat: '47n36', lon: '122w20', gpsLat: 47.6, gpsLon: -122.3333, gender: 1 };
const fieldOf = (name)=>((getTechniqueSettingsSchema('indiachart') || {}).fields || []).find((f)=>f.name === name);
const MINIMAL = { params: {}, chart: { objects: [], houses: [] }, jyotish: {} };

let bodies = [];
let reqSpy;
let respond = ()=>({ Result: null });
beforeEach(()=>{
	window.localStorage.clear();
	bodies = [];
	respond = ()=>({ Result: null });
	reqSpy = jest.spyOn(requestMod, 'default').mockImplementation((url, opts)=>{
		let body = null;
		try{ body = JSON.parse(opts && opts.body); }catch(e){ body = null; }
		bodies.push({ url: `${url}`, body });
		return Promise.resolve(/\/india\/chart$/.test(`${url}`) ? respond(body) : { Result: null });
	});
});
afterEach(()=>{ reqSpy.mockRestore(); });

const indiaBodies = ()=>bodies.filter((b)=>/\/india\/chart$/.test(b.url)).map((b)=>b.body);
async function firstIndiaBody(gear){
	await regenerateChartTechniqueSnapshot(mergeOptionsIntoRecord(RECORD, 'indiachart', gear), 'indiachart');
	return indiaBodies()[0];
}

describe('挂载分盘 16 档:档位表 = 分盘单源表;每档到请求 chartnum', ()=>{
	test('齿轮档位就是分盘单源表(D 号与类象逐项相同,D1 另注默认)', ()=>{
		expect(fieldOf('indiaChartnum').options.map((o)=>o.value)).toEqual(AstroConst.INDIA_MOUNT_VARGA_OPTIONS.map((o)=>o.value));
		fieldOf('indiaChartnum').options.forEach((o)=>expect(o.label.startsWith(`D${o.value} `)).toBe(true));
	});
	AstroConst.INDIA_MOUNT_VARGA_OPTIONS.forEach((o)=>{
		test(`挂载分盘档 D${o.value} 送达 chartnum`, async ()=>{
			expect((await firstIndiaBody({ indiaChartnum: o.value })).chartnum).toBe(o.value);
		});
	});
});

describe('附加分盘 15 档:每选一张就多一次同参请求,chartnum = 该张', ()=>{
	test('附加分盘档位 = 分盘单源表去掉 D1', ()=>{
		expect(fieldOf('indiaExtraVargas').options.map((o)=>o.value)).toEqual(AstroConst.INDIA_MOUNT_VARGA_OPTIONS.filter((o)=>o.value !== 1).map((o)=>o.value));
	});
	AstroConst.INDIA_MOUNT_VARGA_OPTIONS.filter((o)=>o.value !== 1).forEach((o)=>{
		test(`附加分盘档 D${o.value}:主盘 D1 之外另取 chartnum=${o.value}`, async ()=>{
			respond = ()=>({ Result: MINIMAL });
			await regenerateChartTechniqueSnapshot(mergeOptionsIntoRecord(RECORD, 'indiachart', { indiaExtraVargas: [o.value] }), 'indiachart');
			const nums = indiaBodies().map((b)=>b.chartnum);
			expect(nums[0]).toBe(1);
			expect(nums).toContain(o.value);
			const extra = indiaBodies().find((b)=>b.chartnum === o.value);
			const main = indiaBodies()[0];
			// 附加张与主盘同一张命盘、同一套口径,只换分盘号
			['date', 'time', 'zone', 'lat', 'lon', 'indiaAyanamsa', 'indiaHsys'].forEach((k)=>expect([k, extra[k]]).toEqual([k, main[k]]));
		});
	});
});

describe('大运体系 15 档', ()=>{
	const TOTAL = { vimshottari: 120, yogini: 36, ashtottari: 108, tribhagi: 120, shodashottari: 116, dvadashottari: 112, panchottari: 105, shatabdika: 100,
		chaturashitiSama: 84, dwisaptatiSama: 72, shashtihayani: 60, shattrimshaSama: 36 };
	const TREE = ['vimshottari', 'yogini', 'ashtottari', 'tribhagi'];
	const tree = (sys)=>({ available: true, firstLord: { key: 'Mars', label: `${sys}首主` }, moonNakshatra: { label: '虚' }, firstElapsedYears: 1, firstBalanceYears: 1,
		mahadashas: [{ lord: { key: 'Mars', label: `${sys}主` }, years: 1, start: '1975-01-01', end: '1976-01-01', startAge: 0, endAge: 1 }] });
	const SYN = { jyotish: {
		dasha: { ...TREE.reduce((o, s)=>({ ...o, [s]: tree(s) }), {}),
			taraDasha: tree('taraDasha'),
			akkg: { available: true, atmakaraka: '日', seedSign: '白羊', mahadashas: [{ planetCN: 'akkg主', cycle: 1, years: 5 }] } },
		extendedDashas: { available: true,
			conditional: Object.keys(TOTAL).filter((s)=>TREE.indexOf(s) < 0).reduce((o, s)=>({ ...o, [s]: { available: true, totalYears: TOTAL[s], firstLord: { key: 'Sun', label: `${s}首主` },
				mahadashas: [{ lord: { key: 'Sun', label: `${s}主` }, years: 2, fullYears: 2, balance: true, antardashas: [] }] } }), {}),
			chara: { seed: 'Virgo', seedLabel: '处女', direction: 'reverse', order: ['Virgo'], mahadashas: [{ rasi: 'Virgo', rasiLabel: '处女', years: 3, antardashas: [] }] } },
	} };
	test('档位表 = 引擎可认体系 + 两个前端展示体系', ()=>{
		expect(fieldOf('indiaDashaSystem').options.map((o)=>o.value)).toEqual(AstroConst.INDIA_DASHA_SYSTEM_OPTIONS.map((o)=>o.value));
		expect(AstroConst.INDIA_DASHA_DISPLAY_ONLY_SYSTEMS).toEqual(['taraDasha', 'akkg']);
	});
	AstroConst.INDIA_DASHA_SYSTEM_OPTIONS.forEach((o)=>{
		test(`大运体系档 ${o.value}(${o.label}):请求与快照都用这一体系`, async ()=>{
			const merged = mergeOptionsIntoRecord(RECORD, 'indiachart', { indiaDashaSystem: o.value });
			await regenerateChartTechniqueSnapshot(merged, 'indiachart');
			const sent = indiaBodies()[0].dashaSystem;
			const displayOnly = AstroConst.INDIA_DASHA_DISPLAY_ONLY_SYSTEMS.indexOf(o.value) >= 0;
			// 两个展示体系不发(数据恒在回包里);缺省体系被剪枝时不发,引擎缺省就是它
			if(o.value === AstroConst.INDIA_DASHA_SYSTEM_DEFAULT){ expect([undefined, o.value]).toContain(sent); }
			else{ expect(sent).toBe(displayOnly ? undefined : o.value); }
			const fields = buildFieldObject(merged);
			const lines = buildDashaSnapshotLines(SYN, fields.indiaDashaSystem.value, fields);
			expect(lines[0]).toMatch(/^系统：/);
			if(TOTAL[o.value]){ expect(lines[0]).toContain(`${TOTAL[o.value]} 年`); }
			const marker = o.value === 'chara' ? '处女' : (o.value === 'akkg' ? 'akkg主' : `${o.value}主`);
			expect(lines.join('\n')).toContain(marker);
			Object.keys(TOTAL).filter((s)=>s !== o.value).forEach((s)=>expect(lines.join('\n')).not.toContain(`| ${s}主`));
		});
	});
});

describe('大运起点 21 档 / 年长 5 档 / 交点 2 档 / Chara Kāraka 2 档:到引擎同名参数,缺省档不下发', ()=>{
	test('起点档位 = 单源表', ()=>{
		expect(fieldOf('indiaDashaSeed').options.length).toBe(21);
		expect(fieldOf('indiaDashaSeed').options[0].value).toBe('moon');
	});
	((fieldOf('indiaDashaSeed') || {}).options || []).forEach((o)=>{
		test(`大运起点档 ${o.value} 送达 dashaSeed`, async ()=>{
			expect((await firstIndiaBody({ indiaDashaSeed: o.value })).dashaSeed).toBe(o.value === 'moon' ? undefined : o.value);
		});
	});
	AstroConst.INDIA_DASHA_YEAR_OPTIONS.forEach((o)=>{
		test(`年长档 ${o.value} 送达 dashaYearLength`, async ()=>{
			expect((await firstIndiaBody({ indiaDashaYearLength: o.value })).dashaYearLength).toBe(o.value === 365.25 ? undefined : o.value);
		});
	});
	test('交点档 平 / 真 送达 nodeType', async ()=>{
		expect(AstroConst.INDIA_NODE_TYPE_OPTIONS.map((o)=>[o.value, o.label])).toEqual([['mean', '平交点'], ['true', '真交点']]);
		expect((await firstIndiaBody({ indiaNodeType: 'true' })).nodeType).toBe('true');
		bodies = [];
		expect((await firstIndiaBody({ indiaNodeType: 'mean' })).nodeType).toBeUndefined();
	});
	test('Chara Kāraka 档 7 / 8 送达 karakaScheme', async ()=>{
		expect(AstroConst.INDIA_KARAKA_SCHEME_OPTIONS.map((o)=>o.value)).toEqual(['8', '7']);
		expect((await firstIndiaBody({ indiaKarakaScheme: '7' })).karakaScheme).toBe('7');
		bodies = [];
		expect((await firstIndiaBody({ indiaKarakaScheme: '8' })).karakaScheme).toBeUndefined();
	});
});
