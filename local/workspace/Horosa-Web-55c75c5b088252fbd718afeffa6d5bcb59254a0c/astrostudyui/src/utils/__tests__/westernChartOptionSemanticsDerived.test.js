// 派生盘挂载齿轮(变换盘五项 / 黄道版本 / 调波数 / 龙盘宫位口径 / 重置地点)的选项语义证 · 送达段:
// 每个档位经挂载合并(mergeOptionsIntoRecord)并进记录 → 无头复算(buildDerivedLabHeadless)→ 发给后端的请求体,
// 恰带该档的值、恰在引擎读的那个参数名上;档位表与辅盘页 / 引擎同一张(值与标签逐项相同)。
// 引擎收到这些值以后算得对不对(标签说的定义),由同名 pytest 证:
//   astropy/tests/test_westernChart_option_semantics_transform.py / _zodiac.py / _derived.py
import fs from 'fs';
import path from 'path';
import { mergeOptionsIntoRecord, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { TRANSFORM_GROUPS, TRANSFORM_KIND_OPTIONS, TRANSFORM_PLANETS, TRANSFORM_HOUSES, ZODIAC_VERSIONS, transformKindDef } from '../transformCharts';
import { convertLatToStr, convertLonToStr } from '../../components/astro/AstroHelper';

const { buildDerivedLabHeadless } = require('../aiAnalysisContext/derivedLabsHeadless');
const { __resetRegeneratedSnapshotCacheForTests } = require('../aiAnalysisContext/snapshotMatch');
const chartParamsMod = require('../aiAnalysisContext/chartParams');
const requestMod = require('../request');

const RECORD = { cid: 'w1', name: '甲', birth: '1975-02-10 21:15:00', zone: '-08:00', lat: '47n36', lon: '122w20', gpsLat: 47.6, gpsLon: -122.3333 };
const NATAL = { params: { date: '1975/02/10', time: '21:15:00', zone: '-08:00', lat: '47n36', lon: '122w20', hsys: 3 } };
const fieldOf = (tech, name)=>((getTechniqueSettingsSchema(tech) || {}).fields || []).find((f)=>f.name === name);

let bodies = [];
let natalSpy; let reqSpy;
beforeEach(()=>{
	__resetRegeneratedSnapshotCacheForTests();
	window.localStorage.clear();
	bodies = [];
	natalSpy = jest.spyOn(chartParamsMod, 'fetchChartResultForRecord').mockResolvedValue(NATAL);
	reqSpy = jest.spyOn(requestMod, 'default').mockImplementation((url, opts)=>{
		bodies.push({ url: `${url}`, body: JSON.parse(opts.body) });
		return Promise.resolve({ Result: {} });
	});
});
afterEach(()=>{ natalSpy.mockRestore(); reqSpy.mockRestore(); });

// 走真合并 + 真无头复算,取发往该派生盘端点的那一份请求体
async function sentBody(tech, gear, endpoint){
	const merged = mergeOptionsIntoRecord(RECORD, tech, gear);
	await buildDerivedLabHeadless(merged, tech);
	const hit = bodies.filter((b)=>b.url.endsWith(`/astroextra/${endpoint}`)).pop();
	return hit ? hit.body : null;
}

describe('变换盘「变换」33 档:齿轮表 = 辅盘页表 = 引擎种类;每档原样到 transformKind,子选项只随用到它的种类下发', ()=>{
	const field = fieldOf('transformchart', 'transformKind');
	const kinds = TRANSFORM_GROUPS.reduce((all, g)=>all.concat(g.kinds), []);
	test('齿轮档位与辅盘页同一张表(值与标签逐项相同)', ()=>{
		expect(field.options.map((o)=>[o.value, o.label])).toEqual(TRANSFORM_KIND_OPTIONS.map((o)=>[o.value, o.label]));
		expect(field.options.map((o)=>o.value)).toEqual(kinds.map((k)=>k.value));
		expect(field.options.length).toBe(33);
	});
	kinds.forEach((def)=>{
		test(`变换档 ${def.value}(${def.label})送达 transformKind`, async ()=>{
			const body = await sentBody('transformchart', { transformKind: def.value }, 'transformchart');
			expect(body.transformKind).toBe(def.value);
			const uses = def.options || [];
			expect('transformPlanet' in body).toBe(uses.indexOf('planet') >= 0);
			expect('transformShift' in body).toBe(uses.indexOf('shift') >= 0);
			expect('transformHouse' in body).toBe(uses.indexOf('house') >= 0);
			expect('transformVariant' in body).toBe(uses.indexOf('variant') >= 0);
			expect(transformKindDef(def.value)).toBe(def);
		});
	});
});

describe('变换盘「基准星 / 宫位同转 / 对应宫头 / 口径」:每档到引擎同名参数', ()=>{
	const PLANET_CN = { Sun: '太阳', Moon: '月亮', Mercury: '水星', Venus: '金星', Mars: '火星', Jupiter: '木星', Saturn: '土星', Uranus: '天王星', Neptune: '海王星', Pluto: '冥王星' };
	test('基准星档位 = 十星,标签是该星的中文名', ()=>{
		const f = fieldOf('transformchart', 'transformPlanet');
		expect(f.options.map((o)=>o.value)).toEqual(TRANSFORM_PLANETS);
		f.options.forEach((o)=>expect(o.label).toBe(PLANET_CN[o.value]));
	});
	TRANSFORM_PLANETS.forEach((p)=>{
		test(`基准星档 ${p}:叠置盘 / 行星中心盘 / 人格盘都送达 transformPlanet`, async ()=>{
			for(const kind of ['superimposed', 'planetCentered', 'persona']){
				const body = await sentBody('transformchart', { transformKind: kind, transformPlanet: p }, 'transformchart');
				expect([kind, body.transformPlanet]).toEqual([kind, p]);
			}
		});
	});
	test('宫位同转档 0 / 1:叠置盘送达 transformShift', async ()=>{
		const f = fieldOf('transformchart', 'transformShift');
		expect(f.options.map((o)=>[o.value, o.label])).toEqual([[0, '不转(缺省)'], [1, '同转']]);
		expect((await sentBody('transformchart', { transformKind: 'superimposed', transformShift: 1 }, 'transformchart')).transformShift).toBe(1);
		expect((await sentBody('transformchart', { transformKind: 'superimposed', transformShift: 0 }, 'transformchart')).transformShift).toBe(0);
	});
	TRANSFORM_HOUSES.forEach((n)=>{
		test(`对应宫头档 ${n}:受孕盘送达 transformHouse`, async ()=>{
			expect(fieldOf('transformchart', 'transformHouse').options.find((o)=>o.value === n).label).toBe(`${n} 宫`);
			expect((await sentBody('transformchart', { transformKind: 'epoch', transformHouse: n }, 'transformchart')).transformHouse).toBe(n);
		});
	});
	test('口径档 改进 / 经典:倒置盘 / 日升盘 / 九分盘 / 北交宫盘送达 transformVariant', async ()=>{
		expect(fieldOf('transformchart', 'transformVariant').options.map((o)=>[o.value, o.label])).toEqual([['improved', '改进'], ['classic', '经典']]);
		for(const kind of ['inverted', 'sunRise', 'novien', 'nodeHouses']){
			for(const v of ['classic', 'improved']){
				expect([kind, (await sentBody('transformchart', { transformKind: kind, transformVariant: v }, 'transformchart')).transformVariant]).toEqual([kind, v]);
			}
		}
	});
});

describe('黄道制「黄道版本」19 档:齿轮表 = 辅盘页表;每档原样到 zodiacVersion', ()=>{
	test('齿轮档位与辅盘页同一张表(值与标签逐项相同)', ()=>{
		expect(fieldOf('zodiacsystems', 'zodiacVersion').options.map((o)=>[o.value, o.label])).toEqual(ZODIAC_VERSIONS.map((v)=>[v.value, v.label]));
		expect(ZODIAC_VERSIONS.length).toBe(19);
	});
	ZODIAC_VERSIONS.forEach((v)=>{
		test(`黄道版本档 ${v.value}(${v.label})送达 zodiacVersion`, async ()=>{
			expect((await sentBody('zodiacsystems', { zodiacVersion: v.value }, 'zodiacsystems')).zodiacVersion).toBe(v.value);
		});
	});
});

describe('调波数 / 龙盘宫位口径 / 重置地点', ()=>{
	test('调波数是自由输入:给几就发几(1–360 夹取)', async ()=>{
		for(const h of [1, 7, 13, 360]){
			expect((await sentBody('harmonic', { harmonic: h }, 'harmonic')).harmonic).toBe(h);
		}
		expect((await sentBody('harmonic', { harmonic: 999 }, 'harmonic')).harmonic).toBe(360);
	});
	test('龙盘宫位口径 整宫 / 本命宫头平移:原样到 draconicHouses', async ()=>{
		expect(fieldOf('draconic', 'draconicHouses').options.map((o)=>[o.value, o.label])).toEqual([['whole', '整宫(随龙盘上升)'], ['shift', '本命宫头平移(保留分宫制)']]);
		expect((await sentBody('draconic', { draconicHouses: 'shift' }, 'draconic')).draconicHouses).toBe('shift');
		expect((await sentBody('draconic', { draconicHouses: 'whole' }, 'draconic')).draconicHouses).toBe('whole');
	});
	test('重置地点:纬度 / 经度按度分串送到 relocLat / relocLon;只给一个时另一个取出生地', async ()=>{
		const both = await sentBody('relocation', { relocLat: 35.6833, relocLon: 139.6833 }, 'relocation');
		expect([both.relocLat, both.relocLon]).toEqual([convertLatToStr(35.6833), convertLonToStr(139.6833)]);
		const south = await sentBody('relocation', { relocLat: -33.8667, relocLon: 151.2167 }, 'relocation');
		expect([south.relocLat, south.relocLon]).toEqual([convertLatToStr(-33.8667), convertLonToStr(151.2167)]);
		expect(south.relocLat).toMatch(/s/);
		const onlyLat = await sentBody('relocation', { relocLat: 35.6833 }, 'relocation');
		expect([onlyLat.relocLat, onlyLat.relocLon]).toEqual([convertLatToStr(35.6833), convertLonToStr(RECORD.gpsLon)]);
		const onlyLon = await sentBody('relocation', { relocLon: 139.6833 }, 'relocation');
		expect([onlyLon.relocLat, onlyLon.relocLon]).toEqual([convertLatToStr(RECORD.gpsLat), convertLonToStr(139.6833)]);
	});
	test('Java 白名单放行这些键(漏登记会被静默丢弃)', ()=>{
		const java = fs.readFileSync(path.resolve(__dirname, '../../../../astrostudysrv/astrostudy/src/main/java/spacex/astrostudy/controller/AstroExtraController.java'), 'utf8');
		['transformKind', 'transformPlanet', 'transformShift', 'transformHouse', 'transformVariant', 'zodiacVersion', 'harmonic', 'draconicHouses', 'relocLat', 'relocLon']
			.forEach((k)=>expect(`${k}:${java.indexOf(`"${k}"`) >= 0}`).toBe(`${k}:true`));
	});
});
