// 塔罗挂载齿轮(判读层十五项)的语义证:每一档经挂载合并(mergeOptionsIntoPayload)→ 无头重算
// (regenerateCaseTechniqueSnapshot 'tarot')→ 快照正文,与「同一副牌、同一牌阵、同一种子,页面设置取这一档」时
// 引擎直出的正文(buildReading + buildReadingText,页面与导出同一出口)逐字相等 —— 齿轮档 ≡ 页面同名档;
// 「随档」= 存档里存的那一档;各档两两不同(在该档生效的条件下:逆位开、元素尊位开、进阶对应开、大牌数字法、开钥阵);
// 齿轮标签与页面 / 引擎标签同名(逆位读法取引擎 REVERSAL_TEMPLATES、定局法取 YESNO_MODE_LABEL、计时法取 TIMING_METHOD_LABEL)。
// 各档本身的判读语义由引擎测试锁(tarotReversalSystem 等);本文件锁「齿轮拨到哪一档,AI 读到的就是页面那一档」。
import { mergeOptionsIntoPayload, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateCaseTechniqueSnapshot } from '../aiAnalysisContext/regenCase';
import { buildReading } from '../../components/tarot/engine/reading';
import { buildReadingText } from '../../components/tarot/engine/reportText';
import { REVERSAL_TEMPLATES } from '../../components/tarot/engine/reversalModes';

const REC = { cid: 'tarot-sem', name: 'QA', divTime: '2026-11-29 20:00:00', zone: '+08:00', lat: '39n54', lon: '116e23', gpsLat: 39.9, gpsLon: 116.4 };
const QUESTION = '这件事能成吗';
// 黄金黎明牌组:有变体 / 进阶对应 / 尊位 / 开钥能力;凯尔特十字有交叉位。种子选的这一局抽到愚人与审判(三元素大牌,
// 现代行星注只加在这三张上)、十张里四张逆位(逆位读法 / 定局法各档才分得开)
const BASE = { deckId: 'golden_dawn', spreadType: 'celtic', seed: '20261129-17', question: QUESTION };
const BASE_SETTINGS = { reversals: true, showCorrespondences: true, dignities: false };

const fieldOf = (name)=>(getTechniqueSettingsSchema('tarot').fields || []).find((f)=>f.name === name);
const valuesOf = (name)=>fieldOf(name).options.map((o)=>o.value);
const BOOL_KEYS = ['dignities', 'suitElementSwap', 'astroModern', 'crossingUpright'];
// 齿轮档 → 页面设置值(开关 1/0 → 布尔,其余原值)
const pageValue = (name, v)=>(BOOL_KEYS.includes(name) ? (v === 1 || v === '1') : v);

async function viaGear(gear, settings){
	const stored = { module: 'tarot', options: { ...BASE, ...(settings && settings.__base ? settings.__base : {}), settings: { ...BASE_SETTINGS, ...(settings || {}) } } };
	delete stored.options.settings.__base;
	const merged = mergeOptionsIntoPayload(stored, 'tarot', gear);
	return regenerateCaseTechniqueSnapshot(REC, 'tarot', merged);
}
function direct(settings){
	const base = settings && settings.__base ? settings.__base : {};
	const s = { ...BASE_SETTINGS, ...(settings || {}) }; delete s.__base;
	const o = { ...BASE, ...base };
	return buildReadingText(buildReading(o.deckId, o.spreadType, `${o.seed}`, { ...s, question: o.question }), o.question);
}

// 每项生效所需的上下文(其余照 BASE_SETTINGS)
const CONTEXT = {
	edVersion: { dignities: true },
	timingUnit: { timingMethod: 'major_number' },
	ookTable: { __base: { spreadType: 'opening_of_key' }, sig: { mode: 'etteilla', gender: 'male' } },
	dignities: {}, suitElementSwap: { dignities: true },
};

beforeEach(()=>{ window.localStorage.clear(); });

describe('塔罗挂载齿轮:每档 ≡ 页面同名档(快照逐字相等),随档 = 存档那档,各档两两不同', ()=>{
	const NAMES = (getTechniqueSettingsSchema('tarot').fields || []).map((f)=>f.name);
	test('齿轮恰是判读层这十五项(牌面键不入)', ()=>{
		expect(NAMES.slice().sort()).toEqual(['astroModern', 'courtElementSystem', 'courtZodiacSystem', 'crossingUpright', 'dignities', 'edVersion',
			'meaningSystem', 'ookTable', 'quintMode', 'reversalMode', 'suitElementSwap', 'timingMethod', 'timingUnit', 'variant', 'verdictMode'].sort());
	});
	NAMES.forEach((name)=>{
		test(`塔罗齿轮语义·${name} 逐档`, async ()=>{
			const ctx = CONTEXT[name] || {};
			const vals = valuesOf(name);
			const nonBlank = vals.filter((v)=>v !== '');
			const texts = {};
			for(const v of nonBlank){
				const got = await viaGear({ [name]: v }, ctx);
				const want = direct({ ...ctx, [name]: pageValue(name, v) });
				expect(`${name}=${v}\n${got}`).toBe(`${name}=${v}\n${want}`);
				texts[v] = got;
			}
			// 各档两两不同(该档生效的条件下)
			const distinct = new Set(Object.values(texts));
			expect(`${name}:${distinct.size}`).toBe(`${name}:${nonBlank.length}`);
			// 随档 = 存档里存的那一档(存档取最后一档,确认不是缺省)
			if(vals.includes('')){
				const storedV = nonBlank[nonBlank.length - 1];
				const got = await viaGear({ [name]: '' }, { ...ctx, [name]: pageValue(name, storedV) });
				expect(`${name}=随档\n${got}`).toBe(`${name}=随档\n${direct({ ...ctx, [name]: pageValue(name, storedV) })}`);
			}
		});
	});
});

describe('塔罗齿轮标签与页面 / 引擎同名', ()=>{
	test('逆位读法:各档标签 = 引擎 REVERSAL_TEMPLATES 的 label(预存档 = 页面「预存逆位义」)', ()=>{
		fieldOf('reversalMode').options.filter((o)=>o.value !== '').forEach((o)=>{
			const want = o.value === 'stored' ? '预存逆位义' : REVERSAL_TEMPLATES[o.value].label;
			expect(`${o.value}:${o.label}`).toBe(`${o.value}:${want}`);
		});
	});
});
