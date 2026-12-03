// 六壬 / 金口诀「十二长生」加十干长生:
// 依《三命通会》卷二〈论天干阴阳生死〉逐干的生死位(甲生亥死午、乙生午死亥、丙戊生寅死酉、丁己生酉死寅、
// 庚生巳死子、辛生子死巳、壬生申死卯、癸生卯死申),阳干顺行、阴干逆行;缺省仍是五行长生,五行长生一格不变。
import {
	ZSList, ZhangSheng, ZHANGSHENG_GANS, zhangShengBranchOf, zhangShengPhaseOf, zhangShengKeyLabel,
	isZhangShengGanKey, resolveZhangShengKey, zhangShengKeyShort,
} from '../LRZhangSheng';
import { changShengOf } from '../../../utils/baziLunarLocal';
import { jinKouPhaseTable } from '../../jinkou/calc/layers';
import { buildLiuRengZhangShengRows } from '../../lrzhan/main/panData';

const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const BOOK = { 甲: ['亥', '午'], 乙: ['午', '亥'], 丙: ['寅', '酉'], 丁: ['酉', '寅'], 戊: ['寅', '酉'], 己: ['酉', '寅'], 庚: ['巳', '子'], 辛: ['子', '巳'], 壬: ['申', '卯'], 癸: ['卯', '申'] };

describe('十干长生查表', () => {
	it('逐干的长生 / 死位与《三命通会》卷二所列相同', () => {
		ZHANGSHENG_GANS.forEach((g) => {
			expect([g, zhangShengBranchOf(g, '长生'), zhangShengBranchOf(g, '死')]).toEqual([g, BOOK[g][0], BOOK[g][1]]);
		});
	});
	it('阳干顺行、阴干逆行:相邻长生位相差一支,方向随阴阳', () => {
		ZHANGSHENG_GANS.forEach((g, gi) => {
			const step = gi % 2 === 0 ? 1 : -1;
			for(let i = 1; i < 12; i++){
				const prev = ZHI.indexOf(zhangShengBranchOf(g, ZSList[i - 1]));
				const cur = ZHI.indexOf(zhangShengBranchOf(g, ZSList[i]));
				expect(((cur - prev) % 12 + 12) % 12).toBe(((step % 12) + 12) % 12);
			}
		});
	});
	it('与八字引擎「阳顺阴逆」档(changShengOf 第三参 2)120 格逐格相同 —— 同一口径两处不分叉', () => {
		ZHANGSHENG_GANS.forEach((g) => {
			ZHI.forEach((z) => { expect(`${g}${z}:${zhangShengPhaseOf(g, z)}`).toBe(`${g}${z}:${changShengOf(g, z, 2)}`); });
		});
	});
	it('五行长生不变:五行键仍逐格等于原 wxphase 表', () => {
		['木', '火', '土', '金', '水'].forEach((wx) => {
			ZSList.forEach((p) => { expect(zhangShengBranchOf(wx, p)).toBe(ZhangSheng.wxphase[`${wx}_${p}`]); });
		});
	});
	it('表名短名:天干写「乙干」(不与五行的「木」混),五行原样', () => {
		expect(zhangShengKeyShort('乙')).toBe('乙干');
		expect(zhangShengKeyShort('木')).toBe('木');
	});
	it('取法名:天干写「十干·乙(阴逆)」,五行原样;只认十个天干', () => {
		expect(zhangShengKeyLabel('甲')).toBe('十干·甲（阳顺）');
		expect(zhangShengKeyLabel('乙')).toBe('十干·乙（阴逆）');
		expect(zhangShengKeyLabel('土')).toBe('土');
		expect(isZhangShengGanKey('癸')).toBe(true);
		expect(isZhangShengGanKey('土')).toBe(false);
		expect(isZhangShengGanKey('auto_gan')).toBe(false);
	});
});

describe('存值 → 查表键(页面与 AI 无头重算同一取法)', () => {
	it('auto = 日干五行;auto_gan = 日干本身;手选原样', () => {
		expect(resolveZhangShengKey('auto', '乙')).toBe('木');
		expect(resolveZhangShengKey(undefined, '庚')).toBe('金');
		expect(resolveZhangShengKey('auto_gan', '乙')).toBe('乙');
		expect(resolveZhangShengKey('丁', '甲')).toBe('丁');
		expect(resolveZhangShengKey('水', '甲')).toBe('水');
		expect(resolveZhangShengKey('auto_gan', '', '土')).toBe('土');
	});
	it('AI 无头 resolveZhangshengElem 与页面 resolveZhangShengKey 逐值一致', () => {
		jest.isolateModules(() => {
			jest.doMock('../../../utils/request', () => ({ __esModule: true, default: jest.fn(async () => ({ Result: {} })) }));
			const { resolveZhangshengElem } = require('../../../utils/aiAnalysisContext');
			const choices = [undefined, 'auto', 'auto_gan', '木', '土', '甲', '乙', '癸'];
			ZHANGSHENG_GANS.forEach((g) => {
				choices.forEach((c) => {
					expect(`${c}@${g}:${resolveZhangshengElem(c, { nongli: { dayGanZi: `${g}子` } })}`).toBe(`${c}@${g}:${resolveZhangShengKey(c, g)}`);
				});
			});
		});
	});
});

describe('金口诀「自动·十干」在建档整形与齿轮基线两头对得上', () => {
	it('AI 建事盘给 auto_gan → 页面形状 wuxingAuto = gan;页面存档 wuxingAuto = gan → 齿轮基线显示 auto_gan', async () => {
		const { shapeCasePayloadLikePage } = require('../../../utils/aiTools/casePageShape');
		const shaped = await shapeCasePayloadLikePage('jinkou', { wuxing: 'auto_gan', diFen: '子' }, { cid: 't', divTime: '2026-01-01 10:00:00', zone: '+08:00' });
		expect(shaped.ok).toBe(true);
		expect(shaped.payload.wuxingAuto).toBe('gan');
		const TMS = require('../../../utils/techniqueMountSettings');
		const schema = TMS.getTechniqueSettingsSchema('jinkou');
		expect(schema.baselineSource({ wuxing: '乙', wuxingAuto: 'gan' }).wuxing).toBe('auto_gan');
		expect(schema.baselineSource({ wuxing: '木', wuxingAuto: true }).wuxing).toBe('auto');
		expect(schema.baselineSource({ wuxing: '乙', wuxingAuto: false }).wuxing).toBe('乙');
	});
});

describe('两页与快照都走这张表', () => {
	it('六壬快照 [十二长生] 行:乙 = 长生午、沐浴巳 … 逆行', () => {
		const rows = buildLiuRengZhangShengRows('乙');
		expect(rows[2]).toBe('| 长生 | 午 |');
		expect(rows[3]).toBe('| 沐浴 | 巳 |');
		expect(rows[2 + 7]).toBe('| 死 | 亥 |');
	});
	it('金口诀十二长生表:天干键走十干长生,不随「土长生」流派;五行键照旧随流派', () => {
		expect(jinKouPhaseTable('戊', 'shen').长生).toBe('寅');
		expect(jinKouPhaseTable('戊', 'yin').长生).toBe('寅');
		expect(jinKouPhaseTable('己', 'shen').长生).toBe('酉');
		expect(jinKouPhaseTable('己', 'shen').沐浴).toBe('申');
		expect(jinKouPhaseTable('土', 'shen').长生).toBe('申');
		expect(jinKouPhaseTable('土', 'yin').长生).toBe('寅');
	});
});
