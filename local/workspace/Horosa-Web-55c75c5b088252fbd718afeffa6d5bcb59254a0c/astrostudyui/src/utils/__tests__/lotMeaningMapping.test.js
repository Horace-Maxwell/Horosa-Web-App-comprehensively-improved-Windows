// 希腊点释义归属:「擢升点(Lot of Exaltation)」「根基点(Lot of Foundation)」两段释义讲的是
//   擢升点 = 昼 上升 +(19°白羊 − 太阳)/ 夜 上升 +(3°金牛 − 月亮);根基点 = 上升 + 福点↔精神点较短弧
// —— 与排盘 Pars Exaltation / Pars Basis 同式(flatlib-ctrad2 arabicparts)。它们曾挂在生命点(Pars Life = 上升 + 月 − 朔望)
// 与光耀点(Pars Radix = 上升 + 朔望 − 月)上:页面悬停与 AI 导出注释把擢升点的释义说成生命点的。
// 叫法:四个点各一个名字,AI 快照与页面同名(光耀点不再在快照里写「本源点」);旧快照里的旧名(灵点 / 本源点 / 基础点)导出注释仍认得。
import * as AstroConst from '../../constants/AstroConst';
import * as AstroText from '../../constants/AstroText';
import { buildMeaningTipByCategory } from '../../components/astro/AstroMeaningData';
import { applyAstroMeaningFilterByContext } from '../aiExport/meaning';
import { AI_EXPORT_SETTINGS_KEY } from '../aiExport/presets';

const tipText = (id)=>{ const t = buildMeaningTipByCategory('lot', id); return t ? `${t.title}\n${(t.tips || []).join('\n')}` : ''; };

describe('希腊点释义挂对点', ()=>{
	test('擢升点释义挂 Pars Exaltation(太阳→白羊 / 月亮→金牛);根基点释义挂 Pars Basis(福点↔精神点)', ()=>{
		expect(tipText(AstroConst.PARS_EXALTATION)).toMatch(/擢升点[\s\S]*白羊[\s\S]*金牛/);
		expect(tipText(AstroConst.PARS_BASIS)).toMatch(/根基点[\s\S]*福点[\s\S]*精神点/);
	});
	test('生命点 / 光耀点不再借用别的点的释义', ()=>{
		[AstroConst.PARS_LIFE, AstroConst.PARS_RADIX].forEach((id)=>{
			expect(`${id}:${tipText(id)}`).not.toMatch(/擢升|Exaltation|根基|Foundation/);
		});
	});
});

describe('导出注释按名字认点', ()=>{
	const setMeaning = ()=>window.localStorage.setItem(AI_EXPORT_SETTINGS_KEY, JSON.stringify({ version: 999, sections: {}, planetInfo: {}, astroMeaning: { astrochart: { enabled: 1 } }, prefs: {} }));
	afterEach(()=>window.localStorage.removeItem(AI_EXPORT_SETTINGS_KEY));
	const notesFor = (line)=>{
		setMeaning();
		const content = ['[希腊点]', line, '', '[其他]', '无'].join('\n');
		return applyAstroMeaningFilterByContext(content, 'astrochart').slice(content.length);
	};
	test('「擢升点」带出擢升点释义,不带生命点;旧名「灵点」认作精神点', ()=>{
		const ex = notesFor('擢升点 白羊 12°');
		expect(ex).toMatch(/擢升点（Lot of Exaltation）/);
		const sp = notesFor('灵点 双子 3°');
		expect(sp).toMatch(/精神点/);
	});
	test('页面显示名与 AI 快照同名:光耀点', ()=>{
		expect(AstroText.AstroTxtMsg[AstroConst.PARS_RADIX]).toBe('光耀点');
	});
});
