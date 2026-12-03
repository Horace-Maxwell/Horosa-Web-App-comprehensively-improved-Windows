// 六爻挂载齿轮「流派 / 世身 / 飞伏 / 扩展神煞」各档的语义证。走挂载真路径(mergeOptionsIntoPayload → regenerateCaseTechniqueSnapshot)。
// 独立期望:
//   世身(《断易天机》定卦身)以世爻地支定身爻:子午持世身居初、丑未二、寅申三、卯酉四、辰戌五、巳亥六;
//     李淳风法按引擎注明的起例(亥子初、丑戌二、寅申三、卯酉四、辰未五、巳午六)—— 该法原文未取得,只作合同证;
//   飞伏(京房):伏神 = 本宫首卦(八纯卦)同爻位之爻;「逐爻全标」每爻都列,支 / 五行即本宫纯卦该爻;
//   流派:选一派 = 套该派预设(LIUYAO_PRESETS 的覆盖项)、这一卦的事实(占测事项 / 用神手选 / 本命)不改 —— 与页面换派同一函数;
//   扩展神煞:开 = 出断易天机扩展神煞;关 = 不出。
jest.mock('../request', ()=>({ __esModule: true, default: jest.fn(async ()=>null) }));
import { mergeOptionsIntoPayload, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateCaseTechniqueSnapshot } from '../aiAnalysisContext/regenCase';
import { buildLinesGua } from '../../components/guazhan/main/gua';
import { buildGuaSnapshotText } from '../../components/guazhan/GuaZhanMain';
import { normalizeLiuyaoSettings, applyPreset, LIUYAO_PRESETS } from '../../components/gua/liuyaoSchools';
import { buildCaseSnapshotFields } from '../aiAnalysisContext/recordFields';

const NONGLI = { birth: '2026-03-10 10:00:00', yearJieqi: '丙午', yearGanZi: '丙午', monthGanZi: '辛卯', dayGanZi: '甲子', timeGanZi: '己巳', time: '己巳' };
const RECORD = { cid: 'case-sixyao-gf', divTime: '2026-03-10 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' };
const fieldOf = (name)=>getTechniqueSettingsSchema('sixyao').fields.find((f)=>f.name === name);
const guaOf = (lines, s)=>({ ...buildLinesGua(lines, [], NONGLI), liuyaoSettings: normalizeLiuyaoSettings(s || null) });
async function snap(lines, gear, saved){
	const payload = mergeOptionsIntoPayload({ gua: guaOf(lines, saved) }, 'sixyao', gear);
	return `${await regenerateCaseTechniqueSnapshot(RECORD, 'sixyao', payload)}`;
}
const yaoRows = (txt)=>txt.split('\n').filter((l)=>/^\| 第\d爻 \|/.test(l)).map((l)=>{ const c = l.split('|').map((x)=>x.trim()); return { pos: Number(c[1].replace(/\D/g, '')), zhi: c[3], shiYing: c[6], fu: c[9] }; });

// 八纯卦(下→上爻 1 阳 0 阴)与若干一世 / 二世卦:世爻地支覆盖十二支里的多组
const PURE = { 乾: [1, 1, 1, 1, 1, 1], 坤: [0, 0, 0, 0, 0, 0], 震: [1, 0, 0, 1, 0, 0], 巽: [0, 1, 1, 0, 1, 1], 坎: [0, 1, 0, 0, 1, 0], 离: [1, 0, 1, 1, 0, 1], 艮: [0, 0, 1, 0, 0, 1], 兑: [1, 1, 0, 1, 1, 0] };
const SAMPLES = [PURE.乾, PURE.坤, PURE.震, PURE.巽, PURE.坎, PURE.离, PURE.艮, PURE.兑, [0, 1, 1, 1, 1, 1], [0, 0, 1, 1, 1, 1], [1, 0, 0, 0, 0, 0], [1, 1, 0, 0, 0, 0]];
const SHISHEN_STD = { 子: 1, 午: 1, 丑: 2, 未: 2, 寅: 3, 申: 3, 卯: 4, 酉: 4, 辰: 5, 戌: 5, 巳: 6, 亥: 6 };
const SHISHEN_LCF = { 亥: 1, 子: 1, 丑: 2, 戌: 2, 寅: 3, 申: 3, 卯: 4, 酉: 4, 辰: 5, 未: 5, 巳: 6, 午: 6 };
const shiShenLine = (txt)=>{ const m = /^世身：第(\d)爻/m.exec(txt); return m ? Number(m[1]) : null; };

beforeEach(()=>{ window.localStorage.clear(); });

describe('六爻世身逐档', ()=>{
	test('六爻世身逐档:子午持世身居初(标准)/ 亥子持世身居初(李淳风)/ 不用', async ()=>{
		expect(fieldOf('shishen').options.map((o)=>o.value)).toEqual(['off', 'standard', 'lichunfeng']);
		let differ = 0;
		for(const lines of SAMPLES){
			const std = await snap(lines, { shishen: 'standard' });
			const shi = yaoRows(std).find((r)=>r.shiYing === '世');
			expect(shiShenLine(std)).toBe(SHISHEN_STD[shi.zhi]);
			const lcf = await snap(lines, { shishen: 'lichunfeng' });
			expect(shiShenLine(lcf)).toBe(SHISHEN_LCF[shi.zhi]);
			if(SHISHEN_STD[shi.zhi] !== SHISHEN_LCF[shi.zhi]){ differ += 1; }
			expect(shiShenLine(await snap(lines, { shishen: 'off' }))).toBe(null);
		}
		expect(differ).toBeGreaterThan(0);   // 两法真分得开
	});
});

describe('六爻飞伏逐档', ()=>{
	test('六爻飞伏逐档:逐爻全标 = 每爻伏本宫纯卦同位之爻;仅缺用神取 ≡ 页面同档', async ()=>{
		expect(fieldOf('fushen').options.map((o)=>o.value)).toEqual(['missing', 'all']);
		// 天风姤(乾宫一世):本宫纯卦乾为天
		const gou = [0, 1, 1, 1, 1, 1];
		const pureRows = yaoRows(await snap(PURE.乾, {}));
		const all = yaoRows(await snap(gou, { fushen: 'all' }));
		expect(all.length).toBe(6);
		all.forEach((r)=>{
			const p = pureRows.find((x)=>x.pos === r.pos);
			expect(`${r.pos}:${r.fu.indexOf(p.zhi) >= 0}`).toBe(`${r.pos}:true`);
		});
		const missing = await snap(gou, { fushen: 'missing' });
		const page = buildGuaSnapshotText(buildCaseSnapshotFields(RECORD), { ...guaOf(gou), liuyaoSettings: normalizeLiuyaoSettings({ fushen: 'missing' }) });
		expect(yaoRows(missing)).toEqual(yaoRows(page));
		expect(yaoRows(missing).filter((r)=>r.fu !== '—').length).toBeLessThan(6);
	});
});

describe('六爻流派逐档', ()=>{
	test('六爻流派逐档:选一派 = 套该派预设、这一卦的事实不改(快照 ≡ 以该派预设重算);流派行写该派名;各派两两不同', async ()=>{
		const vals = fieldOf('school').options.map((o)=>o.value);
		const saved = { askType: 'wealth', benming: '午' };
		const texts = {};
		for(const v of vals){
			const got = await snap([0, 1, 1, 1, 1, 1], { school: v }, saved);
			const base = normalizeLiuyaoSettings(saved);
			const want = LIUYAO_PRESETS[v] ? { ...applyPreset(v, base), askType: base.askType, benming: base.benming, ...(base.yongOverride !== undefined ? { yongOverride: base.yongOverride } : {}) } : { ...base, school: v };
			const page = buildGuaSnapshotText(buildCaseSnapshotFields(RECORD), { ...guaOf([0, 1, 1, 1, 1, 1]), liuyaoSettings: want });
			const cut = (t)=>t.split('\n\n[断诀命中]')[0];
			expect(`${v}\n${cut(got)}`).toBe(`${v}\n${cut(page)}`);
			if(LIUYAO_PRESETS[v]){ expect(got).toContain(`流派：${LIUYAO_PRESETS[v].label}`); }
			texts[v] = cut(got);
		}
		expect(new Set(Object.values(texts)).size).toBe(vals.length);
	});
});

describe('六爻扩展神煞开关', ()=>{
	test('六爻扩展神煞开关:开 = 出扩展神煞;关 = 不出', async ()=>{
		const on = await snap(PURE.乾, { shenshaExOn: 1 });
		const off = await snap(PURE.乾, { shenshaExOn: 0 });
		expect(on).not.toBe(off);
		const exLines = (t)=>t.split('\n').filter((l)=>/^扩展\/月令神煞：/.test(l));   // 快照行首「扩展/月令神煞：」
		expect(exLines(on).length).toBeGreaterThan(0);
		expect(exLines(off).length).toBe(0);
	});
});
