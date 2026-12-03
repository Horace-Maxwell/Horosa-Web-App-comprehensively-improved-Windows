// 七政「天星择日」双轮:页面右下双列表与快照 [天星择日双轮] 同一份行数据(electionRows);
// 挂载齿轮:出不出 + 各项覆盖(空 = 跟七政页),择时时刻 = 流年时刻。
import { guolaoElectionRows, buildGuolaoElectionSnapshotText, eclToBranchText } from '../electionRows';
import { resolveGuolaoFields } from '../../../utils/aiAnalysisContext/regenChart';
import { getTechniqueSettingsSchema } from '../../../utils/techniqueMountSettings';

const electionData = { planets: [
	{ id: 'sun', label: '日', azimuth: 180, altitudeTrue: 30, lonTropical: 45, retrograde: false },
	{ id: 'saturn', label: '土', azimuth: 10, altitudeTrue: -5, lonTropical: 300, retrograde: true },
] };

test('行数据:静盘取黄道宫内度、动盘取山分度与地平上下、态 = 殿旺 / 逆 / 平', ()=>{
	const rows = guolaoElectionRows({ electionData, transitChartObj: null, moiraRules: { planets: [] }, election: { dynMode: 'horizon', plate: 'di', ziZheng: 'true' }, declination: 0 });
	expect(rows.map((r)=>[r.label, r.staticText, r.above, r.retrograde])).toEqual([['日', eclToBranchText(45), true, false], ['土', eclToBranchText(300), false, true]]);
	expect(rows[0].dynText).toBeTruthy();
	const txt = buildGuolaoElectionSnapshotText({ rows, election: { dynMode: 'horizon', plate: 'di', zuoShanDeg: 180 }, declination: 0, at: '2026/05/01 10:00:00', lifeMode: 'noon' });
	const lines = txt.split('\n');
	expect(lines[0]).toBe('[天星择日双轮]');
	expect(txt).toContain('择时时刻:2026/05/01 10:00:00');
	expect(txt).toContain('正午立命');
	expect(txt).toContain('座山:180.0°');
	expect(lines.filter((l)=>/^\| [日土] \|/.test(l)).length).toBe(2);
	expect(txt).toContain('(地平下) | 逆 |');
	expect(buildGuolaoElectionSnapshotText({ rows: [] })).toBe('');
});

test('齿轮:双轮段与各项进挂载表;记录上的齿轮值交给七政快照构造器(空 = 跟七政页)', ()=>{
	const names = getTechniqueSettingsSchema('guolao').fields.map((f)=>f.name);
	['guolaoElectionWheel', 'guolaoEleDynMode', 'guolaoEleZiZheng', 'guolaoElePlate', 'guolaoEleLifeMode', 'guolaoEleZuoShan'].forEach((k)=>expect(names).toContain(k));
	const f = resolveGuolaoFields({ birth: '1990-01-01 08:00:00', zone: '+08:00', guolaoElectionWheel: 1, guolaoElePlate: 'tian', guolaoEleZuoShan: 90, guolaoEleLifeMode: 'sunset' });
	expect(f.guolaoElection.value).toEqual({ wheel: true, overrides: { plate: 'tian', zuoShanDeg: 90 }, lifeMode: 'sunset' });
	expect(resolveGuolaoFields({ birth: '1990-01-01 08:00:00', zone: '+08:00' }).guolaoElection).toBeUndefined();
});
