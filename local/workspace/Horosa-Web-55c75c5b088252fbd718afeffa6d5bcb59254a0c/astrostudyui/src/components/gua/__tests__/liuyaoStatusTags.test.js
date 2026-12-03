// 六爻装卦表「状态」格:页面装卦表与 AI 快照同一份判据与次序(liuyaoStatusTags)。
// 长生按「长生用法」(全十二宫 / 只生旺墓绝 / 不标),月破带当月 / 长期,暗动与余气强照列。
jest.mock('../../../utils/request', ()=>({ __esModule: true, default: jest.fn(async ()=>null) }));
import { liuyaoStatusTags } from '../liuyaoStatusTags';
import { mergeOptionsIntoPayload } from '../../../utils/techniqueMountSettings';
import { regenerateCaseTechniqueSnapshot } from '../../../utils/aiAnalysisContext/regenCase';
import { buildLinesGua } from '../../guazhan/main/gua';
import { normalizeLiuyaoSettings } from '../liuyaoSchools';

const Y = { yuePo: true, xunKong: true, voidKind: '真空', ruMu: true, changsheng: '沐浴', anDong: '暗动', sanCeng: ['岁破', '日破', '月破'], yuqiStrong: true };
const texts = (y, s)=>liuyaoStatusTags(y, s).map((x)=>x.t);

test('次序与内容:月破(当月 / 长期)→ 旬空 / 真空 → 入墓 → 长生位 → 暗动 → 岁破 / 日破 → 余气强', ()=>{
	expect(texts(Y, { changshengUse: 'full12', yuepoMode: 'inMonth' })).toEqual(['月破·当月', '真空', '入墓', '沐浴', '暗动', '岁破', '日破', '余气强']);
	expect(texts(Y, { yuepoMode: 'always' })[0]).toBe('月破·长期');
});
test('长生用法:全十二宫列出任一位;只生旺墓绝时沐浴不列、帝旺照列;不标时一律不列;缺省 = 全十二宫', ()=>{
	expect(texts({ changsheng: '沐浴' }, {})).toEqual(['沐浴']);
	expect(texts({ changsheng: '沐浴' }, { changshengUse: 'four' })).toEqual([]);
	expect(texts({ changsheng: '帝旺' }, { changshengUse: 'four' })).toEqual(['帝旺']);
	expect(texts({ changsheng: '帝旺' }, { changshengUse: 'off' })).toEqual([]);
});
test('页面上色口径:真空 danger、旬空 accent、长生帝旺 jade、墓绝死病 danger、其余 muted', ()=>{
	const tone = (y, s)=>liuyaoStatusTags(y, s).map((x)=>`${x.t}:${x.tone}`);
	expect(tone({ xunKong: true }, {})).toEqual(['旬空:accent']);
	expect(tone({ xunKong: true, voidKind: '真空' }, {})).toEqual(['真空:danger']);
	expect(tone({ changsheng: '帝旺' }, {})).toEqual(['帝旺:jade']);
	expect(tone({ changsheng: '病' }, {})).toEqual(['病:danger']);
	expect(tone({ changsheng: '冠带' }, {})).toEqual(['冠带:muted']);
});

describe('快照状态列随「长生用法」:与页面同一判据', ()=>{
	const NONGLI = { birth: '2026-03-10 10:00:00', yearJieqi: '丙午', yearGanZi: '丙午', monthGanZi: '辛卯', dayGanZi: '甲子', timeGanZi: '己巳', time: '己巳' };
	const RECORD = { cid: 'case-sixyao-st', divTime: '2026-03-10 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' };
	const ALL = ['长生', '沐浴', '冠带', '临官', '帝旺', '衰', '病', '死', '墓', '绝', '胎', '养'];
	const stagesIn = async (use)=>{
		const gua = { ...buildLinesGua([1, 1, 1, 1, 1, 1], [], NONGLI), liuyaoSettings: normalizeLiuyaoSettings({ changshengUse: use }) };
		const txt = `${await regenerateCaseTechniqueSnapshot(RECORD, 'sixyao', mergeOptionsIntoPayload({ gua }, 'sixyao', {}))}`;
		return txt.split('\n').filter((l)=>/^\| 第\d爻 \|/.test(l)).map((l)=>l.split('|')[8].trim().split(',').filter((t)=>ALL.includes(t))).flat();
	};
	test('全十二宫:乾为天六爻在甲子日各有其长生位;只生旺墓绝:只剩这四类;不标:没有', async ()=>{
		const full = await stagesIn('full12');
		expect(full.length).toBe(6);
		expect(full.some((t)=>!['长生', '帝旺', '墓', '绝'].includes(t))).toBe(true);
		const four = await stagesIn('four');
		expect(four.every((t)=>['长生', '帝旺', '墓', '绝'].includes(t))).toBe(true);
		expect(four.length).toBeLessThan(full.length);
		expect(await stagesIn('off')).toEqual([]);
	});
});
