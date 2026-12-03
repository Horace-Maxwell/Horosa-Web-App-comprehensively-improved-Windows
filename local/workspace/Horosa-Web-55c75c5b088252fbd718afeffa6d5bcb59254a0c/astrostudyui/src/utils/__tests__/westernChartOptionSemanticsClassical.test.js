// 古典参数(星盘设置 ③)月交点 / 黑月 / 月亮站心 / 日出口径 / 燃烧上界 的选项语义证 · 送达段:
// 页面选了哪一档 → 全局仓 → 排盘请求体(classicalBackendOverrides,非缺省才发、缺省 = 引擎硬编码缺省)→ Java 白名单放行。
// 引擎收到后算得对不对(星历平 / 真交点、平 / 密切远地点、站心月、星历升没时刻、燃烧判定)由
// astropy/tests/test_westernChart_option_semantics_classical.py 证。
import fs from 'fs';
import path from 'path';
import { CLASSICAL_PARAM_SPEC } from '../classicalParamSpec';
import { setClassicalChartGlobal, getClassicalChartGlobals, classicalBackendOverridesFromPlain, __resetClassicalGlobalsCacheForTest } from '../classicalChartGlobals';

const spec = (key)=>CLASSICAL_PARAM_SPEC.find((s)=>s.key === key);
const JAVA = fs.readFileSync(path.resolve(__dirname, '../../../../astrostudysrv/astrostudycn/src/main/java/spacex/astrostudycn/controller/ChartController.java'), 'utf8');

beforeEach(()=>{ window.localStorage.clear(); __resetClassicalGlobalsCacheForTest(); });

const CASES = {
	westNodeType: [['mean', '平交点'], ['true', '真交点']],
	westLilithType: [['mean', '平均远地点'], ['true', '真实远地点（osculating）']],
	sunriseMode: [['center', '日心 · 不计折射（现行）'], ['apparent', '日面上缘 · 含大气折射（历书）']],
	topocentricMoon: null,
	combustOrb: [[8.5, '8°30′（1647）'], [8, '8°（中世纪）'], [15, '15°（希腊化）']],
};

describe('古典参数档位 → 排盘请求体', ()=>{
	Object.keys(CASES).forEach((key)=>{
		test(`${key}:档位表、非缺省才下发、Java 白名单放行`, ()=>{
			const s = spec(key);
			expect(s.send).toBe('nonDefault');
			const values = CASES[key] ? CASES[key].map(([v])=>v) : [0, 1];
			if(CASES[key]){ expect(s.options.map((o)=>[o.value, o.label])).toEqual(CASES[key]); }
			else{ expect(s.type).toBe('switch'); }
			values.forEach((v)=>{
				setClassicalChartGlobal(key, v);
				expect(getClassicalChartGlobals()[key]).toBe(v);
				const sent = classicalBackendOverridesFromPlain(getClassicalChartGlobals());
				expect([key, v, sent[s.backendKey || key]]).toEqual([key, v, v === s.default ? undefined : v]);
			});
			expect(JAVA.indexOf(`"${s.backendKey || key}"`) >= 0).toBe(true);
		});
	});
});

// 南半球星座读法(星盘 / 宿占两处齿轮):齿轮 0 / 1 经挂载合并 → 无头重算发往 /chart 的 southchart;
// 引擎「南纬盘全部黄经转 180°、北纬不变」由同名 pytest 的 test_southchart_turns_the_whole_zodiac_half_a_circle_only_on_southern_latitudes 证。
describe('南半球星座读法 0 / 1 → /chart 的 southchart', ()=>{
	const { mergeOptionsIntoRecord, getTechniqueSettingsSchema } = require('../techniqueMountSettings');
	const { regenerateChartTechniqueSnapshot } = require('../aiAnalysisContext');
	const { buildChartContext } = require('../aiAnalysisContext/sourceContext');
	const requestMod = require('../request');
	const REC = { cid: 's1', name: '甲', birth: '1975-02-10 21:15:00', zone: '+10:00', lat: '33s52', lon: '151e13', gpsLat: -33.87, gpsLon: 151.22, gender: 1 };
	let bodies = []; let spy;
	beforeEach(()=>{
		bodies = [];
		spy = jest.spyOn(requestMod, 'default').mockImplementation((url, opts)=>{
			try{ bodies.push({ url: `${url}`, body: JSON.parse(opts && opts.body) }); }catch(e){ /* ignore */ }
			return Promise.resolve({ Result: null });
		});
	});
	afterEach(()=>{ spy.mockRestore(); });
	['astrochart', 'suzhan'].forEach((tech)=>{
		test(`${tech} 南半球星座读法档 0 / 1 送达 southchart`, async ()=>{
			const f = getTechniqueSettingsSchema(tech).fields.find((x)=>x.name === 'southchart');
			expect(f.label).toBe('南半球星座读法：涵义星座（黄经整体转 180°，仅南纬生效）');
			for(const v of [1, 0]){
				bodies = [];
				const merged = mergeOptionsIntoRecord(REC, tech, { southchart: v });
				// 星盘本体走命盘上下文(buildChartContext),宿占走技法重算;两条都经同一 fieldParams → /chart
				if(tech === 'astrochart'){ await buildChartContext({ sourceType: 'chart', id: 's1', record: merged }); }
				else{ await regenerateChartTechniqueSnapshot(merged, tech); }
				const chartBodies = bodies.filter((b)=>/\/chart$/.test(b.url)).map((b)=>b.body);
				expect(chartBodies.length).toBeGreaterThan(0);
				chartBodies.forEach((b)=>expect([tech, v, Number(b.southchart || 0)]).toEqual([tech, v, v]));
			}
		});
	});
	test('Java 排盘白名单放行 southchart', ()=>{ expect(JAVA.indexOf('"southchart"') >= 0).toBe(true); });
});
