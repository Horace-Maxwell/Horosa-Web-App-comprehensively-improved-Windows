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
import DianJiMain, { coverTitle } from '../DianJiMain';
import { readerDocking } from '../DianJiReader';
import { fetchDianjiCatalog, fetchDianjiBook, fetchDianjiChapter, searchDianji } from '../../../services/dianji';
import { DIANJI_STATE_KEY, listDianjiRecent } from '../../../utils/dianjiState';
import { requestOpenDianjiCite } from '../../../utils/dianjiCiteLinks';
import { citeKeyOf } from '../../../utils/dianjiCite';
import { AI_ANALYSIS_STORES, clearStore, loadUiPrefs } from '../../../utils/aiAnalysisStore';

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
	fetchDianjiChapter.mockImplementation(async (id, idx)=>CHAPTERS[idx]);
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
	test('三个筛选框都在、各有读屏名;没筛时不出「筛出」与「清空」', ()=>{
		const boxes = $$('.dianji-filters .ant-select');
		expect(boxes).toHaveLength(3);
		expect($$('.dianji-filters [aria-label]').map((el)=>el.getAttribute('aria-label'))).toEqual(expect.arrayContaining(['按完整程度筛选', '按时代筛选', '按数字文本来源筛选']));
		expect($('.dianji-filters-n')).toBe(null);
		expect(byText('.dianji-filters .dianji-link', '清空筛选')).toBeUndefined();
	});
	test('🔴 按时代筛:只剩符合的书,写明筛出几种 / 共几种;清空筛选回到全部', async ()=>{
		await remount({ filterEra: '明' });
		expect($$('.dianji-cover .dianji-cover-slip b').map((b)=>b.textContent)).toEqual(['滴天髓', '三命通會']);   // 「明清傳本」按先出现的归明
		expect($('.dianji-filters-n').textContent).toBe('筛出 2 种(共 3 种)');
		expect($('.dianji-sub').textContent).toContain('2 种');
		click(byText('.dianji-filters .dianji-link', '清空筛选')); await flush();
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
		expect(readerDocking(1144, 17)).toEqual({ toc: true, side: true });     // 248 + 300 + 120 + 28 × 17(段旁一列 28px)
		expect(readerDocking(1143, 17)).toEqual({ toc: true, side: false });
		expect(readerDocking(776, 17)).toEqual({ toc: true, side: false });      // 248 + 120 + 24 × 17
		expect(readerDocking(775, 17)).toEqual({ toc: false, side: false });
		expect(readerDocking(1200, 22)).toEqual({ toc: true, side: false });     // 字大一档,同样的宽度资料栏就收起
		expect(readerDocking(1500, 17, true)).toEqual({ toc: true, side: false }); // 对照多一栏原书页(360):先让资料栏浮起
		expect(readerDocking(1136, 17, true)).toEqual({ toc: true, side: false });
		expect(readerDocking(1135, 17, true)).toEqual({ toc: false, side: false });
	});
});

describe('看一本书 → 开读', ()=>{
	test('点封面:右侧出来历与卷目;点卷目进阅读器并记进「接着读」', async ()=>{
		click($$('.dianji-cover')[0]);
		await flush();
		expect(fetchDianjiBook).toHaveBeenCalledWith('ditiansui');
		expect($('.dianji-panel-title').textContent).toBe('滴天髓');
		expect($('.dianji-panel').textContent).toContain('Kanseki Repository(2026-07-15 取) · CC BY-SA 4.0');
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
		expect($('.dianji-reader-side')).toBeFalsy();                         // 右栏缺省收起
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
		// 整卷引用在右栏:工具条「侧栏」打开
		click($('.dianji-reader-bar button[aria-label^="侧栏"]')); await flush();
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
		titleHits: [], books: [] };
	const BASE_REQ = { q: '羊刃', sort: 'relevance', bodyOnly: false, exact: false, categories: [], eras: [], books: [], offset: 0, limit: 60, perBook: 1 };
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
	test('🔴 勾选筛选带计数、改选项重查;再列下一页接在后面', async ()=>{
		searchDianji.mockResolvedValue(RES);
		await search('羊刃');
		const item = byText('.dianji-facet-item', '三命通會');
		expect(item.textContent).toBe('三命通會10');
		click(item.querySelector('input')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, books: ['sanming'] });
		click(byText('.dianji-facets-head button', '全部清除')); await flush();
		click(byText('.dianji-check', '只搜正文').querySelector('input')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, bodyOnly: true });
		click(byText('.dianji-search-sort .ant-radio-button-wrapper', '按年代')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, bodyOnly: true, sort: 'era' });
		searchDianji.mockResolvedValue({ ...RES, hits: [HIT({ paragraph: 9 })] });
		click(byText('.dianji-more button', '再列')); await flush();
		expect(searchDianji).toHaveBeenLastCalledWith({ ...BASE_REQ, bodyOnly: true, sort: 'era', offset: 2 });
		expect($$('.dianji-result')).toHaveLength(3);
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
});
