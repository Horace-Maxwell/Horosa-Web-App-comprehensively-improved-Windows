// 典籍:正文处理(段落归类 / 高亮切片 / 自己的书怎么分卷 / 引用文字)、本机状态(阅读设置 / 最近读过 / 摘句)、引用到 AI 分析。
import { classifyParagraph, splitByQueries, charCountText, splitUserBook, splitParagraphs, buildCitationText, citationName, USER_CHAPTER_CHARS } from '../dianjiText';
import { normalizeDianjiState, loadDianjiState, saveDianjiState, touchDianjiRecent, listDianjiRecent, toggleDianjiMark, listDianjiMarks, isDianjiMarked,
	DIANJI_STATE_KEY, DIANJI_RECENT_KEY, DIANJI_MARKS_KEY, DIANJI_RECENT_MAX, DIANJI_MARKS_MAX, DIANJI_FONT_STEPS } from '../dianjiState';
import { citeToAiAnalysis, unciteFromAiAnalysis, listActiveCites, citeKeyOf, DIANJI_CITE_TAG, DIANJI_CITE_MAX_CHARS } from '../dianjiCite';
import { AI_ANALYSIS_STORES, listStoreRecords, clearStore, loadUiPrefs } from '../aiAnalysisStore';
import { registerWorkspaceUi } from '../aiTools/workspaceBridge';
import { STORAGE_KEY_REGISTRY } from '../storageKeyRegistry';

beforeEach(async ()=>{ window.localStorage.clear(); await clearStore(AI_ANALYSIS_STORES.materials); });

describe('正文处理', ()=>{
	test('段落归类:小标题 / 图注 / 表 / 歌诀(段内换行)/ 普通段;零星加粗记号不显示', ()=>{
		expect(classifyParagraph('### 論十干')).toEqual({ kind: 'heading', level: 3, text: '論十干' });
		expect(classifyParagraph('#### 序一').level).toBe(4);
		expect(classifyParagraph('〔图:太極圖〕')).toEqual({ kind: 'figure', text: '太極圖' });
		expect(classifyParagraph('| 甲 | 乙 |\n| 丙 | 丁 |').kind).toBe('table');
		expect(classifyParagraph('甲子乙丑海中金\n丙寅丁卯爐中火').kind).toBe('verse');
		expect(classifyParagraph('主得**兇悖之夫')).toEqual({ kind: 'text', text: '主得兇悖之夫' });
		expect(classifyParagraph('### 标题\n正文').kind).toBe('verse');   // 带正文的不算小标题
	});
	test('高亮切片:多个写法都标、长的优先、不重叠;没有检索词时整段原样', ()=>{
		expect(splitByQueries('陽刃者羊刃也', ['羊刃', '陽刃'])).toEqual([{ text: '陽刃', hit: true }, { text: '者', hit: false }, { text: '羊刃', hit: true }, { text: '也', hit: false }]);
		expect(splitByQueries('羊刃格', ['羊', '羊刃'])[0]).toEqual({ text: '羊刃', hit: true });
		expect(splitByQueries('无关', [])).toEqual([{ text: '无关', hit: false }]);
	});
	test('字数说法', ()=>{
		expect([charCountText(6073912), charCountText(19474), charCountText(20000), charCountText(856)]).toEqual(['607 万字', '1.9 万字', '2 万字', '856 字']);
	});
	test('自己的书分卷:认得出卷名就按卷名(之前的算卷首);认不出按篇幅在段落边界切', ()=>{
		const a = splitUserBook('前言一段\n\n卷一\n甲乙丙\n\n丁戊\n\n卷二 論命\n己庚');
		expect(a.map((c)=>c.title)).toEqual(['卷首', '卷一', '卷二 論命']);
		expect(a[1].text).toBe('甲乙丙\n\n丁戊');
		const md = splitUserBook('# 书名\n\n## 第一章\n内容一\n\n## 第二章\n内容二');
		expect(md.map((c)=>c.title)).toEqual(['书名', '第一章', '第二章']);
		const para = '这一段有些文字。'.repeat(50);   // 400 字
		const plain = splitUserBook(Array.from({ length: 20 }, ()=>para).join('\n\n'));
		expect(plain.length).toBeGreaterThan(1);
		plain.forEach((c)=>expect(c.text.length).toBeLessThanOrEqual(USER_CHAPTER_CHARS + para.length + 2));
		expect(plain.map((c)=>c.text).join('\n\n')).toBe(Array.from({ length: 20 }, ()=>para).join('\n\n'));   // 一字不丢
		expect(splitUserBook('   ')).toEqual([]);
		expect(splitParagraphs('一\n\n\n二\n三\n\n')).toEqual(['一', '二\n三']);
	});
	test('引用文字:第一行写明出处,正文照原样', ()=>{
		const t = buildCitationText({ title: '三命通會', author: '萬民英', dynasty: '明', chapterTitle: '卷三', paragraphs: ['### 論羊刃', '羊刃者…'], from: 13, sourceName: '中文维基文库' });
		expect(t.split('\n')[0]).toBe('【出处】《三命通會》(明 萬民英) · 卷三 · 第 14 段起 · 数字文本来自中文维基文库');
		expect(t).toContain('論羊刃\n\n羊刃者…');
		expect(buildCitationText({ title: '家藏本', paragraphs: ['x'], mine: true }).split('\n')[0]).toBe('【出处】《家藏本》 · 我的藏书');
		expect(citationName({ title: '三命通會', chapterTitle: '卷三' })).toBe('《三命通會》 卷三');
	});
});

describe('本机状态', ()=>{
	test('三把存储键都登记了(备份 / 恢复随全站规矩)', ()=>{
		const keys = STORAGE_KEY_REGISTRY.map((x)=>x.key);
		[DIANJI_STATE_KEY, DIANJI_RECENT_KEY, DIANJI_MARKS_KEY].forEach((k)=>expect(keys).toContain(k));
	});
	test('阅读设置:坏值回缺省;存了再读一致', ()=>{
		expect(normalizeDianjiState({ view: 'nope', layer: 'x', fontStep: 99, chapter: -3, listMode: 7 })).toEqual(expect.objectContaining({ view: 'shelf', layer: 'reading', fontStep: 1, chapter: 0, listMode: 'spines', panelOpen: true }));
		saveDianjiState({ view: 'reader', bookId: 'sanming-tonghui', chapter: 3, fontStep: DIANJI_FONT_STEPS.length - 1, layer: 'both' });
		expect(loadDianjiState()).toEqual(expect.objectContaining({ view: 'reader', bookId: 'sanming-tonghui', chapter: 3, fontStep: 3, layer: 'both' }));
		window.localStorage.setItem(DIANJI_STATE_KEY, '不是 JSON');
		expect(loadDianjiState().view).toBe('shelf');
	});
	test('最近读过:一本书一条、新的在前、封顶;内置书与自己的书同名编号不相混', ()=>{
		for(let i = 0; i < DIANJI_RECENT_MAX + 3; i++){ touchDianjiRecent({ book: `b${i}`, title: `书${i}`, chapter: i }); }
		touchDianjiRecent({ book: 'b5', title: '书5', chapter: 9, chapterTitle: '卷十' });
		touchDianjiRecent({ book: 'b5', mine: true, title: '我的', chapter: 1 });
		const list = listDianjiRecent();
		expect(list.length).toBe(DIANJI_RECENT_MAX);
		expect(list.slice(0, 2).map((r)=>[r.book, r.mine, r.chapter])).toEqual([['b5', true, 1], ['b5', false, 9]]);
		expect(list.filter((r)=>r.book === 'b5' && !r.mine).length).toBe(1);
	});
	test('🔴 摘句:再点一次是移出;满了不挤掉旧的', ()=>{
		const pos = { book: 'b', chapter: 2, paragraph: 7, title: '书', chapterTitle: '卷三', text: '羊刃者…' };
		expect(toggleDianjiMark(pos).marked).toBe(true);
		expect(isDianjiMarked(pos)).toBe(true);
		expect(toggleDianjiMark(pos).marked).toBe(false);
		expect(listDianjiMarks()).toEqual([]);
		window.localStorage.setItem(DIANJI_MARKS_KEY, JSON.stringify(Array.from({ length: DIANJI_MARKS_MAX }, (_, i)=>({ book: 'x', chapter: 0, paragraph: i, text: `t${i}`, ts: i + 1 }))));
		const full = toggleDianjiMark(pos);
		expect([full.marked, full.full, listDianjiMarks().length]).toEqual([false, true, DIANJI_MARKS_MAX]);
		expect(listDianjiMarks().some((m)=>m.paragraph === 0 && m.book === 'x')).toBe(true);   // 最旧的那条还在
	});
});

describe('引用到 AI 分析', ()=>{
	test('存成资料库里的一条带出处的笔记,并记进参考项;同一处再引不重复建', async ()=>{
		const key = citeKeyOf({ book: 'sanming-tonghui', chapter: 2, from: 13, to: 13 });
		expect(key).toBe('dianji:sanming-tonghui:2:13-13');
		expect(citeKeyOf({ book: 'm1', mine: true, chapter: 0 })).toBe('mine:m1:0:all');
		const r1 = await citeToAiAnalysis({ key, name: '《三命通會》 卷三 第 14 段', text: '【出处】…\n\n羊刃者…' });
		expect([r1.created, r1.live, r1.total]).toEqual([true, false, 1]);
		const mats = await listStoreRecords(AI_ANALYSIS_STORES.materials);
		expect(mats.length).toBe(1);
		expect([mats[0].kind, mats[0].tags, mats[0].citeKey, mats[0].createdBy, mats[0].extractedText]).toEqual(['note', [DIANJI_CITE_TAG], key, 'dianji', '【出处】…\n\n羊刃者…']);
		expect(loadUiPrefs().referenceIds).toEqual([`material:${mats[0].id}`]);
		const r2 = await citeToAiAnalysis({ key, name: 'x', text: '【出处】…\n\n羊刃者…' });
		expect([r2.created, r2.materialId, r2.total]).toEqual([false, r1.materialId, 1]);
		expect((await listStoreRecords(AI_ANALYSIS_STORES.materials)).length).toBe(1);
	});
	test('AI 分析页开着时当场挂上;空的 / 太长的不存', async ()=>{
		const seen = [];
		const off = registerWorkspaceUi({ addChatReference: async (ref)=>{ seen.push(ref); } });
		const r = await citeToAiAnalysis({ key: 'dianji:b:0:all', name: 'n', text: '正文' });
		off();
		expect([r.live, seen]).toEqual([true, [`material:${r.materialId}`]]);
		await expect(citeToAiAnalysis({ key: 'k', name: 'n', text: '   ' })).rejects.toThrow('dianji.cite.empty');
		await expect(citeToAiAnalysis({ key: 'k2', name: 'n', text: 'x'.repeat(DIANJI_CITE_MAX_CHARS + 1) })).rejects.toThrow('dianji.cite.too_long');
		expect((await listStoreRecords(AI_ANALYSIS_STORES.materials)).length).toBe(1);
	});
	test('🔴 引了能撤:撤回只从参考里移出,引文那条笔记留在资料库;现在引着哪些能查到', async ()=>{
		const k1 = citeKeyOf({ book: 'b', mine: false, chapter: 0, from: 1, to: 1 });
		const k2 = citeKeyOf({ book: 'b', mine: false, chapter: 0, from: 2, to: 2 });
		const r1 = await citeToAiAnalysis({ key: k1, name: '一', text: '甲' });
		const r2 = await citeToAiAnalysis({ key: k2, name: '二', text: '乙' });
		expect(await listActiveCites()).toEqual({ [k1]: r1.materialId, [k2]: r2.materialId });
		const gone = [];
		const off = registerWorkspaceUi({ removeChatReference: (ref)=>{ gone.push(ref); } });
		const u = await unciteFromAiAnalysis(k1);
		off();
		expect(u).toEqual({ removed: true, total: 1 });
		expect(gone).toEqual([`material:${r1.materialId}`]);                                  // AI 分析页开着时当场撤
		expect(loadUiPrefs().referenceIds).toEqual([`material:${r2.materialId}`]);
		expect(await listActiveCites()).toEqual({ [k2]: r2.materialId });
		expect((await listStoreRecords(AI_ANALYSIS_STORES.materials)).length).toBe(2);        // 笔记还在(引用记录里看得到)
		expect(await unciteFromAiAnalysis(k1)).toEqual({ removed: false, total: 1 });          // 再撤一次:没有可撤的
		expect(await unciteFromAiAnalysis('dianji:nope:0:all')).toEqual({ removed: false, total: 1 });
		// 撤回后再引:用回原来那条笔记,不重复建
		const again = await citeToAiAnalysis({ key: k1, name: '一', text: '甲' });
		expect([again.created, again.materialId, again.total]).toEqual([false, r1.materialId, 2]);
	});
});

describe('自己的藏书分段:一段一行的中文 TXT、超长单行、没有空行的大文本', ()=>{
	test('🔴 一块里多行长句(段间不空行)→ 按行分段;歌诀短行照旧成块', ()=>{
		const prose = Array.from({ length: 12 }, (_, i)=>`第${i}段,凡论命先看日主之强弱,次看月令之衰旺,然后论其格局。`).join('\n');
		expect(splitParagraphs(prose).length).toBe(12);
		const verse = Array.from({ length: 12 }, ()=>'甲木参天脱胎要火').join('\n');
		expect(splitParagraphs(verse).length).toBe(1);
	});
	test('超长单行在句末切开;没有标题、没有空行的大文本不再一卷一段', ()=>{
		const line = '凡论命先看日主之强弱。'.repeat(1200);   // 约 1.3 万字一行
		const parts = splitParagraphs(line);
		expect(parts.length).toBeGreaterThan(2);
		expect(parts.every((p)=>p.length <= 4000)).toBe(true);
		expect(parts.join('')).toBe(line);
		const big = Array.from({ length: 4000 }, (_, i)=>`第${i}行,凡论命先看日主之强弱,次看月令之衰旺。`).join('\n');
		const chs = splitUserBook(big);
		expect(chs.length).toBeGreaterThan(20);
	});
});
