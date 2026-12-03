// 塔罗实体牌局:用户用自己的牌抽出、按牌阵位序报出牌面 —— 引擎只按报出的牌成阵,不洗牌、不补牌;
// 认牌名按本牌组的叫法(托特的「骑士」= 韦特的国王);张数 / 牌池 / 指示牌 / 开钥逐条核。页面录入与外部 AI 报牌面共用这一份。
import { parseCardRef, resolveCardRef, resolveDrawnInput, drawnFits } from '../engine/manualDraw';
import { buildReading } from '../engine/reading';
import { getDeckCards } from '../engine/deckRegistry';
import { buildReadingText } from '../engine/reportText';
import { computeTimingLines } from '../engine/timingMethods';
import { buildTarotSnapshotForFields } from '../main/snapshot';

const sidOf = (deck, ref)=>{ const r = resolveCardRef(deck, ref); return r.ok ? r.card.sid : `ERR:${r.message}`; };

test('朝向:中文朝向词可紧贴,英文与单字「正」须隔开(The Emperor 的 r、正义的正不是朝向)', ()=>{
	expect(parseCardRef('权杖五逆')).toEqual({ ref: '权杖五', reversed: true });
	expect(parseCardRef('权杖五 (逆位)')).toEqual({ ref: '权杖五', reversed: true });
	expect(parseCardRef('逆位 愚者')).toEqual({ ref: '愚者', reversed: true });
	expect(parseCardRef('Five of Wands reversed')).toEqual({ ref: 'Five of Wands', reversed: true });
	expect(parseCardRef('The Emperor')).toEqual({ ref: 'The Emperor', reversed: undefined });
	expect(parseCardRef('正义')).toEqual({ ref: '正义', reversed: undefined });
	expect(parseCardRef('正义 正位')).toEqual({ ref: '正义', reversed: false });
	expect(parseCardRef({ card: 'wands_05', reversed: true })).toEqual({ ref: 'wands_05', reversed: true });
});

test('认牌名:sid / 中英文 / 数字写法 / 花色别名;各派位阶按本牌组叫法优先', ()=>{
	['wands_05', '权杖五', '权杖5', '五权杖', 'Five of Wands', '5 of wands', '棒5'].forEach((n)=>expect(sidOf('rws', n)).toBe('wands_05'));
	expect(sidOf('rws', '权杖王牌')).toBe('wands_01');
	expect(sidOf('rws', '星币国王')).toBe('pentacles_king');
	expect(sidOf('rws', '钱币国王')).toBe('pentacles_king');
	expect(sidOf('rws', 'King of Pentacles')).toBe('pentacles_king');
	expect(sidOf('rws', '权杖骑士')).toBe('wands_knight');
	expect(sidOf('thoth', '权杖骑士')).toBe('wands_king');   // 托特的骑士 = 韦特的国王(本牌组显示名优先)
	expect(sidOf('thoth', '权杖王子')).toBe('wands_knight');
	expect(sidOf('thoth', '权杖国王')).toBe('wands_king');   // 通行名退一层也认得
	expect(sidOf('rws', 'The Emperor')).toBe('the_emperor');
	expect(sidOf('rws', '愚者')).toBe('the_fool');
	expect(sidOf('lenormand', '骑士')).toBe('lenormand_01');
	expect(resolveCardRef('rws', '不存在的牌').ok).toBe(false);
	expect(resolveCardRef('wirth', '权杖五').ok).toBe(false);   // 二十二张大牌的牌组里没有小牌
});

test('成阵:牌面与朝向照报;种子留空;余牌没报 = 牌底牌 / 切牌 / 大牌加盖不出、逆位产生法不改朝向', ()=>{
	const r = resolveDrawnInput('rws', 'three', ['愚者', '权杖五 逆', '圣杯王后'], {});
	expect(r.ok).toBe(true);
	const settings = { reversals: true, showBottomCard: true, showCutCard: true, majorsOverlay: true, reversalGen: 'all', drawn: r.drawn };
	const reading = buildReading('rws', 'three', 'ignored-seed', settings);
	expect(reading.manual).toBe(true);
	expect(reading.seed).toBe('');
	expect(reading.draws.map((d)=>[d.card.sid, d.isReversed])).toEqual([['the_fool', false], ['wands_05', true], ['cups_queen', false]]);
	expect(reading.bottomCard).toBeNull();
	expect(reading.cutCard).toBeNull();
	expect(reading.restIds).toEqual([]);
	expect(reading.draws.some((d)=>d.overlay)).toBe(false);
	const txt = buildReadingText(reading, '');
	expect(txt).toContain('实体牌:按报出的牌面成阵');
	expect(txt).not.toContain('种子:');
	// 逆位关(本牌组不读逆位)→ 报的逆位一律正读
	expect(buildReading('rws', 'three', '', { reversals: false, drawn: r.drawn }).draws[1].isReversed).toBe(false);
	// 要从余牌另取 / 再翻的计时法不替用户编牌
	const lines = computeTimingLines(reading, getDeckCards('rws'), 'major_number', {});
	expect(lines.join('')).toContain('实体牌局');
	expect(computeTimingLines(reading, getDeckCards('rws'), 'suit_unit', {}).length).toBe(3);
});

test('核验:张数 / 重复 / 指示牌 / 开钥 / 大牌子集阵 / 单张逆位占卜的翻牌顺序', ()=>{
	const ids = (names, deck = 'rws', spread = 'three')=>resolveDrawnInput(deck, spread, names, {}).drawn;
	expect(drawnFits('rws', 'three', ids(['愚者', '魔术师']), {}).message).toContain('要 3 张');
	expect(drawnFits('rws', 'three', ids(['愚者', '魔术师', '愚者']), {}).message).toContain('报了两次');
	const sig = { mode: 'manual', manualId: 'wands_king' };
	expect(drawnFits('rws', 'three', ids(['愚者', '魔术师', '权杖国王']), { sig }).message).toContain('指示牌');
	expect(drawnFits('golden_dawn', 'opening_of_key', ids(['愚者'], 'golden_dawn', 'single'), {}).message).toContain('开钥');
	const seven = ['愚者', '魔术师', '女祭司', '皇后', '皇帝', '教皇', '权杖五'];
	expect(drawnFits('rws', 'causal7', ids(seven, 'rws', 'single'), {}).message).toContain('只用大牌');
	const fr = (names)=>drawnFits('rws', 'first_reversal', resolveDrawnInput('rws', 'first_reversal', names, {}).drawn, { reversals: true });
	expect(fr(['愚者', '魔术师 逆']).ok).toBe(true);
	expect(fr(['愚者 逆', '魔术师']).message).toContain('不该再翻');
	expect(fr(['愚者', '魔术师']).message).toContain('第一张逆位');
	const first = buildReading('rws', 'first_reversal', '', { reversals: true, drawn: resolveDrawnInput('rws', 'first_reversal', ['愚者', '魔术师', '女祭司 逆'], {}).drawn });
	expect(first.firstReversal.count).toBe(3);
	expect(first.draws[0].card.sid).toBe('high_priestess');
});

test('快照:存档 options.drawn 不带种子也照牌面重排;挂载无头路径同一条', async ()=>{
	const drawn = resolveDrawnInput('rws', 'three', ['愚者', '权杖五 逆', '圣杯王后'], {}).drawn;
	const txt = await buildTarotSnapshotForFields({}, { deckId: 'rws', spreadType: 'three', seed: '', drawn, settings: { reversals: true }, question: '问事业', noPageFallback: true });
	expect(txt).toContain('实体牌');
	expect(txt).toContain('权杖五');
	expect(await buildTarotSnapshotForFields({}, { deckId: 'rws', spreadType: 'three', seed: '', noPageFallback: true })).toBe('');
});
