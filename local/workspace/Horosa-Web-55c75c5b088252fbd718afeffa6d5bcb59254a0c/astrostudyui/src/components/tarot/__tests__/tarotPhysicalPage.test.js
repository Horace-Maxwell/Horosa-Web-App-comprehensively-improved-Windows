// 塔罗页「实体牌(逐张录入)」:录入格 → 排出 → 存档冻结牌面(种子留空)→ 载入原样复现并回填录入格;
// 改判读设置照牌面重排;换牌阵放不下就清掉让用户重录;韦特 ↔ 托特按同一张牌换名,换到没有这张牌的牌组即作废。
// 外部 AI 报牌面(cast_divination_case caseType=tarot)存下的事盘与此同形,载入同样走这条。
var mockSaved = null;
jest.mock('../../../utils/kentangCaseSave', () => ({
	openKentangCaseDrawer: jest.fn((arg) => { global.__tarotSaved = arg; }),
	getKentangSavedCasePayload: jest.fn(() => mockSaved),
}));
jest.mock('../../../utils/moduleAiSnapshot', () => ({ saveModuleAISnapshot: jest.fn(), saveModuleAISnapshotLazy: jest.fn() }));
import { message } from 'antd';
import TarotMain from '../TarotMain';

const mk = (extra) => {
	const i = new TarotMain({ fields: null, dispatch: () => {} });
	i.state = { ...i.state, ...(extra || {}) };
	i.setState = (patch, cb) => { i.state = { ...i.state, ...(typeof patch === 'function' ? patch(i.state) : patch) }; if (cb) cb(); };
	return i;
};
const sids = (r) => r.draws.map((d) => `${d.card.sid}${d.isReversed ? '~' : ''}`);
beforeEach(() => { jest.spyOn(message, 'info').mockImplementation(() => {}); jest.spyOn(message, 'warning').mockImplementation(() => {}); });
afterEach(() => jest.restoreAllMocks());

test('🔴 录入不齐不排(提示第几张);录齐排出 = 报的牌面,种子留空;存档冻结 drawn', () => {
	const a = mk({ deckId: 'rws', spreadType: 'three', useReversals: true, seedMode: 'physical' });
	a.setDrawnInput(0, { sid: 'the_fool' });
	a.drawCards();
	expect(message.warning).toHaveBeenCalledWith(expect.stringContaining('第 2 张'));
	expect(a.state.reading).toBeNull();
	a.setDrawnInput(1, { sid: 'wands_05', reversed: true });
	a.setDrawnInput(2, { sid: 'cups_queen' });
	a.drawCards();
	expect(sids(a.state.reading)).toEqual(['the_fool', 'wands_05~', 'cups_queen']);
	expect(a.state.lastSeed).toBe('');
	expect(a.getQuickDockConfig().primary.label).toBe('排出');
	a.clickSaveCase();
	const o = global.__tarotSaved.payload.options;
	expect([o.seedMode, o.seed]).toEqual(['physical', '']);
	expect(o.drawn.map((d) => d.reversed)).toEqual([false, true, false]);
	// 载入:牌面原样复现、录入格回填、来源切回实体牌
	mockSaved = { caseVersion: 'p1', payload: global.__tarotSaved.payload };
	const b = mk({ seedMode: 'random' });
	expect(b.restoreFromCurrentCase(true)).toBe(true);
	expect(b.state.seedMode).toBe('physical');
	expect(sids(b.state.reading)).toEqual(['the_fool', 'wands_05~', 'cups_queen']);
	expect(b.state.drawnInput.map((v) => v.sid)).toEqual(['the_fool', 'wands_05', 'cups_queen']);
	// 改判读设置:照牌面重排,不洗牌
	b.changeSetting({ meaningSystem: 'waite' });
	expect(sids(b.state.reading)).toEqual(['the_fool', 'wands_05~', 'cups_queen']);
	// 「锁定复现」对实体牌局无意义:提示、不改种子来源
	b.clickReproduce();
	expect(b.state.seedMode).toBe('physical');
});

test('换牌阵放不下 → 清掉牌面并提示重录;换到托特同一张牌换名,换到雷诺曼作废', () => {
	const a = mk({ deckId: 'rws', spreadType: 'three', useReversals: true, seedMode: 'physical', drawnInput: [{ sid: 'the_fool' }, { sid: 'wands_king' }, { sid: 'cups_queen' }] });
	a.drawCards();
	a.changeDeck('thoth');
	expect(a.state.reading.draws[1].card.sid).toBe('wands_king');
	expect(a.cardLabel(a.state.reading.draws[1].card)).toBe('权杖骑士');   // 托特的叫法
	a.changeSpread('celtic');
	expect(a.state.reading).toBeNull();
	expect(message.info).toHaveBeenCalledWith(expect.stringContaining('要 10 张'));
	const b = mk({ deckId: 'rws', spreadType: 'three', useReversals: true, seedMode: 'physical', drawnInput: [{ sid: 'the_fool' }, { sid: 'wands_king' }, { sid: 'cups_queen' }] });
	b.drawCards();
	b.changeDeck('lenormand');
	expect(b.state.drawn).toBeNull();
	expect(b.state.drawnInput.every((v) => !v.sid)).toBe(true);
});

test('改回随机 / 种子抽牌:实体牌面作废,照种子洗牌', () => {
	const a = mk({ deckId: 'rws', spreadType: 'three', seedMode: 'physical', drawnInput: [{ sid: 'the_fool' }, { sid: 'wands_king' }, { sid: 'cups_queen' }] });
	a.drawCards();
	a.setState({ seedMode: 'manual', manualSeed: 'x1' });
	a.drawCards();
	expect(a.state.drawn).toBeNull();
	expect(a.state.lastSeed).toBe('x1');
	expect(a.state.reading.manual).toBe(false);
});

test('🔴 换牌阵:录入格截到新牌阵的张数;单张逆位占卜只留到最后一张选了牌的那一格;多翻的一格能删', () => {
	const i = mk({ seedMode: 'physical', spreadType: 'three', drawnInput: [{ sid: 'a' }, { sid: 'b' }, { sid: 'c' }] });
	i.applyRecompute = () => {};
	i.changeSpread('single');
	expect(i.state.drawnInput).toEqual([{ sid: 'a' }]);
	i.state.drawnInput = [{ sid: 'a' }, {}, { sid: 'c' }, {}, {}];
	i.changeSpread('first_reversal');
	expect(i.state.drawnInput).toEqual([{ sid: 'a' }, {}, { sid: 'c' }]);
	i.removeDrawnRow(1);
	expect(i.state.drawnInput).toEqual([{ sid: 'a' }, { sid: 'c' }]);
});
