// 量化盘挂载齿轮「点集」类选项的语义证:每档经挂载合并 → 无头重算(regenerateChartTechniqueSnapshot)→ 快照正文,
// 算出来的恰是该档的定义 ——
//   宿命点 / 东点:开 = 该点(黄经取 /germany/midpoint 六宫框回包的 vertex / eastPoint)入点集,中点列表出它与各点的近中点
//     (这里按定义另算近中点黄经逐项比)、行运接触也认它;关 = 正文里没有它;空 = 随量化盘显示仓;宿命点开时即使六宫框关也要框数据;
//   TNP:关 = 虚星不进 [TNP星体] / [中点];开 / 空(显示仓缺省开)= 列出;
//   聚焦因子:[行星图] 只留含该因子的图(且 A+B−C 与 D 的折叠距 = 所报误差);
//   白羊点:本命点集恒含(行运接触段与正文、90° 盘同一组点)。
// 后端两条请求(/chart、/germany/midpoint)换成固定盘;按请求体回包(行运日另回一张行运盘)。
import { mergeOptionsIntoRecord, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateChartTechniqueSnapshot } from '../aiAnalysisContext';
import { saveUranianDisplay } from '../../components/germany/UranianDialStyle';
import { uranianOptionalPoints } from '../../components/germany/UranianDialMain';
import { factorLabel } from '../../data/uranianMeanings';
import { astroMsgText as msg } from '../../components/astro/AstroHelper';

const requestMod = require('../request');

const RECORD = { cid: 'gp1', name: '乙', birth: '1990-01-01 12:00:00', zone: '+08:00', lat: '31n14', lon: '121e28', gpsLat: 31.23, gpsLon: 121.47, gender: 1 };
const OBJECTS = { Sun: 10, Moon: 50, Mars: 20, Jupiter: 130.4, Saturn: 85.3, Venus: 62.7, Mercury: 51.85, Uranus: 263.1, Neptune: 281.6, Pluto: 226.9, 'North Node': 307.2, 'South Node': 127.2 };
const ANGLES = { Asc: 171.3, MC: 97.7 };
const VERTEX_LON = 200.0;      // 太阳 10 与它的近中点 = 285°(两点相距 190°,近中点在另一侧)
const EAST_LON = 183.6;        // 太阳 10 与它的近中点 = 276.8°
// 八颗虚星都给(聚焦因子的候选含全部八颗;不在点集里的因子按定义不筛)
const TNP = [['Cupido', 77.0], ['Hades', 153.1], ['Zeus', 101.4], ['Kronos', 247.3], ['Apollon', 33.9], ['Admetos', 88.2], ['Vulcanus', 141.7], ['Poseidon', 205.6]]
	.map(([id, lon])=>({ id, lon, sign: 'Aries', signlon: lon % 30 }));
const TRANSIT_AT = '2026-06-01 10:00';
const mkChart = (objs, angles, date)=>({ params: { birth: `${date} 12:00:00`, date, time: '12:00:00', zone: '+08:00', lat: '31n14', lon: '121e28', hsys: 0, zodiacal: 0 },
	chart: { objects: Object.keys(objs).map((id)=>({ id, lon: objs[id], sign: 'Aries', signlon: objs[id] % 30 })), angles: Object.keys(angles).map((id)=>({ id, lon: angles[id], sign: 'Aries', signlon: angles[id] % 30 })), houses: [] } });
const NATAL_CHART = mkChart(OBJECTS, ANGLES, '1990/01/01');
// 行运盘:只放一颗火星,落在宿命点 + 90.2(只有宿命点入点集时才对上它)/ 东点 + 180.3 / 白羊点 + 270.15
const transitChart = (lon)=>mkChart({ Mars: lon }, {}, '2026/06/01');

let reqSpy; let midpointBodies; let transitMars;
const bodyOf = (opts)=>{ try{ return JSON.parse(opts && opts.body); }catch(e){ return {}; } };
beforeEach(()=>{
	window.localStorage.clear();
	midpointBodies = [];
	transitMars = null;
	reqSpy = jest.spyOn(requestMod, 'default').mockImplementation((url, opts)=>{
		const b = bodyOf(opts);
		const isTransit = `${b.date || ''}`.indexOf('2026') === 0;
		if(/\/chart$/.test(`${url}`)){ return Promise.resolve({ Result: isTransit ? transitChart(transitMars) : NATAL_CHART }); }
		if(/\/germany\/midpoint$/.test(`${url}`)){
			if(!isTransit){ midpointBodies.push(b); }
			const r = { midpoints: [{ idA: 'Sun', idB: 'Cupido', sign: 'Aries', signlon: 13.5 }, { idA: 'Sun', idB: 'Moon', sign: 'Taurus', signlon: 0 }], aspects: {}, tnp: isTransit ? [] : TNP, declination: { parallel: [], contraParallel: [] } };
			if(b.frames){ r.houseFrames = { eastPoint: EAST_LON, vertex: VERTEX_LON, frames: {} }; }
			return Promise.resolve({ Result: r });
		}
		return Promise.resolve({ Result: null });
	});
});
afterEach(()=>{ reqSpy.mockRestore(); });

const section = (text, head)=>{
	const t = `${text || ''}`; const i = t.indexOf(head);
	if(i < 0){ return ''; }
	const rest = t.slice(i + head.length); const j = rest.search(/\n\[[^\]\n]+\]/);
	return j < 0 ? rest : rest.slice(0, j);
};
const snap = async (gear, cid = 'gp1')=>regenerateChartTechniqueSnapshot(mergeOptionsIntoRecord({ ...RECORD, cid }, 'germany', gear), 'germany');
const norm = (x)=>((x % 360) + 360) % 360;
const nearMid = (a, b)=>{ let m = norm((a + b) / 2); if(Math.abs(m - norm(a)) > 90 && Math.abs(m - norm(a)) < 270){ m = norm(m + 180); } return m; };
// [中点列表] 一行 = 两点的近中点黄经(0–360°;与 90° 盘中点列表卡同一个数)
const foldRow = (aId, aLon, bId, bLon)=>`| ${msg(aId)} / ${msg(bId)} | ${nearMid(aLon, bLon).toFixed(2)}° |`;

describe('可选点的取用规则(90° 盘与快照同一函数)', ()=>{
	test('开着且回包带了黄经才入;空值不当 0°', ()=>{
		expect(uranianOptionalPoints({ showVertex: true, showEastPoint: true }, { vertex: 12.5, eastPoint: 3 })).toEqual([{ id: 'EastPoint', lon: 3 }, { id: 'Vertex', lon: 12.5 }]);
		expect(uranianOptionalPoints({ showVertex: true, showEastPoint: true }, { vertex: null, eastPoint: undefined })).toEqual([]);
		expect(uranianOptionalPoints({ showVertex: false }, { vertex: 12.5 })).toEqual([]);
	});
});

describe('宿命点 3 档', ()=>{
	test('开:入点集 —— 中点列表出它与各点的近中点(按定义另算黄经);六宫框关着也要框数据', async ()=>{
		const text = await snap({ showVertex: 1, showHouseFrames: 0 });
		expect(midpointBodies[midpointBodies.length - 1].frames).toBe(true);
		const list = section(text, '[中点列表]');
		expect(list).toContain(foldRow('Sun', OBJECTS.Sun, 'Vertex', VERTEX_LON));
		expect(list).toContain(foldRow('Moon', OBJECTS.Moon, 'Vertex', VERTEX_LON));
		expect(section(text, '[90°中点盘]')).toContain(`| ${msg('Vertex')} | ${(VERTEX_LON % 90).toFixed(2)}° |`);
		expect(section(text, '[汉堡学派要素]')).toMatch(/宿命点入点集/);
	});
	test('关:正文里没有宿命点;六宫框也关时不取框数据', async ()=>{
		const text = await snap({ showVertex: 0, showHouseFrames: 0 });
		expect(midpointBodies[midpointBodies.length - 1].frames).toBe(false);
		expect(text).not.toContain(msg('Vertex'));
	});
	test('空 = 随量化盘显示仓(缺省关;页面开着就开)', async ()=>{
		expect(await snap({}, 'gp-v0')).not.toContain(msg('Vertex'));
		saveUranianDisplay({ showVertex: true });
		expect(section(await snap({}, 'gp-v1'), '[中点列表]')).toContain(foldRow('Sun', OBJECTS.Sun, 'Vertex', VERTEX_LON));
	});
	test('行运接触认入点集的宿命点:行运火星落宿命点 + 90.2° → 开时报、关时不报', async ()=>{
		transitMars = norm(VERTEX_LON + 90.2);
		const on = section(await snap({ showVertex: 1, transitAt: TRANSIT_AT }, 'gp-vt1'), '[行运接触]');
		expect(on).toContain(`行运 ${factorLabel('Mars')} → 本命 ${factorLabel('Vertex')}(差 0.20°)`);
		const off = section(await snap({ showVertex: 0, transitAt: TRANSIT_AT }, 'gp-vt0'), '[行运接触]');
		expect(off).not.toContain(`本命 ${factorLabel('Vertex')}(`);
	});
});

describe('东点 3 档', ()=>{
	test('开:入点集(中点列表 / 折叠盘出东点)', async ()=>{
		const text = await snap({ showEastPoint: 1, showHouseFrames: 0 });
		expect(midpointBodies[midpointBodies.length - 1].frames).toBe(true);
		expect(section(text, '[中点列表]')).toContain(foldRow('Sun', OBJECTS.Sun, 'EastPoint', EAST_LON));
		expect(section(text, '[90°中点盘]')).toContain(`| ${msg('EastPoint')} | ${(EAST_LON % 90).toFixed(2)}° |`);
	});
	test('关:没有东点;空 = 随显示仓', async ()=>{
		expect(await snap({ showEastPoint: 0 }, 'gp-e0')).not.toContain(msg('EastPoint'));
		saveUranianDisplay({ showEastPoint: true });
		expect(section(await snap({}, 'gp-e1'), '[中点列表]')).toContain(foldRow('Sun', OBJECTS.Sun, 'EastPoint', EAST_LON));
	});
	test('行运接触认入点集的东点:行运火星落东点 + 180.3°', async ()=>{
		transitMars = norm(EAST_LON + 180.3);
		expect(section(await snap({ showEastPoint: 1, transitAt: TRANSIT_AT }, 'gp-et1'), '[行运接触]')).toContain(`本命 ${factorLabel('EastPoint')}(差 0.30°)`);
	});
});

describe('TNP 3 档', ()=>{
	const cupido = msg('Cupido');
	test('开 / 空(显示仓缺省开):[TNP星体] 列出、[中点] 含虚星的对照列', async ()=>{
		for(const gear of [{ showTnp: 1 }, {}]){
			const text = await snap(gear, `gp-t-${JSON.stringify(gear)}`);
			expect(section(text, '[TNP星体]')).toContain(`| ${cupido} |`);
			expect(section(text, '[中点]')).toContain(`| ${msg('Sun')} / ${cupido} |`);
		}
	});
	test('关:虚星不进 [TNP星体] / [中点] / 折叠盘', async ()=>{
		const text = await snap({ showTnp: 0 });
		expect(section(text, '[TNP星体]')).toMatch(/TNP 显示已关/);
		expect(section(text, '[中点]')).not.toContain(cupido);
		expect(section(text, '[90°中点盘]')).not.toContain(cupido);
		expect(section(text, '[中点]')).toContain(`| ${msg('Sun')} / ${msg('Moon')} |`);
	});
	test('空 = 随显示仓:页面关了 TNP、齿轮开 → 照列', async ()=>{
		saveUranianDisplay({ showTnp: false });
		expect(section(await snap({}, 'gp-t-off'), '[TNP星体]')).toMatch(/TNP 显示已关/);
		expect(section(await snap({ showTnp: 1 }, 'gp-t-on'), '[TNP星体]')).toContain(`| ${cupido} |`);
	});
});

describe('白羊点恒在本命点集(行运接触与正文、页面同一组点)', ()=>{
	test('行运火星落 270.15° → 报「本命 白羊点」(差 0.15°)', async ()=>{
		transitMars = 270.15;
		expect(section(await snap({ transitAt: TRANSIT_AT }, 'gp-ap'), '[行运接触]')).toContain(`行运 ${factorLabel('Mars')} → 本命 ${factorLabel('AriesPoint')}(差 0.15°)`);
	});
});

describe('聚焦因子:[行星图] 只留含它的图', ()=>{
	const lonByLabel = {};
	Object.keys(OBJECTS).forEach((id)=>{ lonByLabel[msg(id)] = OBJECTS[id]; });
	Object.keys(ANGLES).forEach((id)=>{ lonByLabel[msg(id)] = ANGLES[id]; });
	TNP.forEach((x)=>{ lonByLabel[msg(x.id)] = x.lon; }); lonByLabel[msg('AriesPoint')] = 0;
	lonByLabel[msg('EastPoint')] = EAST_LON; lonByLabel[msg('Vertex')] = VERTEX_LON;
	const rowsOf = (text)=>section(text, '[行星图]').split('\n').filter((l)=>/^\| .+ \+ .+ − .+ \| /.test(l));
	const parse = (l)=>{ const m = l.match(/^\| (.+) \+ (.+) − (.+) \| (.+) \| ([\d.]+)° \|$/); return m ? { a: m[1], b: m[2], c: m[3], d: m[4], sep: Number(m[5]) } : null; };
	test('聚焦火星:每张图都含火星,误差 = A+B−C 与 D 的折叠距;不聚焦时前 40 张里有不含火星的', async ()=>{
		const plain = rowsOf(await snap({}, 'gp-f0'));
		expect(plain.length).toBeGreaterThan(0);
		expect(plain.some((l)=>l.indexOf(msg('Mars')) < 0)).toBe(true);
		const text = await snap({ focusFactor: 'Mars' }, 'gp-f1');
		expect(section(text, '[行星图]')).toContain(`聚焦 ${factorLabel('Mars')}`);
		const rows = rowsOf(text).map(parse);
		expect(rows.length).toBeGreaterThan(0);
		rows.forEach((r)=>{
			expect([r.a, r.b, r.c, r.d]).toContain(msg('Mars'));
			const v = norm(lonByLabel[r.a] + lonByLabel[r.b] - lonByLabel[r.c]) % 90;
			const d = norm(lonByLabel[r.d]) % 90;
			const sep = Math.min(Math.abs(v - d), 90 - Math.abs(v - d));
			expect(Math.abs(sep - r.sep)).toBeLessThan(0.006);
		});
	});
	test('聚焦因子逐档(齿轮全部候选):公式求解标聚焦,[行星图] 每张都含该因子(没有就照实写「暂无含…」);东点 / 宿命点要先入点集', async ()=>{
		const opts = ((getTechniqueSettingsSchema('germany') || {}).fields || []).find((f)=>f.name === 'focusFactor').options.map((o)=>o.value).filter(Boolean);
		expect(opts.length).toBeGreaterThan(20);
		for(const id of opts){
			const gear = { focusFactor: id, formula: '日+月−火', ...(id === 'EastPoint' ? { showEastPoint: 1 } : {}), ...(id === 'Vertex' ? { showVertex: 1 } : {}) };
			const text = await snap(gear, `gp-ff-${id}`);
			expect(`${id}:${section(text, '[公式求解]').indexOf(`聚焦 ${factorLabel(id)}`) >= 0}`).toBe(`${id}:true`);
			const rows = rowsOf(text).map(parse);
			if(rows.length){
				rows.forEach((r)=>{ expect(`${id}:${[r.a, r.b, r.c, r.d].indexOf(msg(id)) >= 0}`).toBe(`${id}:true`); });
			}else{
				expect(section(text, '[行星图]')).toContain(`暂无含${factorLabel(id)}的行星图`);
			}
		}
	});
});
