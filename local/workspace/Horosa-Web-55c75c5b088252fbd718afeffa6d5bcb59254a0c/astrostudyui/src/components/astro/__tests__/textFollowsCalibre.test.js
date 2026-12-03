// 文字照实际口径说:空亡一行随窗口口径;印占 Dasha 摘要第一行随大运起点;起点说明指对摘要所在的页。
import { voidLineText } from '../AstroAnalysisLab';
import { dashaSeedRowLabel } from '../indiaMain/statePanels';
import { DASHA_SEED_LABEL } from '../indiaMain/optionState';

global.React = global.React || require('react');

describe('空亡 Void 一行', ()=>{
	test('本座义 = 离座前;古典义 = 前方固定 30°、不限本座', ()=>{
		expect(voidLineText('sign')).toBe('离座前不再成精确相位');
		expect(voidLineText('classical')).toContain('前方 30° 内');
		expect(voidLineText('classical')).not.toContain('离座前');
	});
});

describe('印占 Dasha 摘要第一行', ()=>{
	test('起点是月亮 =「月宿」;换了起点 =「起点宿(所选起点)」', ()=>{
		expect(dashaSeedRowLabel(undefined)).toBe('月宿');
		expect(dashaSeedRowLabel('moon')).toBe('月宿');
		const other = Object.keys(DASHA_SEED_LABEL).find((k)=>k !== 'moon');
		expect(dashaSeedRowLabel(other)).toBe(`起点宿（${DASHA_SEED_LABEL[other]}）`);
	});
	test('星座大运下的起点说明指对页:摘要在「五支」页', ()=>{
		const { readSource } = require('../../../utils/__tests__/helpers/sourceSet');   // 门面 + 子模块全集
		const src = readSource(require('path').join(__dirname, '../IndiaChartMain.js'));
		expect(src.includes('起点仍作用于「五支」页的 Dasha 摘要')).toBe(true);
		expect(src.includes('左栏 Dasha 摘要')).toBe(false);
	});
});
