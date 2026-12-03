// 典籍三件只读工具:书目 / 全文检索 / 分卷正文。目录形状(只读、可缓存)· 成功结果合自己声明的出参 · 分页与截断 · 找不到与服务不通各出对应错误码。
jest.mock('../../services/dianji', ()=>({
	__esModule: true,
	DIANJI_ERRORS: { 'dianji.data.missing': '典籍库文件不在', 'dianji.book.not_found': '书库里没有这本书', 'dianji.chapter.not_found': '这本书没有这一卷', 'dianji.id.required': '没有指定是哪本书' },
	fetchDianjiCatalog: jest.fn(), fetchDianjiBook: jest.fn(), fetchDianjiChapter: jest.fn(), searchDianji: jest.fn(),
}));
import Ajv from 'ajv';
import { registerBuiltinTools } from '../aiTools';
import { runTool, listTools, __resetToolsForTests } from '../aiTools/registry';
import { __resetLedgerForTests } from '../aiTools/ledger';
import { fetchDianjiCatalog, fetchDianjiBook, fetchDianjiChapter, searchDianji } from '../../services/dianji';
import { toggleDianjiMark } from '../dianjiState';
import { CLASSICS_READ_CHARS_MAX } from '../aiTools/tools/classics';

const NAMES = ['list_classics', 'search_classics', 'read_classic'];
const CATALOG = {
	totals: { books: 3, chars: 300000 },
	categories: [{ name: '八字', count: 2 }, { name: '堪舆', count: 1 }],
	books: [
		{ id: 'ditiansui', title: '滴天髓', author: '舊題京圖撰、劉基注', dynasty: '明清傳本', category: '八字', completeness: 'complete', completenessLabel: '全本', charCount: 16000, chapterCount: 4 },
		{ id: 'sanmingtonghui', title: '三命通會', author: '萬民英', dynasty: '明', category: '八字', completeness: 'complete-as-source', completenessLabel: '按来源完整', charCount: 510000, chapterCount: 12 },
		{ id: 'zangshu', title: '葬書', author: '舊題郭璞', dynasty: '晉代舊題傳本', category: '堪舆', completeness: 'complete-as-source', completenessLabel: '按来源完整', charCount: 3000, chapterCount: 1 },
	],
};
const BOOK = {
	...CATALOG.books[0], edition: '四库本', editionNote: '', caveats: ['注文与正文混排'], readingStatus: 'machine-punctuated-initial', figureCount: 0,
	source: { name: 'Kanseki Repository', retrieved: '2026-07-15', license: 'CC BY-SA 4.0', url: 'https://www.kanripo.org/text/KR3g0030/' },
	chapters: [{ idx: 0, title: '通神論', charCount: 4000 }, { idx: 1, title: '六親論', charCount: 5000 }, { idx: 2, title: '卷三', charCount: 3000 }, { idx: 3, title: '卷四', charCount: 4000 }],
};
const ctx = ()=>({ origin: 'mcp', sessionId: 't', runId: 'r' });
const ajv = new Ajv({ allErrors: true, strict: false });
const conforms = (name, data)=>{ const def = listTools().find((t)=>t.name === name); const ok = ajv.validate(def.outputSchema, data); return ok ? true : JSON.stringify(ajv.errors); };

beforeEach(()=>{
	__resetToolsForTests(); __resetLedgerForTests(); registerBuiltinTools();
	window.localStorage.clear();
	[fetchDianjiCatalog, fetchDianjiBook, fetchDianjiChapter, searchDianji].forEach((f)=>f.mockReset());
	fetchDianjiCatalog.mockResolvedValue(CATALOG);
	fetchDianjiBook.mockResolvedValue(BOOK);
});

test('三件都在目录里:只读、可缓存、应用内与外部智能体都可用、有出参声明', ()=>{
	const defs = listTools().filter((t)=>NAMES.indexOf(t.name) >= 0);
	expect(defs.map((t)=>t.name).sort()).toEqual(NAMES.slice().sort());
	defs.forEach((t)=>{
		expect(t.level).toBe('read'); expect(t.undoKind).toBe('none'); expect(t.cacheable).toBe(true);
		expect(t.origins).toEqual(['in-app', 'mcp']); expect(t.outputSchema).toBeTruthy();
		expect(t.inputSchema.additionalProperties).toBe(false);
	});
});

describe('list_classics', ()=>{
	test('书目:按门类、按书名或作者筛(繁简都认),带翻页;不认识的门类当场报并列出可用值', async ()=>{
		const all = await runTool('list_classics', {}, ctx());
		expect(all.ok).toBe(true); expect(all.data.total).toBe(3); expect(conforms('list_classics', all.data)).toBe(true);
		expect(all.data.items[0]).toEqual({ id: 'ditiansui', title: '滴天髓', author: '舊題京圖撰、劉基注', dynasty: '明清傳本', category: '八字', completeness: '全本', chars: 16000, chapters: 4 });
		const cat = await runTool('list_classics', { category: '八字', limit: 1 }, ctx());
		expect(cat.data.total).toBe(2); expect(cat.data.items).toHaveLength(1); expect(cat.data.nextOffset).toBe(1);
		const q = await runTool('list_classics', { query: '万民英' }, ctx());   // 简体搜繁体作者
		expect(q.data.items.map((b)=>b.id)).toEqual(['sanmingtonghui']);
		const bad = await runTool('list_classics', { category: '星座' }, ctx());
		expect(bad.ok).toBe(false); expect(bad.code).toBe('E_ARGS_INVALID'); expect(bad.hint).toContain('八字');
	});
	test('门类表与单书详情(来历 + 卷目,卷号从 0 起)', async ()=>{
		const cats = await runTool('list_classics', { view: 'categories' }, ctx());
		expect(cats.data.items).toEqual([{ category: '八字', books: 2 }, { category: '堪舆', books: 1 }]);
		const one = await runTool('list_classics', { bookId: 'ditiansui' }, ctx());
		expect(one.ok).toBe(true); expect(one.data.view).toBe('book'); expect(conforms('list_classics', one.data)).toBe(true);
		expect(one.data.book.source).toBe('Kanseki Repository(2026-07-15 取) · CC BY-SA 4.0');
		expect(one.data.book.punctuation).toContain('机器');
		expect(one.data.items[1]).toEqual({ chapter: 1, title: '六親論', chars: 5000 });
		fetchDianjiBook.mockRejectedValueOnce(new Error('dianji.book.not_found'));
		const none = await runTool('list_classics', { bookId: 'nope' }, ctx());
		expect(none.ok).toBe(false); expect(none.code).toBe('E_RECORD_NOT_FOUND');
	});
	test('摘句:只给内置书里的;自己藏书里摘的只报条数', async ()=>{
		toggleDianjiMark({ book: 'ditiansui', mine: false, chapter: 0, paragraph: 3, title: '滴天髓', chapterTitle: '通神論', text: '欲識三元萬法宗' });
		toggleDianjiMark({ book: 'local-material-1', mine: true, chapter: 0, paragraph: 1, title: '我的笔记', chapterTitle: '', text: '私人内容' });
		const r = await runTool('list_classics', { view: 'marks' }, ctx());
		expect(r.ok).toBe(true); expect(r.data.total).toBe(1); expect(r.data.ownBookMarks).toBe(1);
		expect(r.data.items[0]).toMatchObject({ bookId: 'ditiansui', chapter: 0, paragraph: 3, text: '欲識三元萬法宗' });
		expect(JSON.stringify(r.data)).not.toContain('私人内容');
	});
	test('服务不通:可重试的后端错', async ()=>{
		fetchDianjiCatalog.mockRejectedValueOnce(new Error('dianji.fetch.failed'));
		const r = await runTool('list_classics', {}, ctx());
		expect(r.ok).toBe(false); expect(r.code).toBe('E_CAST_BACKEND_FAILED'); expect(r.retryable).toBe(true);
	});
});

describe('search_classics', ()=>{
	test('命中按「书 → 处」摊平,前后文里的连续空白收成一个,命中词用【】标出;筛选原样传给取数', async ()=>{
		searchDianji.mockResolvedValue({ queries: ['羊刃', '陽刃'], totalHits: 23, bookHits: 2, truncated: true, elapsedMs: 5, books: [
			{ id: 'sanmingtonghui', title: '三命通會', category: '八字', hits: 20, items: [{ chapter: 3, chapterTitle: '卷三', paragraph: 41, before: '論　　　', match: '陽刃', after: '者 劫財也' }] },
			{ id: 'ditiansui', title: '滴天髓', category: '八字', hits: 3, items: [{ chapter: 1, chapterTitle: '六親論', paragraph: 7, before: '', match: '羊刃', after: '' }] },
		] });
		const r = await runTool('search_classics', { query: ' 羊刃 ', category: '八字', perBook: 1 }, ctx());
		expect(searchDianji).toHaveBeenCalledWith({ q: '羊刃', category: '八字', book: '', eras: [], bodyOnly: false, sort: 'relevance', limit: 200, perBook: 1 });
		expect(r.ok).toBe(true); expect(conforms('search_classics', r.data)).toBe(true);
		expect(r.data).toMatchObject({ query: '羊刃', totalHits: 23, bookHits: 2, truncated: true });
		expect(r.data.items[0]).toEqual({ bookId: 'sanmingtonghui', title: '三命通會', category: '八字', chapter: 3, chapterTitle: '卷三', paragraph: 41, text: '…論 【陽刃】者 劫財也…' });
		expect(r.data.books).toEqual([{ bookId: 'sanmingtonghui', title: '三命通會', category: '八字', hits: 20 }, { bookId: 'ditiansui', title: '滴天髓', category: '八字', hits: 3 }]);
	});
	test('🔴 新接口一段一条:带篇名、原书页、是否在注里、段内几处;时代 / 只搜正文 / 排序原样传;回各门类与时代的段数', async ()=>{
		searchDianji.mockResolvedValue({ queries: ['羊刃'], totalHits: 5, totalParas: 2, bookHits: 1, truncated: false, elapsedMs: 3, books: [{ id: 'sm', title: '三命通會', category: '八字', hits: 5, items: [] }],
			hits: [{ bookId: 'sm', bookTitle: '三命通會', category: '八字', era: '明', chapter: 3, chapterTitle: '卷三', paragraph: 9, head: '論羊刃', page: '003-55b', inNote: true, count: 4, before: '論', match: '羊刃', after: '對宫' }],
			facets: { category: [{ name: '八字', count: 2 }], era: [{ name: '明', count: 2 }], book: [] } });
		const r = await runTool('search_classics', { query: '羊刃', eras: ['明'], bodyOnly: true, sort: 'era' }, ctx());
		expect(searchDianji).toHaveBeenLastCalledWith({ q: '羊刃', category: '', book: '', eras: ['明'], bodyOnly: true, sort: 'era', limit: 200, perBook: 3 });
		expect(r.ok).toBe(true); expect(conforms('search_classics', r.data)).toBe(true);
		expect(r.data.items[0]).toEqual({ bookId: 'sm', title: '三命通會', category: '八字', era: '明', chapter: 3, chapterTitle: '卷三', paragraph: 9, section: '論羊刃', page: '003-55b', inNote: true, hitsInParagraph: 4, text: '…論【羊刃】對宫…' });
		expect(r.data).toMatchObject({ totalParagraphs: 2, byCategory: [{ category: '八字', paragraphs: 2 }], byEra: [{ era: '明', paragraphs: 2 }] });
	});
	test('每本书至多 perBook 处在这里截,截完再凑满 limit', async ()=>{
		const hit = (b, p)=>({ bookId: b, bookTitle: b, category: '八字', era: '明', chapter: 0, chapterTitle: '卷一', paragraph: p, before: '', match: '羊刃', after: '' });
		searchDianji.mockResolvedValueOnce({ queries: ['羊刃'], totalHits: 6, totalParas: 6, bookHits: 2, truncated: false, books: [], facets: {},
			hits: [hit('a', 1), hit('a', 2), hit('a', 3), hit('b', 1), hit('b', 2), hit('b', 3)] });
		const r = await runTool('search_classics', { query: '羊刃', perBook: 2, limit: 3 }, ctx());
		expect(searchDianji).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 200, perBook: 2 }));
		expect(r.data.items.map((x)=>`${x.bookId}${x.paragraph}`)).toEqual(['a1', 'a2', 'b1']);
	});
	test('没有命中给下一步;服务不通出后端错', async ()=>{
		searchDianji.mockResolvedValueOnce({ queries: ['不存在的词'], totalHits: 0, bookHits: 0, books: [], truncated: false, elapsedMs: 1 });
		const none = await runTool('search_classics', { query: '不存在的词' }, ctx());
		expect(none.ok).toBe(true); expect(none.data.items).toEqual([]); expect(none.data.hint).toContain('换一种写法');
		searchDianji.mockRejectedValueOnce(new Error('dianji.data.missing'));
		const down = await runTool('search_classics', { query: '羊刃' }, ctx());
		expect(down.ok).toBe(false); expect(down.code).toBe('E_CAST_BACKEND_FAILED'); expect(down.retryable).toBe(false);
	});
});

describe('read_classic', ()=>{
	const paras = ['### 通神論', '欲識三元萬法宗,先觀帝載與神功。', '甲'.repeat(300), '乙'.repeat(300), '丙'.repeat(300)];
	beforeEach(()=>{ fetchDianjiChapter.mockResolvedValue({ idx: 0, title: '通神論', reading: paras, base: paras.map((p)=>p.replace(/[,。]/g, '')) }); });
	test('按段回、带段号;字数封顶处停在段界并给下一段号;出处行照书目信息拼', async ()=>{
		const r = await runTool('read_classic', { bookId: 'ditiansui', maxChars: 400 }, ctx());
		expect(fetchDianjiChapter).toHaveBeenCalledWith('ditiansui', 0, 'reading');
		expect(r.ok).toBe(true); expect(conforms('read_classic', r.data)).toBe(true);
		expect(r.data.paragraphs.map((p)=>p.n)).toEqual([0, 1, 2]);
		expect(r.data.nextParagraph).toBe(3); expect(r.data.nextChapter).toBe(1); expect(r.data.paragraphCount).toBe(5); expect(r.data.chapters).toBe(4);
		expect(r.data.citation).toBe('《滴天髓》 明清傳本 · 舊題京圖撰、劉基注 · 通神論 · 数字文本:Kanseki Repository(2026-07-15 取) · CC BY-SA 4.0');
		expect(r.data.punctuation).toContain('layer=base');
		const rest = await runTool('read_classic', { bookId: 'ditiansui', paragraph: 3, maxChars: 6000 }, ctx());
		expect(rest.data.paragraphs.map((p)=>p.n)).toEqual([3, 4]); expect(rest.data.nextParagraph).toBeNull();
	});
	test('底本层;单段超上限时截断并标出;段号越界与卷不存在各有说法', async ()=>{
		const base = await runTool('read_classic', { bookId: 'ditiansui', layer: 'base', paragraph: 1, maxChars: 200 }, ctx());
		expect(fetchDianjiChapter).toHaveBeenLastCalledWith('ditiansui', 0, 'base');
		expect(base.data.paragraphs[0].text).toBe('欲識三元萬法宗先觀帝載與神功'); expect(base.data.punctuation).toBeUndefined();
		const cut = await runTool('read_classic', { bookId: 'ditiansui', paragraph: 2, maxChars: 200 }, ctx());
		expect(cut.data.paragraphs).toHaveLength(1); expect(cut.data.paragraphs[0].truncated).toBe(true); expect(cut.data.paragraphs[0].text).toHaveLength(201);
		expect(cut.data.note).toContain(`${CLASSICS_READ_CHARS_MAX}`); expect(cut.data.nextParagraph).toBe(3);
		const over = await runTool('read_classic', { bookId: 'ditiansui', paragraph: 99 }, ctx());
		expect(over.ok).toBe(false); expect(over.code).toBe('E_ARGS_INVALID'); expect(over.message).toContain('5 段');
		fetchDianjiChapter.mockRejectedValueOnce(new Error('dianji.chapter.not_found'));
		const none = await runTool('read_classic', { bookId: 'ditiansui', chapter: 40 }, ctx());
		expect(none.ok).toBe(false); expect(none.code).toBe('E_RECORD_NOT_FOUND');
	});
});
