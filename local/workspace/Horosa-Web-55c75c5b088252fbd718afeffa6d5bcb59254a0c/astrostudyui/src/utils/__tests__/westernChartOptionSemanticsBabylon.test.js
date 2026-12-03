// 巴比伦占星挂载齿轮「纪元显示」的选项语义证(classic + identity):每档经挂载合并 → 无头重算 → 快照「纪元」行。
// 塞琉古纪元(巴比伦算法)以公元前 311 年春 Nisannu 1 日为元年岁首、安息纪元以公元前 247 年为元年岁首(差 64 年):
// 春分后出生的公元 Y 年 = S.E. Y + 311 = 安息 Y + 247 —— 两档期望都从两个纪元的元年直接推,不拿引擎的换算式当期望。
// 排盘请求换成固定七曜位置(只用来让快照起盘;纪元只依出生日期)。
import { mergeOptionsIntoRecord, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateChartTechniqueSnapshot } from '../aiAnalysisContext';

const requestMod = require('../request');

const LONS = { Sun: 33.1, Moon: 120.4, Mercury: 15.2, Venus: 350.7, Mars: 310.9, Jupiter: 70.3, Saturn: 271.8 };
let reqSpy;
beforeEach(()=>{
	window.localStorage.clear();
	reqSpy = jest.spyOn(requestMod, 'default').mockImplementation((url)=>Promise.resolve(/\/chart$/.test(`${url}`)
		? { Result: { params: {}, chart: { objects: Object.keys(LONS).map((id)=>({ id, lon: LONS[id] })) } } }
		: { Result: null }));
});
afterEach(()=>{ reqSpy.mockRestore(); });

const eraLine = async (birth, gear)=>{
	const rec = { cid: 'b1', name: '甲', birth, zone: '+03:00', lat: '32n32', lon: '44e25', gpsLat: 32.54, gpsLon: 44.42, gender: 1 };
	const text = await regenerateChartTechniqueSnapshot(mergeOptionsIntoRecord(rec, 'babylon', gear), 'babylon');
	return (`${text}`.split('\n').find((l)=>l.startsWith('纪元:')) || '');
};

describe('巴比伦「纪元显示」:塞琉古 / 安息', ()=>{
	test('档位表', ()=>{
		const f = getTechniqueSettingsSchema('babylon').fields.find((x)=>x.name === 'babylonEra');
		expect(f.options.map((o)=>[o.value, o.label])).toEqual([['seleucid', '塞琉古纪元(S.E.)'], ['arsacid', '安息纪元(= S.E.−64)']]);
	});
	const SE_EPOCH_BC = 311; const ARSACID_EPOCH_BC = 247;   // 两个纪元的元年岁首:公元前 311 / 247 年
	[['1990-05-18 10:00:00', 1990], ['2024-07-01 10:00:00', 2024], ['1700-06-01 10:00:00', 1700]].forEach(([birth, ad])=>{
		test(`纪元档 seleucid / arsacid:公元 ${ad} 年(春分后)= S.E.${ad + SE_EPOCH_BC} = 安息 ${ad + ARSACID_EPOCH_BC}`, async ()=>{
			expect(await eraLine(birth, { babylonEra: 'seleucid' })).toBe(`纪元:塞琉古纪元 S.E.${ad + SE_EPOCH_BC} 年`);
			expect(await eraLine(birth, { babylonEra: 'arsacid' })).toBe(`纪元:安息纪元 ${ad + ARSACID_EPOCH_BC} 年`);
			expect(SE_EPOCH_BC - ARSACID_EPOCH_BC).toBe(64);   // 标签「= S.E.−64」
		});
	});
	test('纪元档 seleucid / arsacid:春分前(Nisannu 1 日前)仍属上一巴比伦年', async ()=>{
		expect(await eraLine('1990-02-01 10:00:00', { babylonEra: 'seleucid' })).toBe(`纪元:塞琉古纪元 S.E.${1989 + SE_EPOCH_BC} 年`);
		expect(await eraLine('1990-02-01 10:00:00', { babylonEra: 'arsacid' })).toBe(`纪元:安息纪元 ${1989 + ARSACID_EPOCH_BC} 年`);
	});
});
