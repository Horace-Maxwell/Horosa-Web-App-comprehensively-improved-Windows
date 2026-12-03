// 工作台参数 → 点选起盘那张命盘的口径(单源):内嵌页 buildFields 与 AI 存择日事盘的母技法正文同取。
// 曾:工具起正文只带时间地点,七政宿度制回落荀爽距星(0)、罗计跟本机七政页,与命中判定不是同一张盘。
import { qizhengWorkbenchToRecord, baziWorkbenchToRecord, indiaWorkbenchToPage, baziZeriDefaultOptions } from '../zeriPageCalibre';
import { buildFieldObject } from '../../../utils/aiAnalysisContext/recordFields';

describe('择日工作台 → 母技法口径', ()=>{
	it('七政:缺省宿度制回归今宿(2)、北计南罗、平交点 / 平月孛、命度法上升;工作台给的照给的', ()=>{
		expect(qizhengWorkbenchToRecord({})).toMatchObject({ doubingSu28: 2, guolaoNodeMode: 'northKetuSouthRahu', guolaoNodeType: 'mean', guolaoLilithType: 'mean', guolaoLifeMode: 'asc' });
		expect(qizhengWorkbenchToRecord({ su28Mode: '0', nodeMode: 'northRahuSouthKetu', nodeType: 'true', lilithType: 'true' })).toMatchObject({ doubingSu28: 0, guolaoNodeMode: 'northRahuSouthKetu', guolaoNodeType: 'true', guolaoLilithType: 'true' });
	});
	it('这些键都是档案字段能读的(进 buildFieldObject 后原值可见)', ()=>{
		const rec = { birth: '2026-05-01 10:07:00', zone: '+08:00', lat: '39n54', lon: '116e24', ...qizhengWorkbenchToRecord({ nodeMode: 'northRahuSouthKetu' }), ...indiaWorkbenchToPage({ ayanamsa: 'raman', nodeType: 'true' }), ...baziWorkbenchToRecord({ phaseType: 1 }) };
		const f = buildFieldObject(rec);
		expect([f.doubingSu28.value, f.guolaoNodeMode.value, f.guolaoLifeMode.value, f.indiaAyanamsa.value, f.indiaNodeType.value, f.phaseType.value]).toEqual([2, 'northRahuSouthKetu', 'asc', 'raman', 'true', 1]);
	});
	it('八字:缺键回落工作台出厂值', ()=>{
		const d = baziZeriDefaultOptions();
		expect(baziWorkbenchToRecord({})).toEqual({ timeAlg: d.timeAlg, phaseType: d.phaseType, godKeyPos: d.godKeyPos, after23NewDay: d.after23NewDay, lateZiHourUseNextDay: d.lateZiHourUseNextDay });
		expect(baziWorkbenchToRecord({ timeAlg: 1, godKeyPos: '日' })).toMatchObject({ timeAlg: 1, godKeyPos: '日' });
	});
});

describe('七政择日旧存案 / 方案:罗计南北按当时实际口径补', ()=>{
	const { withFullDefaults } = require('../../../components/zeri/zeriOptionDefaults');
	const { qizhengZeriFullDefaultOptions } = require('../../../components/zeri/QizhengZeriMain');
	it('存下的参数没有 nodeMode(改向前存的)→ 北罗南计;有就照存的;没存参数 → 新出厂值', ()=>{
		expect(withFullDefaults(qizhengZeriFullDefaultOptions, { su28Mode: 2 }).nodeMode).toBe('northRahuSouthKetu');
		expect(withFullDefaults(qizhengZeriFullDefaultOptions, { su28Mode: 2, nodeMode: 'northKetuSouthRahu' }).nodeMode).toBe('northKetuSouthRahu');
		expect(withFullDefaults(qizhengZeriFullDefaultOptions, null).nodeMode).toBe('northKetuSouthRahu');
	});
});
