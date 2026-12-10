// 研读笔记本的数据层(useNoteStudy):笔记卡上「拿去验证 · 问 AI · 复制带出处」背后那几条路。
// 守:起断语把问法 / 判据写进去、同一处已有就打开那条(同字不同处不认)· 就地问取哪一段原文(本卷 / 换卷途中 / 别的卷 / 我的藏书;
// 卷已不在 ≠ 一时没取到)· 篇名不冒充段号 · 存回按笔记 id · 到 AI 分析接着问带上刚才的问与答 · 别的卷复制出处不缺版本与许可。
jest.mock('../../../services/dianji', ()=>({ fetchDianjiChapter: jest.fn() }));
jest.mock('../../../utils/verify/verifyStore', ()=>({ ...jest.requireActual('../../../utils/verify/verifyStore'), saveClaim: jest.fn() }));
jest.mock('../../../utils/dianjiCite', ()=>({ ...jest.requireActual('../../../utils/dianjiCite'), citeToAiAnalysis: jest.fn(), saveAiAnswerToNote: jest.fn(), restoreAiAnswerLink: jest.fn() }));
jest.mock('../../../utils/clipboardText', ()=>({ copyTextSmart: jest.fn(async ()=>true) }));
jest.mock('../../../utils/dianjiCiteFormat', ()=>({ ...jest.requireActual('../../../utils/dianjiCiteFormat'), quoteWithCitation: jest.fn((t, src)=>`${t}|${JSON.stringify(src)}`) }));
jest.mock('../../../utils/dianjiAsk', ()=>({ ...jest.requireActual('../../../utils/dianjiAsk'), requestDianjiAsk: jest.fn() }));
jest.mock('../../../utils/dianjiAskInPlace', ()=>({ ...jest.requireActual('../../../utils/dianjiAskInPlace'), askInPlace: jest.fn(async ()=>({ ok: true, answer: 'A', model: 'm', checks: [] })) }));
jest.mock('../../../utils/aiTools/workspaceBridge', ()=>({ getWorkspaceUi: ()=>({}) }));
jest.mock('antd', ()=>({ ...jest.requireActual('antd'), message: { info: jest.fn(), success: jest.fn(), error: jest.fn(), warning: jest.fn(), open: jest.fn(), destroy: jest.fn() } }));

import { fetchDianjiChapter } from '../../../services/dianji';
import { saveClaim } from '../../../utils/verify/verifyStore';
import { citeToAiAnalysis, saveAiAnswerToNote } from '../../../utils/dianjiCite';
import { copyTextSmart } from '../../../utils/clipboardText';
import { requestDianjiAsk } from '../../../utils/dianjiAsk';
import { askInPlace } from '../../../utils/dianjiAskInPlace';
import { COND_NAME } from '../../../utils/verify/claimDraft';
import { blockPlain, displayNumbers, sourceText } from '../reader/blocks';
import useNoteStudy from '../reader/useNoteStudy';
import { message } from 'antd';

const BLOCKS = [{ k: 'h', lv: 1, t: '論天干' }, { k: 'p', t: '甲木參天,脫胎要火。' }, { k: 'p', t: '又曰:脫胎要火。' }];
const OTHER = [{ k: 'h', lv: 1, t: '論地支' }, { k: 'p', t: '陽支動且強。' }];
const book = { id: 'b1', title: '滴天髓', edition: '清刊本', source: { name: '某庫', license: 'CC0' } };
const anchorAt = (para, start, exact)=>({ exact, para, start, end: start + exact.length, prefix: '', suffix: '' });
const note = (over)=>({ id: 'n1', book: 'b1', mine: false, chapter: 0, title: '滴天髓', chapterTitle: '天干', page: '3a', anchor: anchorAt(1, 5, '脫胎要火'), ...over });
const mk = (over = {})=>{
	const openClaim = jest.fn();
	const s = useNoteStudy({
		book, mine: false, idx: 0, ready: true, chapterTitle: '天干', notesApi: { texts: BLOCKS.map(sourceText) }, blocks: BLOCKS, nums: displayNumbers(BLOCKS), plainTexts: BLOCKS.map(blockPlain),
		localChapters: null, verifyClaims: [], citeBase: { title: '滴天髓', author: '', dynasty: '', chapterTitle: '天干', sourceName: '某庫', mine: false },
		citeSrc: (para, at)=>({ here: true, para, at }), citeFormat: 'short', openClaim, ...over,
	});
	return { s, openClaim };
};

beforeEach(()=>{ jest.clearAllMocks(); saveClaim.mockImplementation(({ claim })=>({ ok: true, entry: { id: 'new1', claim } })); });

describe('起断语', ()=>{
	test('问法与卡上填的判据都写进断语;起好了要切页就打开那一条', ()=>{
		const { s, openClaim } = mk();
		expect(s.claimNote(note(), 'rate', true, { technique: 'ziwei', contains: '七杀' }).ok).toBe(true);
		const { claim, source, quote } = saveClaim.mock.calls[0][0];
		expect(claim.statements[0].kind).toBe('rate');
		expect(claim.define[COND_NAME]).toMatchObject({ technique: 'ziwei', contains: '七杀' });
		expect(source).toMatchObject({ book: 'b1', chapter: 0, anchor: note().anchor });
		expect(quote).toBe('脫胎要火');
		expect(openClaim).toHaveBeenCalledWith('new1');
	});
	test('同一处已有断语:不另起,打开那一条;同一卷另一处划了同样的字不算同一处', ()=>{
		const had = { id: 'c1', quote: '脫胎要火', source: { book: 'b1', mine: false, chapter: 0, anchor: note().anchor } };
		const { s, openClaim } = mk({ verifyClaims: [had] });
		expect(s.claimFor(note()).id).toBe('c1');
		expect(s.claimNote(note(), '', true).existed).toBe(true);
		expect(openClaim).toHaveBeenCalledWith('c1');
		expect(saveClaim).not.toHaveBeenCalled();
		const other = note({ id: 'n2', anchor: anchorAt(2, 3, '脫胎要火') });
		expect(s.claimFor(other)).toBe(null);
		expect(s.chapterClaims(other).map((c)=>c.id)).toEqual(['c1']);
		expect(s.chapterClaims(note({ chapter: 4 }))).toEqual([]);
	});
	test('从起断语表单来的(带判据)而同一处已有断语:点的是「先存着」也打开那一条,并说明刚填的没写进去', ()=>{
		const had = { id: 'c1', quote: '脫胎要火', source: { book: 'b1', mine: false, chapter: 0, anchor: note().anchor } };
		const { s, openClaim } = mk({ verifyClaims: [had] });
		expect(s.claimNote(note(), 'rate', false, { technique: 'bazi', contains: '七杀' })).toMatchObject({ ok: true, existed: true });
		expect(openClaim).toHaveBeenCalledWith('c1');
		expect(message.info.mock.calls[0][0]).toContain('刚填的没写进去');
		expect(saveClaim).not.toHaveBeenCalled();
	});
	test('here / category:换卷途中 here 为假;门类给起断语表单定默认技法', ()=>{
		expect(mk().s.here(note())).toBe(true);
		expect(mk({ ready: false }).s.here(note())).toBe(false);
		expect(mk({ book: { ...book, category: '紫微斗数' } }).s.category).toBe('紫微斗数');
	});
	test('断语库满 / 写不进:不算起成', ()=>{
		saveClaim.mockImplementation(()=>({ ok: false, full: true }));
		expect(mk().s.claimNote(note(), '', false).ok).toBe(false);
	});
});

describe('就地问取哪一段', ()=>{
	test('本卷:用阅读器手里的正文,不取卷;篇名上的笔记写「篇名」不冒充段号', async ()=>{
		const { s } = mk();
		const r = await s.ask(note(), 'explain', '');
		expect(fetchDianjiChapter).not.toHaveBeenCalled();
		expect(askInPlace.mock.calls[0][0]).toMatchObject({ paragraph: '甲木參天,脫胎要火。', label: '第 1 段', paraNo: 1, para: 1 });
		expect(r).toMatchObject({ ok: true, label: '第 1 段', labels: ['篇名', '第 1 段', '第 2 段'] });
		await s.ask(note({ anchor: anchorAt(0, 1, '天干') }), 'explain', '');
		expect(askInPlace.mock.calls[1][0]).toMatchObject({ label: '篇名', paraNo: 0, para: 0 });
	});
	test('换卷途中(新一卷还没到):不拿上一卷的正文解析,按需取那一卷', async ()=>{
		fetchDianjiChapter.mockResolvedValue({ idx: 0, blocks: BLOCKS });
		const { s } = mk({ ready: false, plainTexts: OTHER.map(blockPlain), notesApi: { texts: OTHER.map(sourceText) }, blocks: OTHER, nums: displayNumbers(OTHER) });
		const r = await s.ask(note(), 'explain', '');
		expect(fetchDianjiChapter).toHaveBeenCalledWith('b1', 0, 'reading');
		expect(r.ok).toBe(true);
		expect(askInPlace.mock.calls[0][0].paragraph).toBe('甲木參天,脫胎要火。');
	});
	test('别的卷:按需取;卷已不在 → gone(不给重问);一时没取到 → chapter;原文找不回 → lost', async ()=>{
		const { s } = mk();
		fetchDianjiChapter.mockResolvedValueOnce({ idx: 3, blocks: OTHER });
		expect(await s.ask(note({ chapter: 3, anchor: anchorAt(1, 0, '陽支動') }), 'explain', '')).toMatchObject({ ok: true, label: '第 1 段' });
		fetchDianjiChapter.mockRejectedValueOnce(new Error('dianji.chapter.not_found'));
		expect(await s.ask(note({ chapter: 9 }), 'explain', '')).toMatchObject({ ok: false, error: 'gone' });
		fetchDianjiChapter.mockRejectedValueOnce(new Error('dianji.fetch.failed'));
		expect(await s.ask(note({ chapter: 9 }), 'explain', '')).toMatchObject({ ok: false, error: 'chapter' });
		fetchDianjiChapter.mockResolvedValueOnce({ idx: 3, blocks: OTHER });
		expect(await s.ask(note({ chapter: 3, anchor: anchorAt(1, 0, '書上沒有') }), 'explain', '')).toMatchObject({ ok: false, error: 'lost' });
	});
	test('取消信号一路交给 askInPlace(收起 / 卸掉能中止那一次请求)', async ()=>{
		const signal = { aborted: false };
		await mk().s.ask(note(), 'explain', '', signal);
		expect(askInPlace.mock.calls[0][0].signal).toBe(signal);
	});
	test('我的藏书别的卷:从本机藏书里那一卷取原文', async ()=>{
		const { s } = mk({ mine: true, localChapters: [{ title: '一', text: '前言' }, { title: '二', text: '陽支動且強。\n\n又一段。' }] });
		expect(await s.ask(note({ mine: true, chapter: 1, anchor: anchorAt(0, 0, '陽支動') }), 'explain', '')).toMatchObject({ ok: true });
		expect(askInPlace.mock.calls[0][0].paragraph).toBe('陽支動且強。');
		expect(fetchDianjiChapter).not.toHaveBeenCalled();
	});
	test('我的藏书:那一卷已经没了 → gone', async ()=>{
		const { s } = mk({ mine: true, localChapters: [{ title: '一', text: '甲木參天,脫胎要火。' }] });
		expect(await s.ask(note({ mine: true, chapter: 5 }), 'explain', '')).toMatchObject({ ok: false, error: 'gone' });
	});
	test('locate:按原文现找(记下的块对不上就逐段找);不在本卷 / 换卷途中不跳', ()=>{
		const { s } = mk();
		expect(s.locate(note(), '脫胎要火', 1)).toBe(1);
		expect(s.locate(note(), '又曰', 1)).toBe(2);
		expect(s.locate(note(), '書上沒有', 1)).toBe(-1);
		expect(s.locate(note({ chapter: 3 }), '脫胎要火', 1)).toBe(-1);
		expect(mk({ ready: false }).s.locate(note(), '脫胎要火', 1)).toBe(-1);
	});
});

describe('存回 · 接着问 · 复制', ()=>{
	test('存回书上:按这条笔记的 id 挂;存去掉 Markdown 记号的那份(卡上摘录不露 ### 与 **)', async ()=>{
		saveAiAnswerToNote.mockResolvedValue({ ok: true, note: { id: 'n1' } });
		await mk().s.saveAnswer(note(), 'A', 'Q');
		expect(saveAiAnswerToNote.mock.calls[0][0]).toMatchObject({ answer: 'A', question: 'Q', noteId: 'n1' });
		await mk().s.saveAnswer(note(), '### 大意\n**木**要火', 'Q');
		expect(saveAiAnswerToNote.mock.calls[1][0].answer).toBe('大意\n\n木要火');
	});
	test('存的当中笔记被删了:说清楚,不当成写不进', async ()=>{
		saveAiAnswerToNote.mockRejectedValue(new Error('dianji.note.gone'));
		expect(await mk().s.saveAnswer(note(), 'A', 'Q')).toBe(false);
		expect(message.error.mock.calls[0][0]).toContain('这条笔记已经删了');
	});
	test('到 AI 分析接着问:刚才的问与答写进预填;篇名上的写「篇名」', async ()=>{
		citeToAiAnalysis.mockResolvedValue({ citeNo: 7 });
		const { s } = mk();
		await s.askElsewhere(note(), 'explain', { question: '这句怎么理解?', answer: '木要火才发。' });
		const text = requestDianjiAsk.mock.calls[0][0];
		expect(text).toContain('〔典7〕(《滴天髓》天干 第 1 段)');
		expect(text).toContain('问:这句怎么理解?');
		expect(text).toContain('答:木要火才发。');
		expect(text).toContain('接着问');
		await s.askElsewhere(note({ anchor: anchorAt(0, 1, '天干') }), 'explain');
		expect(requestDianjiAsk.mock.calls[1][0]).toContain('(《滴天髓》天干 篇名)');
		expect(citeToAiAnalysis.mock.calls[1][0].text).not.toContain('第 0 段');
	});
	test('别的卷复制带出处:版本、数字文本许可、篇名都带上(与本卷同一套字段)', async ()=>{
		fetchDianjiChapter.mockResolvedValueOnce({ idx: 3, blocks: OTHER });
		const { s } = mk();
		await s.copy(note({ chapter: 3, chapterTitle: '地支', anchor: anchorAt(1, 0, '陽支動') }));
		const src = JSON.parse(copyTextSmart.mock.calls[0][0].split('|')[1]);
		expect(src).toMatchObject({ edition: '清刊本', license: 'CC0', head: '論地支', chapterTitle: '地支', page: '3a' });
		await s.copy(note());
		expect(JSON.parse(copyTextSmart.mock.calls[1][0].split('|')[1])).toMatchObject({ here: true, para: 1 });
	});
});

test('阅读器把「手里的正文是不是这一卷」交给研读(漏传就是默认 true,换卷途中会拿上一卷的正文解析)', ()=>{
	const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'DianJiReader.js'), 'utf8');
	const call = src.match(/useNoteStudy\(\{([^}]*)\}\)/);
	expect(call).toBeTruthy();
	expect(call[1]).toMatch(/\bready:\s*!!data && data\.idx === idx\b/);
});
