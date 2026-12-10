// 典籍 ↔ AI 分析打通:引文永久编号、回答里的〔典N〕芯片与逐字核对、AI 解释存回批注、导出脚注、上下文里的编号与引用写法
import { citeToAiAnalysis, saveAiAnswerToNote, listChapterCites, citeKeyOf, DIANJI_AI_NOTE_TAG } from '../dianjiCite';
import { checkQuote, citeMarksIn, normQuote } from '../dianjiQuoteCheck';
import { linkDianjiCiteChips, parseCiteKey } from '../dianjiCiteLinks';
import { footnoteCitations, superscript } from '../dianjiFootnotes';
import { listDianjiNotes, makeAnchor, saveDianjiNote, removeDianjiNote } from '../dianjiNotes';
import { buildContextLayers } from '../aiAnalysisContext/contextLayers';
import { AI_ANALYSIS_STORES, listStoreRecords, clearStore } from '../aiAnalysisStore';

beforeEach(async ()=>{ window.localStorage.clear(); await clearStore(AI_ANALYSIS_STORES.materials); });

test('🔴 引文永久编号:新建取最大号 + 1、再引同一处号不变;段内几个字的定位键可解析回段落', async ()=>{
	const a = await citeToAiAnalysis({ key: citeKeyOf({ book: 'sm', chapter: 2, from: 3, to: 3 }), name: '一', text: '甲' });
	const b = await citeToAiAnalysis({ key: citeKeyOf({ book: 'sm', chapter: 2, from: 4, to: 4, span: [1, 3] }), name: '二', text: '乙' });
	expect([a.citeNo, b.citeNo]).toEqual([1, 2]);
	expect((await citeToAiAnalysis({ key: citeKeyOf({ book: 'sm', chapter: 2, from: 3, to: 3 }), name: '一', text: '甲' })).citeNo).toBe(1);
	expect(citeKeyOf({ book: 'sm', chapter: 2, from: 4, to: 4, span: [1, 3] })).toBe('dianji:sm:2:4-4@1-3');
	expect(parseCiteKey('dianji:sm:2:4-4@1-3')).toEqual({ mine: false, book: 'sm', chapter: 2, paragraph: 4 });
	const recs = await listChapterCites({ book: 'sm', mine: false, chapter: 2 });
	expect(Object.keys(recs).sort()).toEqual(['3', '4']);
	expect(recs[4][0]).toMatchObject({ name: '二', citeNo: 2 });
});

test('🔴 逐字核对:去标点、繁简折回、「…」省略分截按先后找;对不上的片段列出来', ()=>{
	const src = '羊刃者，劫財之神，在禄前一位。羊刃逢冲，主有血光之災。';
	expect(checkQuote('羊刃逢冲,主有血光', src)).toEqual({ ok: true, missing: [] });
	expect(checkQuote('羊刃者…主有血光', src)).toEqual({ ok: true, missing: [] });
	expect(checkQuote('主有血光…羊刃者', src).ok).toBe(false);   // 先后颠倒
	expect(checkQuote('羊刃逢冲,主有大富', src)).toEqual({ ok: false, missing: ['羊刃逢冲主有大富'] });
	const fold = (s)=>s.replace(/財/g, '财').replace(/災/g, '灾');
	expect(checkQuote('劫财之神', src, fold).ok).toBe(true);
	expect(checkQuote('劫', src).ok).toBe(null);   // 太短不核
	expect(normQuote('「甲 乙」&KR0101;')).toBe('甲乙〓');
	expect(citeMarksIn('古说「羊刃逢冲」〔典3〕,又〔典5〕')).toEqual([{ n: 3, quote: '羊刃逢冲' }, { n: 5, quote: null }]);
});

test('🔴 回答里的〔典N〕变成芯片:✓ / ⚠ / 只标出处 / 不认识的编号;代码块里的不动;能点回原文的带定位键', ()=>{
	const nos = { 3: { key: 'dianji:sm:2:3-3', name: '《三命通會》卷三 第 4 段', text: '羊刃逢冲，主有血光之災。' }, 7: { key: 'notes:abc:2', name: '笔记', text: '' } };
	const content = '「羊刃逢冲,主有血光」〔典3〕;「主有大富」〔典3〕;见〔典7〕;〔典9〕;`〔典3〕`';
	const html = '<p>「羊刃逢冲,主有血光」〔典3〕;「主有大富」〔典3〕;见〔典7〕;〔典9〕;<code>〔典3〕</code></p>';
	const out = linkDianjiCiteChips(html, content, nos);
	expect(out).toContain('class="dianji-cite-chip is-ok" href="#" data-dianji-cite="dianji:sm:2:3-3"');
	expect(out).toContain('class="dianji-cite-chip is-bad"');
	expect(out).toContain('<span class="dianji-cite-chip is-plain" tabindex="0" role="note" data-cite-n="7"');   // 笔记组没有原文位置:不可点(能 Tab 到,出处卡键盘也读得到)
	expect(out).not.toMatch(/dianji-cite-chip[^>]*\stitle=/);   // 不用原生提示:出处卡读 data-cite-*
	expect(out).toContain('dianji-cite-chip is-unknown');
	expect(out).toContain('<code>〔典3〕</code>');
	expect(linkDianjiCiteChips('<p>没有编号</p>', '没有编号', nos)).toBe('<p>没有编号</p>');
});

test('🔴 AI 解释存回书上那一处:全文进资料库(标「典籍笔记」),批注记资料 id、提问与开头一段;同一处已有批注就挂上去', async ()=>{
	const anchor = makeAnchor('羊刃逢冲主有血光', 3, 0, 4);
	const r = await citeToAiAnalysis({ key: 'dianji:sm:2:3-3@0-4', name: '《三命通會》卷三 第 4 段', text: '原文', noteAnchor: { book: 'sm', mine: false, chapter: 2, title: '三命通會', chapterTitle: '卷三', page: '003-5a', anchor } });
	const cite = (await listStoreRecords(AI_ANALYSIS_STORES.materials)).find((m)=>m.id === r.materialId);
	expect(cite.noteAnchor.anchor.exact).toBe('羊刃逢冲');
	const s1 = await saveAiAnswerToNote({ answer: '羊刃逢冲指流年冲日刃……'.repeat(40), question: '这句怎么理解', cite });
	const mats = await listStoreRecords(AI_ANALYSIS_STORES.materials);
	const ans = mats.find((m)=>m.id === s1.materialId);
	expect(ans.tags).toEqual([DIANJI_AI_NOTE_TAG]);
	expect(ans.extractedText.startsWith('问:这句怎么理解')).toBe(true);
	let notes = listDianjiNotes();
	expect(notes).toHaveLength(1);
	expect(notes[0]).toMatchObject({ book: 'sm', chapter: 2, color: null, anchor: { para: 3, exact: '羊刃逢冲' }, ai: { materialId: s1.materialId, question: '这句怎么理解' } });
	expect(notes[0].ai.excerpt.length).toBe(300);
	await saveAiAnswerToNote({ answer: '第二次的解释', question: '再问', cite });
	notes = listDianjiNotes();
	expect(notes).toHaveLength(1);   // 同一处:挂到原来那条上,不重复建
	expect(notes[0].ai.question).toBe('再问');
	await expect(saveAiAnswerToNote({ answer: 'x', question: 'q', cite: { name: 'n' } })).rejects.toThrow('dianji.note.no_anchor');
});

test('🔴 存回按笔记 id 挂:那条笔记换了位置也挂对;id 找不到退回按坐标;坐标也没有(存的当中被删了)= 报 gone、不新建也不留资料', async ()=>{
	const at = makeAnchor('羊刃逢冲主有血光', 3, 0, 4);
	const cite = { name: '《三命通會》卷三', citeKey: '', noteAnchor: { book: 'sm', mine: false, chapter: 2, title: '三命通會', chapterTitle: '卷三', page: '', anchor: at } };
	const moved = saveDianjiNote({ book: 'sm', mine: false, chapter: 2, title: '三命通會', chapterTitle: '卷三', anchor: makeAnchor('前文羊刃逢冲主有血光', 5, 2, 6), color: 'yellow' }).note;
	const other = saveDianjiNote({ book: 'sm', mine: false, chapter: 2, title: '三命通會', chapterTitle: '卷三', anchor: at, color: 'red' }).note;
	await saveAiAnswerToNote({ answer: '甲解', question: 'q', cite, noteId: moved.id });
	expect(listDianjiNotes().find((n)=>n.id === moved.id).ai.question).toBe('q');
	expect(listDianjiNotes().find((n)=>n.id === other.id).ai).toBeFalsy();
	await saveAiAnswerToNote({ answer: '乙解', question: 'q2', cite, noteId: 'no-such-id' });
	expect(listDianjiNotes().find((n)=>n.id === other.id).ai.question).toBe('q2');
	const before = (await listStoreRecords(AI_ANALYSIS_STORES.materials)).length;
	const lone = { ...cite, noteAnchor: { ...cite.noteAnchor, anchor: makeAnchor('主有血光', 3, 4, 8) } };
	await expect(saveAiAnswerToNote({ answer: '丙解', question: 'q3', cite: lone, noteId: 'deleted-id' })).rejects.toThrow('dianji.note.gone');
	expect((await listStoreRecords(AI_ANALYSIS_STORES.materials)).length).toBe(before);
	expect(listDianjiNotes()).toHaveLength(2);
});

test('🔴 写资料库的当中:笔记被删了 → 报 gone、不复活、刚建的全文删掉;批注被改了 → 以改后的为底只换 AI 解释', async ()=>{
	const at = makeAnchor('羊刃逢冲主有血光', 3, 0, 4);
	const cite = { name: '《三命通會》卷三', citeKey: '', noteAnchor: { book: 'sm', mine: false, chapter: 2, title: '三命通會', chapterTitle: '卷三', page: '', anchor: at } };
	const n = saveDianjiNote({ book: 'sm', mine: false, chapter: 2, title: '三命通會', chapterTitle: '卷三', anchor: at, color: 'yellow', note: '旧批注' }).note;
	const before = (await listStoreRecords(AI_ANALYSIS_STORES.materials)).length;
	// 调用后、写资料库那一下还没回来时删掉这条笔记
	const p1 = saveAiAnswerToNote({ answer: '甲解', question: 'q', cite, noteId: n.id });
	removeDianjiNote(n.id);
	await expect(p1).rejects.toThrow('dianji.note.gone');
	expect(listDianjiNotes()).toHaveLength(0);
	expect((await listStoreRecords(AI_ANALYSIS_STORES.materials)).length).toBe(before);
	// 同一处重新划线、写批注;存的当中又改了批注:改后的批注留着,AI 解释挂上
	const m = saveDianjiNote({ book: 'sm', mine: false, chapter: 2, title: '三命通會', chapterTitle: '卷三', anchor: at, color: 'yellow', note: '第一版' }).note;
	const p2 = saveAiAnswerToNote({ answer: '乙解', question: 'q2', cite, noteId: m.id });
	saveDianjiNote({ ...listDianjiNotes().find((x)=>x.id === m.id), note: '刚改的批注' });
	await p2;
	const got = listDianjiNotes().find((x)=>x.id === m.id);
	expect(got.note).toBe('刚改的批注');
	expect(got.ai.question).toBe('q2');
});

test('导出脚注:〔典N〕按首次出现编上标注号,同一条引文同一个号,末尾附引文出处(按所选写法)', ()=>{
	expect(superscript(12)).toBe('¹²');
	const out = footnoteCitations('甲「羊刃」〔典3〕乙〔典5〕丙〔典3〕', (n)=>(n === 3 ? { name: 'x', src: { title: '三命通會', chapterTitle: '卷三', page: '003-55b' } } : null), 'short');
	expect(out).toBe('甲「羊刃」¹乙²丙¹\n\n——\n引文出处:\n¹ 《三命通會》卷三,叶55b\n² (这条引文已不在资料库里)');
	expect(footnoteCitations('没有编号', ()=>null)).toBe('没有编号');
});

test('🔴 上下文:典籍引文的资料层标〔典N〕并加一层引用写法;没有典籍引文时一层不加(其余上下文逐字不变)', ()=>{
	const base = { sourceContext: '', techniqueContexts: [], bundles: [], templates: [], conversationMessages: [] };
	const plain = buildContextLayers({ ...base, materials: [{ id: 'm1', name: '普通资料', extractedText: '内容' }] });
	expect(plain.some((l)=>l.key === 'dianji-cite-rule')).toBe(false);
	const withCite = buildContextLayers({ ...base, materials: [{ id: 'm1', name: '普通资料', extractedText: '内容' }, { id: 'm2', name: '《三命通會》卷三', extractedText: '羊刃', citeKey: 'dianji:sm:2:3-3', citeNo: 4 }] });
	expect(withCite.find((l)=>l.key === 'material:m2').title).toContain('〔典4〕');
	expect(withCite.find((l)=>l.key === 'material:m1').title).not.toContain('〔典');
	expect(withCite.find((l)=>l.key === 'dianji-cite-rule').content).toContain('「原文」〔典N〕');
	expect(plain.find((l)=>l.key === 'material:m1')).toEqual(withCite.find((l)=>l.key === 'material:m1'));
});

test('🔴 芯片的核对按渲染出来的文字就地做:代码里的示例引文不让后面编造的引文配上 ✓', ()=>{
	const citeNos = { 1: { key: '', name: '甲', text: '甲乙丙丁' }, 2: { key: '', name: '乙', text: '甲乙丙丁' } };
	const content = '示例 `「甲乙」〔典1〕`,书上说「天下无敌」〔典2〕';
	const html = '<p>示例 <code>「甲乙」〔典1〕</code>,书上说「天下无敌」〔典2〕</p>';
	const out = linkDianjiCiteChips(html, content, citeNos);
	expect(out).toContain('<code>「甲乙」〔典1〕</code>');   // 代码里的不动
	expect(out).toMatch(/dianji-cite-chip is-bad[^>]*data-cite-n="2"/);
	expect(out).not.toMatch(/is-ok[^>]*data-cite-n="2"/);
	// 实体转义过的文字照样认
	const ok = linkDianjiCiteChips('<p>书上说「甲乙&amp;丙」〔典2〕</p>', '', { 2: { key: '', name: '乙', text: '甲乙&丙' } });
	expect(ok).toMatch(/is-ok/);
});

test('🔴 引文编号只增不回收:删掉号最大的那条后,新引文不复用它的号', async ()=>{
	await clearStore(AI_ANALYSIS_STORES.materials);
	window.localStorage.removeItem('horosa.dianji.citeSeq.v1');
	const a = await citeToAiAnalysis({ key: citeKeyOf({ book: 'b1', mine: false, chapter: 0, from: 0, to: 0 }), name: '一', text: '一' });
	const b = await citeToAiAnalysis({ key: citeKeyOf({ book: 'b1', mine: false, chapter: 0, from: 1, to: 1 }), name: '二', text: '二' });
	expect(b.citeNo).toBe(a.citeNo + 1);
	await clearStore(AI_ANALYSIS_STORES.materials);   // 资料库里的引文都删了
	const c = await citeToAiAnalysis({ key: citeKeyOf({ book: 'b1', mine: false, chapter: 0, from: 2, to: 2 }), name: '三', text: '三' });
	expect(c.citeNo).toBe(b.citeNo + 1);
});
