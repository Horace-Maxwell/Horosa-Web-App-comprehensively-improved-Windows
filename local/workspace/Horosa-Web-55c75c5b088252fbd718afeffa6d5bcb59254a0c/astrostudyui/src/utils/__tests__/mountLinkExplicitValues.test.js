// 外部给的设置值按「亲手改」套联动(linkExplicitTechniqueValues):AI 起盘工具的 options、设置工具写挂载默认
// 与页面左栏 / 挂载齿轮同一条规则。曾:外部工具只给 qijuMethod=yinpan_time 时不连带隐干等,起出的盘与页面上不是同一张。
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { __resetLedgerForTests, undoAction } from '../aiTools/ledger';
import { __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { linkExplicitTechniqueValues, getMountTechniqueDefault } from '../techniqueMountSettings';

describe('linkExplicitTechniqueValues', ()=>{
	it('奇门只给起局 = 阴盘·时间起局:连带盘式 / 寄宫 / 八神 / 隐干', ()=>{
		const r = linkExplicitTechniqueValues('qimen', {}, { qijuMethod: 'yinpan_time' });
		expect(r.values).toEqual({ qijuMethod: 'yinpan_time', school: '转盘', jiGongMode: 'kun', godsPreset: 'baihu_xuanwu', anGanMode: 'yinpan_yingan' });
		expect(r.linked.sort()).toEqual(['anGanMode', 'godsPreset', 'jiGongMode', 'school']);
	});
	it('显式给的键以给的为准;用户已开的别种暗干不动', ()=>{
		const r = linkExplicitTechniqueValues('qimen', { anGanMode: 'zhishi_fei_yiqi' }, { qijuMethod: 'yinpan_time', school: '飞盘' });
		expect(r.values.school).toBe('飞盘');
		expect(r.values.anGanMode).toBeUndefined();
		expect(r.values.jiGongMode).toBe('kun');
	});
	it('与底稿同值不联动;没有联动钩子的技法原样', ()=>{
		expect(linkExplicitTechniqueValues('qimen', { qijuMethod: 'yinpan_time' }, { qijuMethod: 'yinpan_time' }).linked).toEqual([]);
		expect(linkExplicitTechniqueValues('bazi', {}, { phaseType: 1 })).toEqual({ values: { phaseType: 1 }, linked: [] });
		// 合成草稿时本就重放联动的技法(六爻换派)不在这里套,免得写两遍
		expect(linkExplicitTechniqueValues('sixyao', {}, { school: 'zengshan' }).linked).toEqual([]);
	});
	it('三式合一同一规则', ()=>{
		expect(linkExplicitTechniqueValues('sanshiunited', {}, { qijuMethod: 'yinpan_time' }).values.anGanMode).toBe('yinpan_yingan');
	});
});

describe('set_settings · mount 面写起局', ()=>{
	beforeEach(()=>{
		window.localStorage.clear();
		__resetToolsForTests();
		__resetLedgerForTests();
		__resetWorkspaceBridgeForTests();
		registerBuiltinTools();
	});
	it('连带键一并写进同类默认,撤销一并退回', async ()=>{
		const { saveMountTechniqueDefaults } = require('../techniqueMountSettings');
		saveMountTechniqueDefaults('qimen', { school: '飞盘' });   // 用户原先把盘式设成飞盘
		const r = await runTool('set_settings', { facet: 'mount', technique: 'qimen', values: { qijuMethod: 'yinpan_time' } }, { origin: 'in-app', requestId: 'r1', dispatch: ()=>{} });
		expect(r.ok).toBe(true);
		const d = getMountTechniqueDefault('qimen');
		expect([d.qijuMethod, d.school, d.anGanMode]).toEqual(['yinpan_time', '转盘', 'yinpan_yingan']);
		expect(undoAction(r.undo.actionId).ok).toBe(true);
		const after = getMountTechniqueDefault('qimen') || {};
		expect([after.qijuMethod, after.school, after.anGanMode]).toEqual([undefined, '飞盘', undefined]);
	});
});
