// 紫微「命中格局」:成格条件的人话说明进 AI 快照(与页面「格局」详情同一份写法 zwPatternText)。
import { opToText, patternConditionLines } from '../zwPatternText';
import { opToText as panelOpToText } from '../ZWPatternPanel';
import { buildZiWeiSnapshotText } from '../main/snapshot';

const PAT = {
	name: '紫府同宫', category: '富贵', duanyi: '主富贵', logic: 'AND', broken: false, source_ref: '紫微斗数全书',
	conditions: [{ op: 'same', stars: ['紫微', '天府'] }, { op: 'mingZhi', branches: ['寅', '申'] }],
	breakers: [{ op: 'breakBy', stars: ['擎羊', '陀罗'] }],
};

test('页面与快照同一份写法(旧导入路径照用)', ()=>{
	expect(panelOpToText).toBe(opToText);
	expect(patternConditionLines(PAT)).toEqual([
		'成局条件(需同时满足):紫微、天府同宫;命宫坐 寅、申 宫',
		'破格条件(未触发):命宫或对宫逢 擎羊、陀罗',
		'出处:紫微斗数全书',
	]);
	expect(patternConditionLines({ ...PAT, logic: 'OR', broken: true })[0]).toContain('满足其一即可');
	expect(patternConditionLines({ name: 'x' })).toEqual([]);
});

test('快照 [命中格局] 每个格局后跟条件说明', ()=>{
	const txt = buildZiWeiSnapshotText({}, { chart: null, patterns: [PAT] });
	const seg = `${txt}`.split('[命中格局]')[1] || '';
	expect(seg).toContain('紫府同宫（富贵）：主富贵');
	expect(seg).toContain('  成局条件(需同时满足):紫微、天府同宫');
	expect(seg).toContain('  破格条件(未触发)');
});
