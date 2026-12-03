// 量化盘:点集开关(TNP / 宿命点)/ 公式求解与聚焦 / 校时事件 / 叠盘对象 / 次限推运进挂载齿轮(页面显示仓同名键;空 = 随全局);
// 次限推运与叠盘各出一段接触(与行运接触同一 crossContacts)。
import { uranianGearOverride, parseRectifyEventsText, uranianProgressedContactText, uranianCrossContactText } from '../AstroMidpoint';
import { getTechniqueSettingsSchema } from '../../../utils/techniqueMountSettings';
import { URANIAN_DISPLAY_SWITCHES } from '../../../utils/techniqueMountSettings/astroFields';

test('齿轮值 → 显示仓覆盖:开关 1/0 换布尔;公式 / 聚焦 / 校时事件 / 叠盘对象 / 推运时刻;留空不进', ()=>{
	expect(uranianGearOverride({ showTnp: 0, showVertex: 1, showComposite: '1', formula: ' 日+月−火 ', focusFactor: 'Mars', synastryPartnerId: 'c-1', progressedAt: '2026-06-01 10:00' }))
		.toEqual({ showTnp: false, showVertex: true, showComposite: true, formula: '日+月−火', focusFactor: 'Mars', synastryPeople: ['lib:c-1'], progressedAt: '2026-06-01 10:00' });
	// 已撤下的页面显示开关(正文没有载体):旧档里存着也不再读,不让看不见的旧值悄悄改正文
	expect(uranianGearOverride({ showAntiscia: 1, showSumPoints: 1, showArcOpenings: 1, showMidpointList: 1, showPlanetPicture: 1, crossPointer: 1, extendedAxes: 1 })).toEqual({});
	expect(uranianGearOverride({ showTnp: '', formula: '', progressedAt: '不是日期' })).toEqual({});
});

test('校时事件文本:事件名@日期[@类别],分号 / 换行分隔;日期不合法的丢掉', ()=>{
	expect(parseRectifyEventsText('结婚@2015-06-01@婚姻;搬家@2018-03-02\n坏@2018/03/02;@2020-01-01@career')).toEqual([
		{ label: '结婚', date: '2015-06-01', type: 'marriage' },
		{ label: '搬家', date: '2018-03-02', type: 'other' },
		{ label: '', date: '2020-01-01', type: 'career' },
	]);
});

test('次限推运 / 叠盘接触段:与行运同一判据,标题与说明各自写明;无接触也出段', ()=>{
	const natal = [{ id: 'Sun', lon: 10 }, { id: 'Moon', lon: 40 }];
	const p = uranianProgressedContactText(natal, [{ id: 'Mars', lon: 100.4 }], { base: 90, orb: 1, at: '2026-06-01 10:00', progressedDate: '1990-07-01' }).split('\n');
	expect(p[0]).toBe('[次限推运接触]');
	expect(p[1]).toContain('推运日 1990-07-01');
	expect(p[2]).toContain('推运 ');
	const s = uranianCrossContactText(natal, [{ id: 'Venus', lon: 30 }], { base: 90, orb: 1, title: '[叠盘接触]', note: 'x', who: '对方', none: '容许度内无叠盘接触' });
	expect(s).toContain('容许度内无叠盘接触');
});

test('挂载 schema:新项缺省空;聚焦因子候选 = 汉堡因子表;叠盘两环只在给了叠盘对象时显示', ()=>{
	const f = (getTechniqueSettingsSchema('germany') || {}).fields || [];
	const by = (k)=>f.find((x)=>x.name === k);
	[...URANIAN_DISPLAY_SWITCHES.map(([k])=>k), 'formula', 'focusFactor', 'rectifyEvents', 'synastryPartnerId', 'showComposite', 'showDavison', 'progressedAt'].forEach((k)=>{
		expect(`${k}:${!!by(k)}`).toBe(`${k}:true`);
		expect(by(k).default).toBe('');
	});
	expect(by('focusFactor').options.length).toBeGreaterThan(10);
	expect(by('showComposite').showWhen({})).toBe(false);
	expect(by('showComposite').showWhen({ synastryPartnerId: 'c-1' })).toBe(true);
});
