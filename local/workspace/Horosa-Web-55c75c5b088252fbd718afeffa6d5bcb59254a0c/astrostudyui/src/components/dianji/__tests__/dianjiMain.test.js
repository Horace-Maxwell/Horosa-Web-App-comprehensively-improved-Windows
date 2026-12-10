// 典籍页走一遍:书封墙 → 点一本看来历与卷目 → 开读(带定位)→ 全文检索与「一本书的全部命中」→ 书名直达。取数全部用假数据。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';

jest.mock('../../../services/dianji', ()=>({
	__esModule: true,
	DIANJI_ERRORS: {},
	dianjiErrorText: (e)=>`ERR:${(e && e.message) || e}`,
	fetchDianjiCatalog: jest.fn(), fetchDianjiBook: jest.fn(), fetchDianjiChapter: jest.fn(), fetchDianjiAbout: jest.fn(), searchDianji: jest.fn(),
	fetchDianjiFigureStatus: jest.fn(async ()=>({ installed: 0, total: 0 })), fetchDianjiFigure: jest.fn(), putDianjiFigure: jest.fn(), removeDianjiFigures: jest.fn(),
	DIANJI_FIGURES_CHANGED_EVENT: 'horosa:dianji-figures-changed',
}));
// 人名 / 术语名录(标注与关系图谱用):一位人物、一个术语
jest.mock('../../../services/xuanshi', ()=>({
	__esModule: true,
	fetchFigures: jest.fn(async ()=>({ items: [{ name: '萬民英', slug: 'wanminying', dynasty: '明', one_liner: '明代命理家' }] })),
	fetchTechniques: jest.fn(async ()=>({ items: [{ name: '飛刃', slug: 'feiren', category: '神煞', one_liner: '羊刃对冲之位' }] })),
	fetchCelestialTerms: jest.fn(async ()=>({ items: [] })),
}));
import DianJiMain, { coverTitle } from '../DianJiMain';
import { readerDocking, pickFirst } from '../DianJiReader';
import { fetchDianjiCatalog, fetchDianjiBook, fetchDianjiChapter, searchDianji } from '../../../services/dianji';
import { DIANJI_STATE_KEY, listDianjiRecent } from '../../../utils/dianjiState';
import { requestOpenDianjiCite } from '../../../utils/dianjiCiteLinks';
import { citeKeyOf } from '../../../utils/dianjiCite';
import { AI_ANALYSIS_STORES, clearStore, loadUiPrefs } from '../../../utils/aiAnalysisStore';
import { saveDianjiNote, makeAnchor } from '../../../utils/dianjiNotes';
import { sourceText } from '../reader/blocks';

if(!window.matchMedia){
	window.matchMedia = (q)=>({ matches: false, media: q, onchange: null, addListener: ()=>{}, removeListener: ()=>{}, addEventListener: ()=>{}, removeEventListener: ()=>{}, dispatchEvent: ()=>false });
}
if(!Element.prototype.scrollIntoView){ Element.prototype.scrollIntoView = ()=>{}; }

const CATALOG = {
	totals: { books: 3, chars: 529000 },
	categories: [{ name: '八字', count: 2 }, { name: '六爻', count: 1 }],
	completeness: [{ name: 'complete', label: '全本', count: 1 }, { name: 'complete-as-source', label: '按来源完整', count: 1 }, { name: 'partial', label: '残本', count: 1 }],
	providers: [{ name: 'kanripo', label: 'Kanseki Repository', count: 2 }, { name: 'wikisource', label: '中文维基文库', count: 1 }],
	books: [
		{ id: 'ditiansui', title: '滴天髓', author: '舊題京圖撰、劉基注', dynasty: '明清傳本', category: '八字', completeness: 'complete', completenessLabel: '全本', charCount: 16000, chapterCount: 2, provider: 'kanripo' },
		{ id: 'sanming', title: '三命通會', author: '萬民英', dynasty: '明', category: '八字', completeness: 'complete-as-source', completenessLabel: '按来源完整', charCount: 510000, chapterCount: 12, provider: 'kanripo' },
		{ id: 'bushi', title: '卜筮正宗(河洛武子齡校本)', author: '王洪緒', dynasty: '清', category: '六爻', completeness: 'partial', completenessLabel: '残本', charCount: 3000, chapterCount: 1, provider: 'wikisource' },
	],
};
const BOOK = { ...CATALOG.books[0], edition: '四库本', editionNote: '', caveats: [], readingStatus: 'source-punctuation-reflowed', figureCount: 0, missingFigureCount: 0,
	source: { name: 'Kanseki Repository', retrieved: '2026-07-15', license: 'CC BY-SA 4.0', url: 'https://example.invalid/ditiansui' },
	layout: 'columns', headCount: 1,
	chapters: [{ idx: 0, title: '通神論', charCount: 9000, heads: [{ lv: 1, t: '天道', para: 0 }], firstPage: '001-1a' }, { idx: 1, title: '六親論', charCount: 7000, heads: [], firstPage: '002-1a' }] };
// 阅读层是块结构:h 篇名 / p 段落(⦅⦆ 夹注,pb 原书换页)/ f 图;底本层按原书逐页逐行
const CHAPTERS = [
	{ idx: 0, title: '通神論', layout: 'columns', firstPage: '001-1a', outline: [{ lv: 1, t: '天道', para: 0 }],
		blocks: [{ k: 'h', lv: 1, t: '天道' }, { k: 'p', t: '欲識三元萬法宗,先觀帝載與神功。\u2985帝載,天也\u2986', pb: [[0, '001-1a'], [8, '001-1b']] }, { k: 'f', t: '天干圖' }],
		reading: ['### 天道', '欲識三元萬法宗,先觀帝載與神功。(帝載,天也)', '〔图:天干圖〕'],
		base: ['天道欲識三元萬法宗', '先觀帝載與神功'], basePages: [{ id: '001-1a', lines: ['\u3000天道', '欲識三元萬法宗'] }, { id: '001-1b', lines: ['先觀帝載與神功(帝載/天也)'] }] },
	{ idx: 1, title: '六親論', layout: 'columns', firstPage: '002-1a', outline: [],
		blocks: [{ k: 'p', t: '夫妻因緣宿世來。' }, { k: 'p', t: '羊刃重重必克妻。' }], reading: ['夫妻因緣宿世來。', '羊刃重重必克妻。'],
		base: ['夫妻因緣宿世來羊刃重重必克妻'], basePages: [{ id: '002-1a', lines: ['夫妻因緣宿世來', '羊刃重重必克妻'] }] },
];

let host;
const flush = async (ms = 30)=>{ await act(async ()=>{ await new Promise((r)=>setTimeout(r, ms)); }); };
const $ = (sel)=>host.querySelector(sel);
const $$ = (sel)=>Array.from(host.querySelectorAll(sel));
const click = (el)=>act(()=>{ el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
const byText = (sel, text)=>$$(sel).find((el)=>el.textContent.indexOf(text) >= 0);
const setInput = (el, v)=>act(()=>{ const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
const pressEnter = (el)=>act(()=>{ el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true })); });

beforeEach(async ()=>{
	window.localStorage.clear();
	await clearStore(AI_ANALYSIS_STORES.materials);
	[fetchDianjiCatalog, fetchDianjiBook, fetchDianjiChapter, searchDianji].forEach((f)=>f.mockReset());
	fetchDianjiCatalog.mockResolvedValue(CATALOG);
	fetchDianjiBook.mockResolvedValue(BOOK);
	// 与后端同口径:只要阅读层时不带底本层(base / basePages)
	fetchDianjiChapter.mockImplementation(async (id, idx, layer)=>{ const c = CHAPTERS[idx]; if(layer !== 'reading' || !c){ return c; } const { base, basePages, ...rest } = c; return rest; });
	host = document.createElement('div'); document.body.appendChild(host);
	act(()=>{ ReactDOM.render(<DianJiMain />, host); });
	await flush();
});
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; });

describe('书封', ()=>{
	test('题签:书名本身一行,括注(全角 / 半角都认)另起小字;只有括注时原样', ()=>{
		expect(coverTitle('卜筮正宗(河洛武子齡校本)')).toEqual({ main: '卜筮正宗', note: '河洛武子齡校本' });
		expect(coverTitle('卜筮正宗\uFF08河潞武子齡校本\uFF09')).toEqual({ main: '卜筮正宗', note: '河潞武子齡校本' });
		expect(coverTitle('神相全編(《古今圖書集成》輯錄本,附相兒經、人相篇)').note).toBe('《古今圖書集成》輯錄本,附相兒經、人相篇');
		expect(coverTitle('珞琭子三命消息賦注')).toEqual({ main: '珞琭子三命消息賦注', note: '' });   // 长书名不截,交给折行
		expect(coverTitle('(佚名)')).toEqual({ main: '(佚名)', note: '佚名' });
	});
	test('封面墙:每本书一个按钮;读屏名带作者、完整程度与字数;题签、作者时代、完整程度、字数卷数都在;分门类成排', ()=>{
		const covers = $$('.dianji-cover');
		expect(covers).toHaveLength(3);
		expect(covers[2].querySelector('.dianji-cover-slip b').textContent).toBe('卜筮正宗');
		expect(covers[2].querySelector('.dianji-cover-slip small').textContent).toBe('河洛武子齡校本');
		expect(covers[2].getAttribute('title')).toContain('卜筮正宗(河洛武子齡校本)');
		expect(covers[1].getAttribute('aria-label')).toBe('三命通會,萬民英,按来源完整,51 万字');
		expect(covers[1].querySelector('.dianji-cover-by').textContent).toBe('明 · 萬民英');
		expect(covers[1].querySelector('.dianji-cover-foot').textContent).toBe('按来源完整51 万字 · 12 卷');
		expect(covers[1].querySelector('.dianji-cover-len')).toBe(null);   // 封面底部不放细条(电子书惯例里那是阅读进度,会被误读);篇幅只用文字说
		expect($$('.dianji-row-title').map((h)=>h.textContent)).toEqual(['八字2 种', '六爻1 种']);
		expect($('.dianji-panel')).toBe(null);   // 没选书时不占一栏
	});
});

describe('书架筛选', ()=>{
	const remount = async (state)=>{
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		window.localStorage.setItem(DIANJI_STATE_KEY, JSON.stringify(state));
		act(()=>{ ReactDOM.render(<DianJiMain />, host); });
		await flush();
	};
	test('完整程度摊成带种数的小签、时代 / 来源是下拉,各有读屏名;没筛时不出「已筛」条', ()=>{
		expect($$('.dianji-filters .ant-select')).toHaveLength(2);
		expect($$('.dianji-filters [aria-label]').map((el)=>el.getAttribute('aria-label'))).toEqual(expect.arrayContaining(['按完整程度筛选', '按时代筛选', '按数字文本来源筛选']));
		expect($$('.dianji-ftag').map((b)=>b.textContent)).toEqual(['全部3', '全本1', '按来源完整1', '残本1']);
		expect($$('.dianji-ftag').map((b)=>b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false']);
		expect($('.dianji-ftag').getAttribute('aria-label')).toBe('全部,3 种');
		expect($('.dianji-fon')).toBe(null);
		expect($('.dianji-filters-n')).toBe(null);
	});
	test('🔴 点完整程度小签:只看这一档(按下态);「已筛」条写条件并可逐个去掉;再点同一签回到全部', async ()=>{
		click(byText('.dianji-ftag', '残本')); await flush();
		expect($$('.dianji-cover .dianji-cover-slip b').map((b)=>b.textContent)).toEqual(['卜筮正宗']);
		expect(byText('.dianji-ftag', '残本').getAttribute('aria-pressed')).toBe('true');
		expect($('.dianji-ftok').textContent).toBe('完整程度:残本');
		expect($('.dianji-filters-n').textContent).toBe('筛出 1 种(共 3 种)');
		expect($('.dianji-continue')).toBe(null);   // 有筛选时不夹「接着读」
		click($('.dianji-ftok button')); await flush();
		expect($$('.dianji-cover')).toHaveLength(3);
		expect($('.dianji-fon')).toBe(null);
		click(byText('.dianji-ftag', '残本')); await flush();
		click(byText('.dianji-ftag', '残本')); await flush();
		expect($$('.dianji-cover')).toHaveLength(3);
		expect(JSON.parse(window.localStorage.getItem(DIANJI_STATE_KEY))).toMatchObject({ filterCompleteness: '' });
	});
	test('🔴 按时代筛:只剩符合的书,写明筛出几种 / 共几种;清空筛选回到全部', async ()=>{
		await remount({ filterEra: '明' });
		expect($$('.dianji-cover .dianji-cover-slip b').map((b)=>b.textContent)).toEqual(['滴天髓', '三命通會']);   // 「明清傳本」按先出现的归明
		expect($('.dianji-filters-n').textContent).toBe('筛出 2 种(共 3 种)');
		expect($('.dianji-sub').textContent).toContain('2 种');
		click(byText('.dianji-fon .dianji-link', '清空筛选')); await flush();
		expect($$('.dianji-cover')).toHaveLength(3);
		expect(JSON.parse(window.localStorage.getItem(DIANJI_STATE_KEY))).toMatchObject({ filterEra: '', filterCompleteness: '', filterProvider: '' });
	});
	test('筛到一本都没有:说清楚并给清空;筛选与门类叠加', async ()=>{
		await remount({ filterEra: '清', filterProvider: 'kanripo' });
		expect($$('.dianji-cover')).toHaveLength(0);
		expect($('.dianji-empty').textContent).toContain('书库里没有符合这几项筛选的书');
		click(byText('.dianji-empty .dianji-link', '清空筛选')); await flush();
		expect($$('.dianji-cover')).toHaveLength(3);
		await remount({ category: '八字', filterCompleteness: 'complete' });
		expect($$('.dianji-cover .dianji-cover-slip b').map((b)=>b.textContent)).toEqual(['滴天髓']);
		expect($('.dianji-filters-n').textContent).toBe('筛出 1 种(共 2 种)');
	});
});

describe('书阁:原地搜书名 / 正文命中提示 / 书目表排序', ()=>{
	const type = async (v)=>{ setInput($('.dianji-searchbox input'), v); await flush(); };
	test('🔴 左栏打字 = 书架原地筛书名 / 作者:命中字标亮、「已筛」条写明繁简都认;书架上不另弹书名下拉;Esc 清空', async ()=>{
		searchDianji.mockResolvedValue({ totalParas: 0, bookHits: 0, facets: { book: [] } });
		await type('三命');
		expect($$('.dianji-cover .dianji-cover-slip b').map((b)=>b.textContent)).toEqual(['三命通會']);
		expect($('.dianji-cover .dianji-hit').textContent).toBe('三命');
		expect($('.dianji-ftok').textContent).toBe('书名 / 作者含「三命」繁简都认');
		expect($('.dianji-filters-n').textContent).toBe('筛出 1 种(共 3 种)');
		expect($('.dianji-suggest')).toBe(null);
		expect($('.dianji-searchbox-tip').textContent).toBe('↵ 搜正文 · esc 清空');
		expect($$('.dianji-ftag').map((b)=>b.textContent)).toEqual(['全部1', '按来源完整1']);   // 小签的种数也按搜索词之后的那一池数
		act(()=>{ $('.dianji-searchbox input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
		await flush();
		expect($('.dianji-searchbox input').value).toBe('');
		expect($$('.dianji-cover')).toHaveLength(3);
	});
	test('作者也认;书名作者都没有:说清楚,在门类里时给「在全部典籍里找」', async ()=>{
		searchDianji.mockResolvedValue({ totalParas: 0, bookHits: 0, facets: { book: [] } });
		await type('王洪');
		expect($$('.dianji-cover .dianji-cover-slip b').map((b)=>b.textContent)).toEqual(['卜筮正宗']);
		expect($('.dianji-cover-by .dianji-hit').textContent).toBe('王洪');
		click(byText('.dianji-nav', '八字')); await flush();
		expect($('.dianji-searchbox input').value).toBe('王洪');   // 换门类搜索词留着
		expect($('.dianji-empty').textContent).toContain('「八字」里书名、作者里没有「王洪」');
		click(byText('.dianji-empty .dianji-link', '在全部典籍里找')); await flush();
		expect($$('.dianji-cover')).toHaveLength(1);
	});
	test('🔴 正文里的命中:一句「N 本书 · N 段」+ 命中最多的几本;点一本 = 去全文检索且只看那本', async ()=>{
		searchDianji.mockResolvedValue({ totalParas: 5, bookHits: 2, facets: { book: [{ id: 'sanming', title: '三命通會', count: 4 }, { id: 'ditiansui', title: '滴天髓', count: 1 }] } });
		await type('妻');
		expect($('.dianji-empty').textContent).toContain('书名、作者里没有「妻」');
		await flush(400);
		expect(searchDianji).toHaveBeenCalledWith({ q: '妻', limit: 1, perBook: 1 });
		expect($('.dianji-fulltext-h').textContent).toContain('正文里有「妻」:2 本书 · 5 段');
		expect($$('.dianji-fulltext-b').map((b)=>b.textContent)).toEqual(['三命通會4 段', '滴天髓1 段']);
		searchDianji.mockClear();
		searchDianji.mockResolvedValue({ totalHits: 0, totalParas: 0, bookHits: 0, hits: [], facets: { category: [], era: [], book: [] }, titleHits: [], queries: ['妻'] });
		click($$('.dianji-fulltext-b')[0]); await flush();
		expect(JSON.parse(window.localStorage.getItem(DIANJI_STATE_KEY))).toMatchObject({ view: 'search', query: '妻' });
		expect(searchDianji.mock.calls[0][0]).toMatchObject({ q: '妻', books: ['sanming'] });
	});
	test('🔴 书目表:默认按门类分组;点「字数」先从大到小、平表、表头写明方向;再点换方向;记住所选排序', async ()=>{
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		window.localStorage.setItem(DIANJI_STATE_KEY, JSON.stringify({ listMode: 'table' }));
		act(()=>{ ReactDOM.render(<DianJiMain />, host); }); await flush();
		const titles = ()=>$$('.dianji-table .dianji-table-t').map((t)=>t.textContent);
		expect($$('.dianji-table-group th').map((th)=>th.textContent)).toEqual(['八字2 种', '六爻1 种']);
		expect($$('.dianji-table thead th').map((th)=>th.getAttribute('aria-sort'))).toEqual(['none', 'none', 'ascending', 'none', 'none', 'none']);   // 默认 = 书库次序(按门类)
		click(byText('.dianji-sort', '字数')); await flush();
		expect(titles()).toEqual(['三命通會', '滴天髓', '卜筮正宗']);
		expect($('.dianji-table-group')).toBe(null);
		expect($('.dianji-table th.is-sorted').getAttribute('aria-sort')).toBe('descending');
		click(byText('.dianji-sort', '字数')); await flush();
		expect(titles()).toEqual(['卜筮正宗', '滴天髓', '三命通會']);
		expect($('.dianji-table th.is-sorted').getAttribute('aria-sort')).toBe('ascending');
		expect(JSON.parse(window.localStorage.getItem(DIANJI_STATE_KEY))).toMatchObject({ shelfSort: 'chars', shelfSortDir: 'asc' });
		click(byText('.dianji-sort', '作者')); await flush();
		expect(titles()).toEqual(['滴天髓', '三命通會', '卜筮正宗']);   // 舊 jiu / 萬 wan / 王 wang 按拼音
		act(()=>{ $$('.dianji-table tbody tr[data-book]')[0].dispatchEvent(new MouseEvent('click', { bubbles: true })); });
		await flush();
		expect($('.dianji-table tr.is-on .dianji-table-t').textContent).toBe('滴天髓');
		expect($('.dianji-table tr.is-on .dianji-table-pick').getAttribute('aria-current')).toBe('true');
	});
	test('🔴 书目表点行:单击先只选中、过了双击间隔才展开来历(展开会收列重排,双击第二下不落到别的行);键盘回车选中、已选中再回车或 ⌘O 开读', async ()=>{
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		window.localStorage.setItem(DIANJI_STATE_KEY, JSON.stringify({ listMode: 'table' }));
		act(()=>{ ReactDOM.render(<DianJiMain />, host); }); await flush();
		const row = (id)=>$(`.dianji-table tr[data-book="${id}"]`);
		act(()=>{ row('sanming').querySelector('td.is-c-author').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
		await flush();
		expect(row('sanming').className).toContain('is-on');
		expect($('.dianji-panel')).toBe(null);
		expect(JSON.parse(window.localStorage.getItem(DIANJI_STATE_KEY))).toMatchObject({ bookId: 'sanming', panelOpen: true });   // 只是本地压着不显示,记住的「展开」不改
		await flush(500);
		expect($('.dianji-panel-title').textContent).toBe('三命通會');
		click(row('ditiansui').querySelector('.dianji-table-pick')); await flush();
		expect($('.dianji-panel-title').textContent).toBe('滴天髓');
		click(row('ditiansui').querySelector('.dianji-table-pick')); await flush();
		expect(JSON.parse(window.localStorage.getItem(DIANJI_STATE_KEY))).toMatchObject({ view: 'reader', bookId: 'ditiansui' });
		click(byText('.dianji-reader-bar button', '书库')); await flush();
		act(()=>{ row('bushi').querySelector('.dianji-table-pick').dispatchEvent(new KeyboardEvent('keydown', { key: 'o', metaKey: true, bubbles: true, cancelable: true })); });
		await flush();
		expect(JSON.parse(window.localStorage.getItem(DIANJI_STATE_KEY))).toMatchObject({ view: 'reader', bookId: 'bushi' });
	});
	test('🔴 书架上搜着词开一本书,读完按「书库」返回:搜索词与筛出的书都还在', async ()=>{
		searchDianji.mockResolvedValue({ totalParas: 0, bookHits: 0, facets: { book: [] } });
		await type('三命');
		click($$('.dianji-cover')[0]); await flush(500);
		click(byText('.dianji-panel-actions button', '开始阅读')); await flush();
		expect($('.dianji-rail')).toBe(null);
		click(byText('.dianji-reader-bar button', '书库')); await flush();
		expect($('.dianji-searchbox input').value).toBe('三命');
		expect($$('.dianji-cover .dianji-cover-slip b').map((b)=>b.textContent)).toEqual(['三命通會']);
		expect($('.dianji-ftok').textContent).toContain('三命');
	});
});

describe('本卷内查找', ()=>{
	const openReader = async ()=>{ click($$('.dianji-cover')[0]); await flush(); click($$('.dianji-panel .dianji-toc button')[1]); await flush(); };
	const typeFind = async (v)=>{ setInput($('.dianji-findbar input'), v); await flush(60); };
	test('🔴 点「查找」出查找条;输入即标出本卷里的每一处,写明第几处 / 共几处;回车下一处、Shift 回车上一处', async ()=>{
		await openReader();
		expect($('.dianji-findbar')).toBe(null);
		click($('.dianji-reader-tools button[title^="在这一卷里查找"]')); await flush();
		expect($('.dianji-findbar input')).toBeTruthy();
		await typeFind('妻');
		expect($$('.dianji-text mark').map((m)=>m.textContent)).toEqual(['妻', '妻']);
		expect($('.dianji-findbar-n').textContent).toBe('第 1 / 2 处');
		expect($$('.dianji-text mark').map((m)=>m.className)).toEqual(['is-current', '']);
		act(()=>{ $('.dianji-findbar input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
		expect($('.dianji-findbar-n').textContent).toBe('第 2 / 2 处');
		expect($$('.dianji-text mark').map((m)=>m.className)).toEqual(['', 'is-current']);
		act(()=>{ $('.dianji-findbar input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
		expect($('.dianji-findbar-n').textContent).toBe('第 1 / 2 处');                    // 到底回到第一处
		act(()=>{ $('.dianji-findbar input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true })); });
		expect($('.dianji-findbar-n').textContent).toBe('第 2 / 2 处');
	});
	test('没有这个词:如实说;Esc 先关查找条(不退出阅读);⌘F 再打开', async ()=>{
		await openReader();
		click($('.dianji-reader-tools button[title^="在这一卷里查找"]')); await flush();
		await typeFind('不存在的词');
		expect($('.dianji-findbar-n').textContent).toBe('这一卷没有「不存在的词」');
		expect($$('.dianji-text mark')).toHaveLength(0);
		expect($('.dianji-findbar button[aria-label="下一处"]').disabled).toBe(true);   // 上一处 / 下一处 / 关闭是图标按钮,按读屏名找
		act(()=>{ $('.dianji-findbar input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
		await flush();
		expect($('.dianji-findbar')).toBe(null);
		expect($('.dianji-reader')).toBeTruthy();
		// 阅读区在前台时 ⌘F 打开查找(测试环境没有版面,先让前台判定成立)
		Object.defineProperty($('.dianji-reader-text'), 'offsetParent', { configurable: true, get: ()=>document.body });
		act(()=>{ window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true, bubbles: true, cancelable: true })); });
		await flush();
		expect($('.dianji-findbar input')).toBeTruthy();
	});
});

describe('从 AI 回答里的书名点回原文', ()=>{
	test('🔴 典籍页已开着:直接进阅读页、落到引的那一卷那一段', async ()=>{
		expect(requestOpenDianjiCite(citeKeyOf({ book: 'ditiansui', chapter: 1, from: 1, to: 1 }), null)).toBe(true);
		await flush();
		expect(fetchDianjiChapter).toHaveBeenLastCalledWith('ditiansui', 1, 'reading');
		expect($('.dianji-chapter-title').textContent).toBe('六親論');
		expect($('.dianji-p.is-target').getAttribute('data-p')).toBe('1');
	});
	test('典籍页还没打开过:打开后取记下的那一处;引整卷的落到卷首、不标段', async ()=>{
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		requestOpenDianjiCite(citeKeyOf({ book: 'ditiansui', chapter: 1 }), null);
		act(()=>{ ReactDOM.render(<DianJiMain />, host); });
		await flush();
		expect($('.dianji-chapter-title').textContent).toBe('六親論');
		expect($('.dianji-p.is-target')).toBe(null);
	});
});

describe('阅读页两栏并排与否', ()=>{
	test('看正文还放得下多少字:卷目栏要 24 字、出处栏再要 28 字,随字号档变;量不到宽度按够宽', ()=>{
		expect(readerDocking(0, 17)).toEqual({ toc: true, side: true });
		expect(readerDocking(1400, 17)).toEqual({ toc: true, side: true });
		expect(readerDocking(1184, 17)).toEqual({ toc: true, side: true });     // 248 + 340(右栏五页签)+ 120 + 28 × 17(段旁一列 28px)
		expect(readerDocking(1183, 17)).toEqual({ toc: true, side: false });
		expect(readerDocking(776, 17)).toEqual({ toc: true, side: false });      // 248 + 120 + 24 × 17
		expect(readerDocking(775, 17)).toEqual({ toc: false, side: false });
		expect(readerDocking(1200, 22)).toEqual({ toc: true, side: false });     // 字大一档,同样的宽度资料栏就收起
		expect(readerDocking(1500, 17, true)).toEqual({ toc: true, side: false }); // 对照多一栏原书页(360):先让资料栏浮起
		expect(readerDocking(1136, 17, true)).toEqual({ toc: true, side: false });
		expect(readerDocking(1135, 17, true)).toEqual({ toc: false, side: false });
	});
	test('浮着的侧栏打开时焦点给选中的那个页签:逗号前后是先后次序,不按文档顺序', ()=>{
		const box = document.createElement('div');
		box.innerHTML = '<div class="dianji-reader-side"><button role="tab" aria-selected="false" id="a">实体</button><button role="tab" aria-selected="true" id="b">引用</button></div>';
		const sel = '.dianji-reader-side [role="tab"][aria-selected="true"], .dianji-reader-side button';
		expect(box.querySelector(sel).id).toBe('a');            // 整条交给 querySelector 拿到的是排在前面的
		expect(pickFirst(box, sel).id).toBe('b');
		expect(pickFirst(box, '.nope, .dianji-reader-side button').id).toBe('a');   // 前面的没有才退到后面的
		expect(pickFirst(null, sel)).toBe(null);
	});
});

describe('看一本书 → 开读', ()=>{
	test('点封面:右侧出来历与卷目;点卷目进阅读器并记进「接着读」', async ()=>{
		click($$('.dianji-cover')[0]);
		await flush();
		expect(fetchDianjiBook).toHaveBeenCalledWith('ditiansui');
		expect($('.dianji-panel-title').textContent).toBe('滴天髓');
		expect($$('.dianji-rel th').map((th)=>th.textContent)).toEqual(['完整程度', '数字文本', '取得日期', '底本', '句读']);
		expect($$('.dianji-rel td')[1].textContent).toBe('Kanseki Repository · CC BY-SA 4.0');
		expect($$('.dianji-rel td')[2].textContent).toBe('2026-07-15');
		expect($$('.dianji-rel td')[4].textContent).toContain('来源自带');
		expect($('.dianji-book-read').textContent).toBe('开始阅读');
		expect($('.dianji-book-hint').textContent).toContain('从「通神論」读起');
		// 选中的书 = 当前项(aria-current),不是开关:已选中再按回车是开读,不是取消选中
		expect($$('.dianji-cover')[0].getAttribute('aria-current')).toBe('true');
		expect($$('.dianji-cover')[1].hasAttribute('aria-current')).toBe(false);
		expect($$('.dianji-cover').some((b)=>b.hasAttribute('aria-pressed'))).toBe(false);
		const toc = $$('.dianji-panel .dianji-toc button');
		expect(toc.map((b)=>b.textContent)).toEqual(['通神論9000 字', '六親論7000 字']);
		click(toc[1]);
		await flush();
		expect(fetchDianjiChapter).toHaveBeenCalledWith('ditiansui', 1, 'reading');
		expect($('.dianji-rail')).toBe(null);                       // 阅读时收起书库左栏
		expect($('.dianji-chapter-title').textContent).toBe('六親論');
		expect($$('.dianji-p')).toHaveLength(2);
		expect(listDianjiRecent()[0]).toMatchObject({ book: 'ditiansui', chapter: 1, chapterTitle: '六親論' });
		expect(JSON.parse(window.localStorage.getItem(DIANJI_STATE_KEY))).toMatchObject({ view: 'reader', bookId: 'ditiansui', chapter: 1 });
	});
	test('🔴 退出软件时还没到停下记位置的那一刻:当场补记读到的那一段(pagehide)', async ()=>{
		click($$('.dianji-cover')[0]); await flush();
		click($$('.dianji-panel .dianji-toc button')[1]); await flush();
		expect(listDianjiRecent()[0]).toMatchObject({ book: 'ditiansui', chapter: 1 });
		expect(listDianjiRecent()[0].paragraph).toBeUndefined();   // 1.5 秒还没到:段号还没记
		act(()=>{ window.dispatchEvent(new Event('pagehide')); });
		expect(listDianjiRecent()[0]).toMatchObject({ book: 'ditiansui', chapter: 1, paragraph: 0 });
	});
	test('🔴 切到后台(页面转为隐藏)时还没到那一刻:同样当场补记;页面仍可见时的这个事件不提前记', async ()=>{
		click($$('.dianji-cover')[0]); await flush();
		click($$('.dianji-panel .dianji-toc button')[1]); await flush();
		expect(listDianjiRecent()[0].paragraph).toBeUndefined();
		const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
		let state = 'visible';
		Object.defineProperty(document, 'visibilityState', { configurable: true, get: ()=>state });
		try{
			act(()=>{ document.dispatchEvent(new Event('visibilitychange')); });
			expect(listDianjiRecent()[0].paragraph).toBeUndefined();
			state = 'hidden';
			act(()=>{ document.dispatchEvent(new Event('visibilitychange')); });
			expect(listDianjiRecent()[0]).toMatchObject({ book: 'ditiansui', chapter: 1, paragraph: 0 });
			// 阅读器卸载时摘掉这条监听
			const off = jest.spyOn(document, 'removeEventListener');
			act(()=>{ ReactDOM.unmountComponentAtNode(host); });
			expect(off.mock.calls.some((c)=>c[0] === 'visibilitychange')).toBe(true);
			off.mockRestore();
		}finally{
			delete document.visibilityState;
			if(desc && !Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState')){ Object.defineProperty(Document.prototype, 'visibilityState', desc); }
		}
	});
	test('阅读器:小标题、图注各有样子;图注没有「引 / 藏」;上一卷在第一卷时不可点;返回回到书架', async ()=>{
		click($$('.dianji-cover')[0]); await flush();
		click(byText('.dianji-panel-actions button', '开始阅读')); await flush();
		expect($('.dianji-b-h').textContent).toBe('天道');
		expect($('.dianji-figure').textContent).toContain('天干圖');
		expect($$('.dianji-handle')).toHaveLength(1);                         // 只有正文段有「⋯」(篇名、图没有)
		expect($$('.dianji-handle').filter((b)=>b.tabIndex === 0)).toHaveLength(1);   // 整卷只有一段的「⋯」在 Tab 序列里
		// 工作台:右栏缺省开着,五页签,停在「实体」;底边状态栏写读到哪
		expect($$('.dianji-side-tabs [role="tab"]').map((b)=>b.firstChild.textContent)).toEqual(['实体', '笔记', '引用', '书内检索', '本书']);
		expect($('.dianji-side-tabs [aria-selected="true"]').textContent).toMatch(/^实体/);
		expect($('.dianji-statusbar').textContent).toContain('天道');
		expect($('.dianji-statusbar').getAttribute('role')).toBe('group');                  // 不是整页「页脚」地标
		expect($('.dianji-statusbar').textContent).toContain('原书第 1 叶前半叶');          // 阅读层也写原书页码(后端阅读层不带 basePages)
		expect($('.dianji-statusbar').textContent).toContain('句读:机器初步');
		expect($('.dianji-statusbar').textContent).toContain('Kanseki Repository · CC BY-SA 4.0');
		expect($('.dianji-note-inline').textContent).toBe('帝載,天也');        // 夹注小字
		expect($$('.dianji-p.is-p .dianji-pb').map((b)=>b.textContent)).toEqual(['叶1a', '1b']);   // 页边页码(带「叶」字,和段号分开)+ 段中换页
		expect($$('.dianji-pno').map((x)=>x.textContent)).toEqual(['1']);      // 段号不给篇名、图编号
		expect($('.dianji-reader-tools button[aria-label="上一卷"]').disabled).toBe(true);
		click($('.dianji-reader-tools button[aria-label="下一卷"]')); await flush();
		expect($('.dianji-chapter-title').textContent).toBe('六親論');
		click(byText('.dianji-reader-bar button', '书库')); await flush();
		expect($('.dianji-rail')).toBeTruthy();
		expect(byText('.dianji-continue-item', '滴天髓').textContent).toContain('六親論');
	});
	test('🔴 引:点了显示「已引」,再点一次移出;整卷同理', async ()=>{
		click($$('.dianji-cover')[0]); await flush();
		click(byText('.dianji-panel-actions button', '开始阅读')); await flush();
		const handle = ()=>$('.dianji-p.is-p .dianji-handle');
		const key = (k)=>act(()=>{ handle().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
		expect($('.dianji-p.is-p .dianji-mk-cite')).toBeFalsy();
		// 段旁「⋯」点开是这一段的菜单(引进 AI 参考 / 收藏 / 复制 …)
		click(handle()); await flush(60);
		expect(Array.from(document.querySelectorAll('.dianji-para-menu .ant-dropdown-menu-item')).map((x)=>x.textContent).join('|')).toContain('加入 AI 分析的参考');
		click(handle()); await flush(60);
		// 「⋯」上按 Q = 引进 AI 参考;再按一次移出;段旁记号跟着变
		key('q'); await flush(60);
		expect($('.dianji-p.is-p .dianji-mk-cite')).toBeTruthy();
		expect(handle().getAttribute('aria-describedby')).toBeTruthy();
		expect((loadUiPrefs().referenceIds || [])).toHaveLength(1);
		key('q'); await flush(60);
		expect($('.dianji-p.is-p .dianji-mk-cite')).toBeFalsy();
		expect((loadUiPrefs().referenceIds || [])).toHaveLength(0);
		// 整卷引用在右栏「引用」页
		click(byText('.dianji-side-tabs [role="tab"]', '引用')); await flush();
		const whole = ()=>byText('.dianji-reader-side button', '整卷');
		click(whole()); await flush(60);
		expect(whole().textContent).toBe('整卷已在参考里 · 移出');
	});
	test('书库没打开:说清楚并给重试', async ()=>{
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		fetchDianjiCatalog.mockRejectedValueOnce(new Error('dianji.data.missing'));
		act(()=>{ ReactDOM.render(<DianJiMain />, host); });
		await flush();
		expect(host.textContent).toContain('书库没打开');
		expect(host.textContent).toContain('ERR:dianji.data.missing');
	});
});

describe('检索', ()=>{
	const HIT = (o)=>({ bookId: 'ditiansui', bookTitle: '滴天髓', category: '八字', era: '明', dynasty: '明清傳本', author: '劉基注', chapter: 1, chapterTitle: '六親論', paragraph: 1, head: '', page: '002-1a', inNote: false, inHeading: false, count: 1, before: '前文　　　', match: '羊刃', after: '重重必克妻', ...o });
	const RES = { queries: ['羊刃', '陽刃'], totalHits: 9, totalParas: 70, bookHits: 2, truncated: true, elapsedMs: 4, sort: 'relevance',
		hits: [HIT({ count: 3 }), HIT({ bookId: 'sanming', bookTitle: '三命通會', dynasty: '明', author: '萬民英', chapter: 0, chapterTitle: '卷一', paragraph: 5, head: '論羊刃', page: '001-3a', before: '論', match: '陽刃', after: '', inNote: true })],
		facets: { category: [{ name: '八字', count: 70 }], era: [{ name: '明', count: 70 }], book: [{ id: 'ditiansui', title: '滴天髓', count: 60 }, { id: 'sanming', title: '三命通會', count: 10 }] },
		titleHits: [], books: [],
		// 关系图谱数「同段一起出现」用的命中段原文:飛刃两段都有(一段与陽刃写在同一小句),萬民英一段
		paraTexts: [
			{ bookId: 'ditiansui', chapter: 1, chapterTitle: '六親論', paragraph: 1, no: 2, kind: 'p', head: '', text: '羊刃重重必克妻,飛刃相沖。' },
			{ bookId: 'sanming', chapter: 0, chapterTitle: '卷一', paragraph: 5, no: 4, kind: 'p', head: '論羊刃', text: '論陽刃與飛刃,萬民英曰。' },
		], textsTruncated: false };
	const BASE_REQ = { q: '羊刃', sort: 'relevance', bodyOnly: false, exact: false, categories: [], eras: [], books: [], also: [], texts: 0, offset: 0, limit: 60, perBook: 1 };
	const TEXTS_REQ = { ...BASE_REQ, texts: 600, limit: 1 };   // 图谱打开时补取命中段原文(只要原文)
	const search = async (q)=>{ const input = $('.dianji-searchbox input'); setInput(input, q); pressEnter(input); await flush(); };
	test('🔴 一段一条:摘录里命中处都标出、连续空白收成一个;出处行写书、卷、篇、原书页、时代作者;点一条进阅读器并标出那一段', async ()=>{
		searchDianji.mockResolvedValue(RES);
		await search('羊刃');
		expect(searchDianji).toHaveBeenCalledWith(BASE_REQ);
		expect($('.dianji-search .dianji-sub').textContent).toContain('70 段 · 9 处 · 2 本书');
		expect($('.dianji-search .dianji-sub').textContent).toContain('「陽刃」');
		const rows = $$('.dianji-result');
		expect(rows).toHaveLength(2);
		expect(rows[0].querySelector('.dianji-result-text').textContent).toBe('…前文 羊刃重重必克妻…');
		expect(rows[0].querySelector('.dianji-result-cite').textContent).toContain('此段 3 处');
		expect(rows[1].querySelector('.dianji-result-cite').textContent).toBe('《三命通會》卷一 · 論羊刃 · 原书 001-3a〔明〕萬民英注文');
		click(rows[0]); await flush();
		expect(fetchDianjiChapter).toHaveBeenCalledWith('ditiansui', 1, 'reading');
		const target = $('.dianji-p.is-target');
		expect(target.getAttribute('data-p')).toBe('1');
		expect(target.querySelector('mark').textContent).toBe('羊刃');
	});
	test('🔴 从阅读页返回:检索结果原样还在,不重查', async ()=>{
		searchDianji.mockResolvedValue(RES);
		await search('羊刃');
		expect(searchDianji).toHaveBeenCalledTimes(1);
		click($('.dianji-result')); await flush();
		expect($('.dianji-reader')).toBeTruthy();
		const back = $('.dianji-reader-bar .is-back');
		expect(back.textContent).toContain('检索「羊刃」');      // 返回写明去处:从检索结果进来的回检索结果
		click(back); await flush();
		expect($$('.dianji-result')).toHaveLength(2);
		expect(searchDianji).toHaveBeenCalledTimes(1);          // 回来没有再发一次检索
	});
	test('🔴 分布即筛选:每一条带段数、点了只看它(按下态)、范围写成小签可去掉;改选项重查;再列下一页接在后面(不再要原文)', async ()=>{
		searchDianji.mockResolvedValue(RES);
		await search('羊刃');
		const item = byText('.dianji-dist-bar', '三命通會');
		expect(item.textContent).toBe('三命通會10');
		expect(item.getAttribute('aria-pressed')).toBe('false');
		click(item); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, books: ['sanming'] });
		expect(byText('.dianji-dist-bar', '三命通會').getAttribute('aria-pressed')).toBe('true');
		const chip = byText('.dianji-search-chip', '《三命通會》');
		expect(chip.querySelector('button').getAttribute('aria-label')).toBe('去掉:《三命通會》');
		click(chip.querySelector('button')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith(BASE_REQ);
		expect($('.dianji-search-chip')).toBe(null);
		// 按时代:竖柱,写最早见于哪个时代;点柱子只看那一时代
		expect(byText('.dianji-dist h3', '按时代').textContent).toContain('最早见于明');
		click(byText('.dianji-dist-col', '明')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, eras: ['明'] });
		click(byText('.dianji-search-chip', '时代 · 明').querySelector('button')); await flush();
		click(byText('.dianji-check', '只搜正文').querySelector('input')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, bodyOnly: true });
		click(byText('.dianji-search-sort .ant-radio-button-wrapper', '按年代')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, bodyOnly: true, sort: 'era' });
		searchDianji.mockResolvedValue({ ...RES, hits: [HIT({ paragraph: 9 })] });
		click(byText('.dianji-more button', '再列')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, bodyOnly: true, sort: 'era', offset: 2, texts: 0 });
		expect($$('.dianji-result')).toHaveLength(3);
	});
	test('🔴 关系图谱:同段出现的词成节点(读屏念出同段几段与原文),出自的书在下方;点节点出实体卡;「并进这次」= 同段还要有,小签去掉回原样;Esc 收起、焦点回按钮', async ()=>{
		searchDianji.mockResolvedValue({ ...RES, paraTexts: undefined, textsTruncated: undefined });
		await search('羊刃');
		expect(searchDianji).toHaveBeenLastCalledWith(BASE_REQ);   // 图谱没开:不要原文(几百段,包大)
		searchDianji.mockResolvedValue(RES);
		const btn = byText('.dianji-graph-toggle', '关系图谱');
		expect(btn.getAttribute('aria-expanded')).toBe('false');
		click(btn); await flush(80);
		expect(searchDianji).toHaveBeenLastCalledWith(TEXTS_REQ);   // 打开了:补取原文,并进这次结果
		const graph = $('.dianji-graph');
		expect(graph).toBeTruthy();
		expect(document.activeElement).toBe(graph);
		const nodes = $$('.dianji-graph-node');
		const label = (n)=>n.getAttribute('aria-label');
		const fei = nodes.find((n)=>label(n).indexOf('飛刃') >= 0);
		expect(label(fei)).toBe('术语「飛刃」:与「羊刃」同段 2 段,原文「論陽刃與飛刃」');
		expect(nodes.some((n)=>label(n) === '人名「萬民英」:与「羊刃」同段 1 段')).toBe(true);
		expect($$('.dianji-graph-node.is-source').map(label)).toEqual(['出自的书《滴天髓》:「羊刃」在这本书里 60 段', '出自的书《三命通會》:「羊刃」在这本书里 10 段']);
		// 检索词本身与它的另一种写法不成节点
		expect(nodes.some((n)=>/「(羊刃|陽刃)」:/.test(label(n)))).toBe(false);
		// 线上写原文那一小句
		expect($$('.dianji-graph-elabel text').map((t)=>t.textContent)).toContain('論陽刃與飛刃');
		click(fei); await flush();
		expect(fei.getAttribute('aria-pressed')).toBe('true');
		expect($('.dianji-graph-svg').getAttribute('class')).toContain('has-pick');
		const card = $('.dianji-graph .dianji-entcard');
		expect(card.textContent).toContain('論陽刃與飛刃');
		expect(card.textContent).toContain('2 段同时写到它');
		click(byText('.dianji-graph .dianji-entcard button', '并进这次')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, also: ['飛刃'], texts: 600 });   // 图谱开着:随检索一起要原文
		const chip = byText('.dianji-search-chip', '同段还要有「飛刃」');
		click(chip.querySelector('button')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, texts: 600 });
		// 出自的书:卡上「只看这本里的」= 按书筛;筛了以后下面只画勾着的那本(书这一组的分面照样列全部,图不跟它)
		click($$('.dianji-graph-node.is-source')[1]); await flush();
		click(byText('.dianji-graph .dianji-entcard button', '只看这本里的')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, books: ['sanming'], texts: 600 });
		expect($$('.dianji-graph-node.is-source').map(label)).toEqual(['出自的书《三命通會》:「羊刃」在这本书里 10 段']);
		// Esc 收起浮着的图谱,焦点回到「关系图谱」按钮
		act(()=>{ $('.dianji-graph').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
		await flush();
		expect($('.dianji-graph')).toBe(null);
		expect(document.activeElement).toBe(byText('.dianji-graph-toggle', '关系图谱'));
	});
	test('关系图谱:以节点的词重新检索;卡里的原文出处点了进书落到那一段', async ()=>{
		searchDianji.mockResolvedValue(RES);
		await search('羊刃');
		click(byText('.dianji-graph-toggle', '关系图谱')); await flush(80);
		const fei = $$('.dianji-graph-node').find((n)=>n.getAttribute('aria-label').indexOf('飛刃') >= 0);
		click(fei); await flush();
		const where = byText('.dianji-graph .dianji-entcard-rel button', '三命通會');
		// 段号照阅读器页边的编法(后端给的显示段号),不拿块序冒充
		expect(where.textContent).toBe('《三命通會》 卷一 · 論羊刃 第 4 段');
		click(byText('.dianji-graph .dianji-entcard button', '以「飛刃」检索')); await flush(80);
		// 从浮着的图谱换词:图谱照旧开着、随检索要原文,焦点进图谱
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, q: '飛刃', texts: 600 });
		expect($('.dianji-search .dianji-h1').textContent).toBe('「飛刃」');
		expect($('.dianji-graph')).toBeTruthy();
		expect(document.activeElement).toBe($('.dianji-graph'));
	});
	test('🔴 关系图谱的双击:第二下不另算一次点;双击认第一下按下的那个节点(两下之间图挪了也不换对象)', async ()=>{
		searchDianji.mockResolvedValue(RES);
		await search('羊刃');
		click(byText('.dianji-graph-toggle', '关系图谱')); await flush(80);
		const nodeOf = (w)=>$$('.dianji-graph-node').find((n)=>n.getAttribute('aria-label').indexOf(w) >= 0);
		const fire = (el, type, detail)=>act(()=>{ el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail })); });
		fire(nodeOf('飛刃'), 'click', 1);
		await flush();
		expect(nodeOf('飛刃').getAttribute('aria-pressed')).toBe('true');
		// 第二下落到了别的节点上:不切换选中
		fire(nodeOf('萬民英'), 'click', 2);
		await flush();
		expect(nodeOf('飛刃').getAttribute('aria-pressed')).toBe('true');
		expect(nodeOf('萬民英').getAttribute('aria-pressed')).toBe('false');
		fire(nodeOf('萬民英'), 'dblclick', 2);
		await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, q: '飛刃', texts: 600 });
	});
	test('🔴 从图谱的卡进书再返回:图谱开着、那个节点仍选中、焦点回到它;分布展开的样子照旧;不重查', async ()=>{
		const many = Array.from({ length: 10 }, (_, i)=>({ id: i ? `b${i}` : 'sanming', title: i ? `第${i}本書` : '三命通會', count: 30 - i }));
		searchDianji.mockResolvedValue({ ...RES, facets: { ...RES.facets, book: many } });
		await search('羊刃');
		click(byText('.dianji-dist .dianji-link', '其余 2 本')); await flush();
		expect($$('.dianji-dist-bar').filter((b)=>/第\d本書/.test(b.textContent))).toHaveLength(9);
		click(byText('.dianji-graph-toggle', '关系图谱')); await flush(80);
		// 检索本身(列结果那种请求)发了几次;卡上「本库出现几处」的现查不算
		const mainCalls = ()=>searchDianji.mock.calls.filter(([a])=>a && a.q === '羊刃' && a.perBook === 1).length;
		const calls = mainCalls();
		const fei = ()=>$$('.dianji-graph-node').find((n)=>n.getAttribute('aria-label').indexOf('飛刃') >= 0);
		click(fei()); await flush();
		click(byText('.dianji-graph .dianji-entcard-rel button', '三命通會')); await flush();
		expect($('.dianji-reader')).toBeTruthy();
		click($('.dianji-reader-bar .is-back')); await flush(120);
		expect($('.dianji-graph')).toBeTruthy();
		expect(fei().getAttribute('aria-pressed')).toBe('true');
		expect($('.dianji-graph .dianji-entcard')).toBeTruthy();
		expect(document.activeElement).toBe(fei());
		expect(byText('.dianji-dist .dianji-link', '收起')).toBeTruthy();
		expect(mainCalls()).toBe(calls);
	});
	test('换了词以后,上一次还在路上的检索回来也不认:不写坏这次记着的结果,进书再回来仍是这次的', async ()=>{
		let lateA = null;
		searchDianji.mockImplementationOnce(()=>new Promise((r)=>{ lateA = r; }));
		await search('羊刃');
		searchDianji.mockResolvedValue({ ...RES, queries: ['飛刃'], totalParas: 1, hits: [HIT({ match: '飛刃', before: '', after: '相沖' })] });
		await search('飛刃');
		await act(async ()=>{ lateA(RES); });
		await flush();
		expect($('.dianji-search .dianji-h1').textContent).toBe('「飛刃」');
		expect($$('.dianji-result')).toHaveLength(1);
		const calls = searchDianji.mock.calls.length;
		click($('.dianji-result')); await flush();
		click($('.dianji-reader-bar .is-back')); await flush();
		expect($$('.dianji-result')).toHaveLength(1);
		expect($('.dianji-result-text').textContent).toContain('飛刃');
		expect(searchDianji.mock.calls.length).toBe(calls);   // 回来没有重查
	});
	test('没有命中:给下一步;书目页签列书名 / 作者里有这个词的书;输入时书名直达', async ()=>{
		searchDianji.mockResolvedValue({ ...RES, totalHits: 0, totalParas: 0, bookHits: 0, hits: [], facets: { category: [], era: [], book: [] }, titleHits: [{ id: 'sanming', title: '三命通會', author: '萬民英', dynasty: '明', category: '八字' }], queries: ['无此词'] });
		await search('无此词');
		expect($('.dianji-empty').textContent).toContain('全库没有「无此词」');
		click(byText('.dianji-search-head .ant-radio-button-wrapper', '书目')); await flush();
		expect(byText('.dianji-hitbooks button', '三命通會')).toBeTruthy();
		setInput($('.dianji-searchbox input'), '三命');
		await flush();
		const hit = $('.dianji-suggest button');
		expect(hit.textContent).toContain('三命通會');
		click(hit); await flush();
		expect($('.dianji-search')).toBe(null);
		expect($$('.dianji-cover')[1].getAttribute('aria-current')).toBe('true');
	});
});

describe('阅读器:目录、底本层、对照', ()=>{
	const openBook = async (layer)=>{
		if(layer){ window.localStorage.setItem(DIANJI_STATE_KEY, JSON.stringify({ view: 'reader', bookId: 'ditiansui', chapter: 0, layer })); act(()=>{ ReactDOM.unmountComponentAtNode(host); }); act(()=>{ ReactDOM.render(<DianJiMain />, host); }); await flush(); return; }
		click($$('.dianji-cover')[0]); await flush();
		click(byText('.dianji-panel-actions button', '开始阅读')); await flush();
	};
	test('🔴 目录两级:当前卷展开、列篇名;点别的卷进那一卷;点篇名落到那一段', async ()=>{
		await openBook();
		const toc = $('.dianji-reader-toc');
		expect(Array.from(toc.querySelectorAll('.dianji-toc-go')).map((b)=>b.querySelector('.dianji-toc-title').textContent)).toEqual(['通神論', '六親論']);
		expect(Array.from(toc.querySelectorAll('.dianji-toc-heads button')).map((b)=>b.textContent)).toEqual(['天道']);
		expect(toc.querySelector('.dianji-toc-go.is-on').textContent).toContain('通神論');
		click(byText('.dianji-toc-go', '六親論')); await flush();
		expect($('.dianji-chapter-title').textContent).toBe('六親論');
	});
	test('🔴 底本层:按原书行款竖排,一页一张,小注画成两小列', async ()=>{
		await openBook('base');
		expect(fetchDianjiChapter).toHaveBeenLastCalledWith('ditiansui', 0, 'both');
		const folios = $$('.dianji-folio');
		expect(folios.map((f)=>f.getAttribute('data-page'))).toEqual(['001-1a', '001-1b']);
		expect(folios[0].querySelectorAll('.dianji-col')).toHaveLength(2);
		expect(Array.from(folios[1].querySelectorAll('.dianji-wari > span')).map((x)=>x.textContent)).toEqual(['帝載', '天也']);
	});
	test('🔴 页边页码一点:转到对照,右边停在那一页底本', async ()=>{
		await openBook();
		click($$('.dianji-p.is-p .dianji-pb')[1]); await flush();
		expect(JSON.parse(window.localStorage.getItem(DIANJI_STATE_KEY)).layer).toBe('both');
		expect($('.dianji-compare .dianji-folio').getAttribute('data-page')).toBe('001-1b');
		expect($('.dianji-compare-bar').textContent).toContain('第 1 叶后半叶');
	});
	test('🔴 对照的金线:选中一句,右边底本停在它起头的那一页、把这几个字描金;句子接到下一页的写明', async ()=>{
		await openBook('both');
		act(()=>{ $('.dianji-p.is-p .dianji-handle').dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true })); });
		await flush(60);
		expect($('.dianji-selbar')).toBeTruthy();
		expect($('.dianji-compare .dianji-folio').getAttribute('data-page')).toBe('001-1a');
		expect($$('.dianji-compare .dianji-folio-mark').map((x)=>x.textContent).join('')).toBe('欲識三元萬法宗');
		expect($('.dianji-compare-note').textContent).toContain('跨页');
		// 收起选区:金线与说明都撤
		act(()=>{ $('.dianji-selbar').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
		await flush();
		expect($('.dianji-compare .dianji-folio-mark')).toBe(null);
		expect($('.dianji-compare-note')).toBe(null);
	});
	test('🔴 竖排眉批:写了批注的划线,批注以朱字写在天头、对着被批的字;字旁不再另写朱批;点眉批打开这条批注;开关关了照横排的样子', async ()=>{
		const body = CHAPTERS[0].blocks[1];
		act(()=>{ saveDianjiNote({ book: 'ditiansui', mine: false, chapter: 0, title: '滴天髓', chapterTitle: '通神論', anchor: makeAnchor(sourceText(body), 1, 0, 4), color: 'yellow', note: '三元謂天地人' }); });
		const tall = jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function h(){ return this.classList && this.classList.contains('dianji-reader-text') ? 600 : 0; });
		const rects = jest.spyOn(Element.prototype, 'getClientRects').mockImplementation(function r(){ return this.hasAttribute && this.hasAttribute('data-ann') ? [{ left: 500, right: 520, top: 160, bottom: 240, width: 20, height: 80 }] : []; });
		const reopen = async (extra)=>{
			act(()=>{ ReactDOM.unmountComponentAtNode(host); });
			window.localStorage.setItem(DIANJI_STATE_KEY, JSON.stringify({ view: 'reader', bookId: 'ditiansui', chapter: 0, layer: 'reading', writing: 'v', zhupi: true, ...extra }));
			act(()=>{ ReactDOM.render(<DianJiMain />, host); });
			await flush(60);
		};
		try{
			await reopen({});
			expect($('.dianji-reader-text').classList.contains('has-mei')).toBe(true);
			const mei = $('.dianji-mei');
			expect(mei.textContent).toBe('三元謂天地人');
			// 眉批只是划线上批注的另一种摆法:对读屏隐藏,读屏走划线本身(划线的读屏名里带着批注)
			expect(mei.getAttribute('aria-hidden')).toBe('true');
			expect(mei.getAttribute('title')).toContain('批在「欲識三元」上');
			expect($('.dianji-hl[data-ann]').getAttribute('aria-label')).toContain('批注:三元謂天地人');
			expect($('.dianji-mei-lead.is-v')).toBeTruthy();
			// 停在眉批上:被批的字加框;移开撤掉
			act(()=>{ mei.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })); });
			await flush();
			expect($('.dianji-hl[data-ann]').classList.contains('is-mei-hot')).toBe(true);
			act(()=>{ mei.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); });
			await flush();
			expect($('.dianji-hl[data-ann]').classList.contains('is-mei-hot')).toBe(false);
			expect($('.dianji-zhupi')).toBe(null);
			click(mei); await flush();
			expect($('.dianji-selbar')).toBeTruthy();
			await reopen({ meipi: false });
			expect($('.dianji-mei')).toBe(null);
			expect($('.dianji-reader-text').classList.contains('has-mei')).toBe(false);
			expect($('.dianji-zhupi').textContent).toBe('〔三元謂天地人〕');
		}finally{
			tall.mockRestore();
			rects.mockRestore();
		}
	});
});
