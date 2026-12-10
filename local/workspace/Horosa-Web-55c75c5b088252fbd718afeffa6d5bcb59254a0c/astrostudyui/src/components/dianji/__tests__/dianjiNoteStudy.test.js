// 研读笔记本:笔记卡上的「拿去验证 · 问 AI · 复制带出处」。
// 守:就地问只带这一段原文、用 AI 分析页选中的模型、没选模型说清楚去哪选 · 回答里「」引的原文逐字核对(这一段 → 本卷别的段 → 原文里没有 / 太短没核)·
// 起断语的问法与验证页同一份、同一处原文已有断语就打开那条 · 笔记卡:有原文才出研读行、原处找不到的不出、一次只开一块。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { inPlaceQuestion, inPlaceUserText, inPlaceQuoteChecks, askInPlace, inPlaceErrorText, inPlaceTimeoutMs, inPlaceAnswerParas, DIANJI_INPLACE_QUESTIONS, DIANJI_ELSEWHERE_QUESTIONS, DIANJI_INPLACE_SYSTEM, DIANJI_INPLACE_TIMEOUT_MS } from '../../../utils/dianjiAskInPlace';
import { DIANJI_ASK_QUESTIONS } from '../../../utils/dianjiAsk';
import { CLAIM_KINDS, statementForKind, draftFromQuote, withQuoteCriteria, SAMPLE_PRESETS, EVENT_SELECT_OPTIONS, COND_NAME, RESULT_NAME } from '../../../utils/verify/claimDraft';
import { matchClaimFromSource, CLAIM_ANCHOR_DRIFT_MAX } from '../../../utils/verify/verifyStore';
import { notesExportNaming } from '../DianJiReader';
import { SHORT_CALL_MARKERS } from '../../../utils/aiChat/shortCall';
import DianJiNotesPanel from '../reader/DianJiNotesPanel';
import { NoteAskPanel, __resetNoteStudyAnswers, nextAskNonce, defaultTechnique } from '../reader/DianJiNoteStudy';
import { blockLabel } from '../reader/blocks';

const PARA = '甲木參天,脫胎要火。春不容金,秋不容土。';
const TEXTS = ['卷首', PARA, '火熾乘龍,水宕騎虎。'];

describe('就地问 AI', ()=>{
	test('就地能答的只有「这句怎么理解」「转成可验证的命题」;要命盘 / 全库的两种只到 AI 分析问;两边合起来正好是选中工具条那一份', ()=>{
		expect(DIANJI_INPLACE_QUESTIONS.map((q)=>q.key)).toEqual(['explain', 'claim']);
		expect(DIANJI_INPLACE_QUESTIONS.length + DIANJI_ELSEWHERE_QUESTIONS.length).toBe(DIANJI_ASK_QUESTIONS.length);
		expect(DIANJI_ELSEWHERE_QUESTIONS.every((q)=>DIANJI_INPLACE_QUESTIONS.indexOf(q) < 0)).toBe(true);
	});
	test('问题文字:预设的照选中工具条同一问法;自己问的写明问的是哪几个字;没写就是空(不发)', ()=>{
		expect(inPlaceQuestion('explain', '脫胎要火')).toBe(DIANJI_ASK_QUESTIONS.find((q)=>q.key === 'explain').text('「脫胎要火」'));
		expect(inPlaceQuestion('free', '脫胎要火', '  火指什么  ')).toBe('关于「脫胎要火」:火指什么');
		expect(inPlaceQuestion('free', '脫胎要火', '   ')).toBe('');
		expect(inPlaceQuestion('free', 'x', 'a'.repeat(900)).length).toBeLessThan(520);
	});
	test('「」只留给原文:问法里原有的「如果 … 那么 …」换成“”,系统提示写明改写用“”、不写 Markdown', ()=>{
		const q = inPlaceQuestion('claim', '脫胎要火');
		expect(q.match(/「[^「」]*」/g)).toEqual(['「脫胎要火」']);
		expect(q).toContain('“如果 … 那么 …”');
		expect(DIANJI_INPLACE_SYSTEM).toContain('「」只用来照抄原文');
		expect(DIANJI_INPLACE_SYSTEM).toContain('不用 Markdown');
	});
	test('回答里漏出来的 Markdown 记号去掉、列表项换成「· 」,编号列表照留', ()=>{
		expect(inPlaceAnswerParas('### 大意\n**脫胎**要火\n- 一条\n* 两条\n1. 第一\n\n__收__尾')).toEqual(['大意', '脫胎要火', '· 一条', '· 两条', '1. 第一', '收尾']);
	});
	test('边角:\\r\\n 照样分段;缩进的子列表项拆开去记号;分隔线整行去掉', ()=>{
		expect(inPlaceAnswerParas('甲\r\n\r\n乙\r\n丙')).toEqual(['甲', '乙', '丙']);
		expect(inPlaceAnswerParas('- 一\n  - 一之一\n    * 一之二')).toEqual(['· 一', '· 一之一', '· 一之二']);
		expect(inPlaceAnswerParas('上\n\n---\n\n* * *\n___\n下')).toEqual(['上', '下']);
	});
	test('篇名 / 题署不编号:写「篇名」「题署」,不拿块序冒充段号;发给模型的出处照写', ()=>{
		expect(blockLabel({ k: 'p' }, 3)).toBe('第 3 段');
		expect(blockLabel({ k: 'h' }, 0)).toBe('篇名');
		expect(blockLabel({ k: 'by' }, 0)).toBe('题署');
		expect(inPlaceUserText({ title: '滴天髓', chapterTitle: '天干', paraNo: 0, label: '篇名', paragraph: '天干', exact: '天干', question: 'Q' })).toContain('《滴天髓》 天干 篇名');
	});
	test('等多久:模型服务自己设了超时的照它(钳到 1 秒 ~ 10 分钟);本机模型 180 秒;其余 90 秒', ()=>{
		expect(inPlaceTimeoutMs({ providerType: 'openai' })).toBe(DIANJI_INPLACE_TIMEOUT_MS);
		expect(inPlaceTimeoutMs({ providerType: 'ollama' })).toBe(180000);
		expect(inPlaceTimeoutMs({ providerType: 'ollama', providerOptions: { requestTimeoutMs: 30000 } })).toBe(30000);
		expect(inPlaceTimeoutMs({ providerOptions: { requestTimeoutMs: 99999999 } })).toBe(600000);
	});
	test('发给模型的只有出处 + 这一段 + 选的字 + 问题', ()=>{
		const u = inPlaceUserText({ title: '滴天髓', chapterTitle: '天干', paraNo: 2, paragraph: PARA, exact: '脫胎要火', question: 'Q?' });
		expect(u).toContain('《滴天髓》 天干 第 2 段');
		expect(u).toContain(PARA);
		expect(u).toContain('读者选的是:「脫胎要火」');
		expect(u.endsWith('Q?')).toBe(true);
		expect(u).not.toContain(TEXTS[2]);
		expect(DIANJI_INPLACE_SYSTEM).toContain('只依据下面给出的这段原文');
	});
	test('引文核对:这一段里有 → 逐字一致记这一段;别的段有 → 记那一段;都没有 → 原文里没有;两个字以下不核;同一句只核一次', ()=>{
		const ans = '「脫胎要火」是说……又引「水宕騎虎」。「木生于亥」并非原文。「春」字。再说「脫胎要火」。';
		const r = inPlaceQuoteChecks(ans, { paragraph: PARA, para: 1, texts: TEXTS });
		expect(r).toEqual([
			{ text: '脫胎要火', ok: true, para: 1 },
			{ text: '水宕騎虎', ok: true, para: 2 },
			{ text: '木生于亥', ok: false, para: -1 },
			{ text: '春', ok: null, para: -1 },
		]);
	});
	test('繁简不同:按传进来的折回函数比', ()=>{
		const fold = (s)=>s.replace(/脫/g, '脱').replace(/參/g, '参');
		expect(inPlaceQuoteChecks('「甲木参天,脱胎要火」', { paragraph: PARA, para: 1, texts: TEXTS })[0].ok).toBe(false);
		expect(inPlaceQuoteChecks('「甲木参天,脱胎要火」', { paragraph: PARA, para: 1, texts: TEXTS, fold })[0].ok).toBe(true);
	});
	test('没选模型:不发请求,回 no_model,提示去 AI 分析选', async ()=>{
		const request = jest.fn();
		const r = await askInPlace({ paragraph: PARA, exact: '脫胎要火', question: 'Q' }, { resolve: async ()=>null, request });
		expect(r).toMatchObject({ ok: false, error: 'no_model' });
		expect(request).not.toHaveBeenCalled();
		expect(inPlaceErrorText('no_model')).toContain('AI分析');
	});
	test('问一次:用解析出的模型、记账类别是「典籍就地问」、带超时与取消信号;回答附核对', async ()=>{
		const request = jest.fn(async ()=>({ ok: true, content: ' 「脫胎要火」:木要火才发。 ', model: 'm-1' }));
		const signal = {};
		const r = await askInPlace({ title: '滴天髓', paragraph: PARA, exact: '脫胎要火', question: 'Q', para: 1, texts: TEXTS, signal }, { resolve: async ()=>({ profile: { id: 'p' }, model: 'm-0' }), request });
		const arg = request.mock.calls[0][0];
		expect(arg).toMatchObject({ profile: { id: 'p' }, model: 'm-0', kind: 'dianji', system: DIANJI_INPLACE_SYSTEM, signal });
		expect(arg.timeoutMs).toBeGreaterThan(0);
		expect(SHORT_CALL_MARKERS.dianji).toBeTruthy();
		expect(r).toMatchObject({ ok: true, answer: '「脫胎要火」:木要火才发。', model: 'm-1' });
		expect(r.checks).toEqual([{ text: '脫胎要火', ok: true, para: 1 }]);
	});
	test('模型回空 / 出错:不算答上,带上游原话', async ()=>{
		const resolve = async ()=>({ profile: {}, model: 'm' });
		expect(await askInPlace({ question: 'Q' }, { resolve, request: async ()=>({ ok: true, content: '  ' }) })).toMatchObject({ ok: false, error: 'empty' });
		const r = await askInPlace({ question: 'Q' }, { resolve, request: async ()=>({ ok: false, error: '401 key 不对' }) });
		expect(r).toMatchObject({ ok: false, error: '401 key 不对' });
		expect(inPlaceErrorText(r.error)).toContain('401 key 不对');
		expect(inPlaceErrorText('aborted')).toBe('已取消');
	});
	test('网络层的中止 = 等到了点:报成超时(写明等了多久、给再问 / 换模型),不说「已取消」', async ()=>{
		const resolve = async ()=>({ profile: { providerType: 'ollama' }, model: 'm' });
		const r = await askInPlace({ question: 'Q' }, { resolve, request: async ()=>({ ok: false, error: 'The user aborted a request.' }) });
		expect(r).toMatchObject({ ok: false, error: 'timeout', timeoutMs: 180000 });
		expect(inPlaceErrorText(r.error, r.timeoutMs)).toContain('等了 180 秒');
		expect(inPlaceErrorText(r.error, r.timeoutMs)).not.toContain('取消');
		expect(inPlaceErrorText('gone')).toContain('不在书里');
		expect(inPlaceErrorText('chapter')).toContain('稍后再问');
	});
});

describe('起断语', ()=>{
	test('问法三种与 statementForKind 认的一一对应(验证页同一份)', ()=>{
		const st0 = draftFromQuote({ quote: '脫胎要火', source: { book: 'b1' } }).statements[0];
		CLAIM_KINDS.forEach((k)=>{ expect(statementForKind(st0, k.value).kind).toBe(k.value); expect(k.hint).toBeTruthy(); });
	});
	test('卡上就地填的判据:技法 + 含的词(几个词 = 都要含)、哪种事件、哪个样本;空着的照草稿留给验证页', ()=>{
		const d0 = draftFromQuote({ quote: '時上七殺', source: { book: 'b1' } });
		expect(withQuoteCriteria(d0, {})).toEqual(d0);
		expect(withQuoteCriteria(d0, { technique: 'bazi', contains: '  ' }).define[COND_NAME]).toEqual({ technique: 'bazi', contains: '' });
		const ev = EVENT_SELECT_OPTIONS[0].options[1].value;
		const d = withQuoteCriteria(d0, { technique: 'ziwei', contains: '七杀 , 羊刃', eventType: ev, sample: 'aaa' });
		expect(d.define[COND_NAME]).toEqual({ technique: 'ziwei', contains: ['七杀', '羊刃'] });
		expect(d.define[RESULT_NAME]).toEqual({ event: { type: ev, flags: 'i' } });
		expect(d.cases).toEqual(SAMPLE_PRESETS.find((x)=>x.key === 'aaa').cases);
		expect(withQuoteCriteria(d0, { contains: '七杀' }).define[COND_NAME]).toEqual({ technique: 'bazi', contains: '七杀' });
		expect(d0.define[COND_NAME].contains).toBe('');   // 不改原草稿
	});
	test('同一处原文已有断语就认出那条;别的书 / 别的卷 / 我的藏书同号不混', ()=>{
		const anchor = { exact: '脫胎要火', para: 1, start: 5, end: 9 };
		const list = [{ id: 'c1', source: { book: 'b1', mine: false, chapter: 0, anchor } }];
		expect(matchClaimFromSource(list, { book: 'b1', mine: false, chapter: 0, anchor }, '脫胎要火').id).toBe('c1');
		expect(matchClaimFromSource(list, { book: 'b2', mine: false, chapter: 0, anchor }, '脫胎要火')).toBe(null);
		expect(matchClaimFromSource(list, { book: 'b1', mine: false, chapter: 1, anchor }, '脫胎要火')).toBe(null);
		expect(matchClaimFromSource(list, { book: 'b1', mine: true, chapter: 0, anchor }, '脫胎要火')).toBe(null);
		expect(matchClaimFromSource(null, { book: 'b1' }, 'x')).toBe(null);
	});
	test('同一卷两处划了同样的字是两条:锚点不同处不认;只有一边没锚点才按原句认;给了全卷原文先按原文找回再比', ()=>{
		const T = ['卷首', '傷官見官,為禍百端。', '又曰:傷官見官。'];
		const a1 = { exact: '傷官見官', para: 1, start: 0, end: 4, prefix: '', suffix: ',為禍百端' };
		const a2 = { exact: '傷官見官', para: 2, start: 3, end: 7, prefix: '又曰:', suffix: '。' };
		const list = [{ id: 'c1', quote: '傷官見官', source: { book: 'b1', mine: false, chapter: 0, anchor: a1 } }];
		const src = (anchor)=>({ book: 'b1', mine: false, chapter: 0, anchor });
		expect(matchClaimFromSource(list, src(a1), '傷官見官').id).toBe('c1');
		expect(matchClaimFromSource(list, src(a2), '傷官見官')).toBe(null);
		expect(matchClaimFromSource(list, src(a2), '傷官見官', T)).toBe(null);
		expect(matchClaimFromSource(list, src(null), '傷官見官').id).toBe('c1');
		// 书库更新:前面插了一段,两边记下的段号不一样,按原文找回是同一处
		const T2 = ['卷首', '新加的一段。', '傷官見官,為禍百端。', '又曰:傷官見官。'];
		const moved = { ...a1, para: 2 };
		expect(matchClaimFromSource(list, src(moved), '傷官見官')).toBe(null);   // 在段首(前文为空):没给原文时没法凭前后文认,不认
		expect(matchClaimFromSource(list, src(moved), '傷官見官', T2).id).toBe('c1');
	});
	test('别的卷的笔记(没给原文)段号变了:前后文两边都记着且一样 → 同一处;前后文不同 → 不是', ()=>{
		const a2 = { exact: '傷官見官', para: 2, start: 3, end: 7, prefix: '又曰:', suffix: '。' };
		const list = [{ id: 'c2', quote: '傷官見官', source: { book: 'b1', mine: false, chapter: 0, anchor: a2 } }];
		const src = (anchor)=>({ book: 'b1', mine: false, chapter: 0, anchor });
		expect(matchClaimFromSource(list, src({ ...a2, para: 3 }), '傷官見官').id).toBe('c2');
		expect(matchClaimFromSource(list, src({ ...a2, para: 3, prefix: '或曰:' }), '傷官見官')).toBe(null);
		// 隔得远的两处一字不差的重出段(歌诀、重出的引文):前后文也一样,但段号差得多 → 不混成一条
		expect(matchClaimFromSource(list, src({ ...a2, para: 2 + CLAIM_ANCHOR_DRIFT_MAX }), '傷官見官').id).toBe('c2');
		expect(matchClaimFromSource(list, src({ ...a2, para: 3 + CLAIM_ANCHOR_DRIFT_MAX }), '傷官見官')).toBe(null);
	});
});

let host;
beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); __resetNoteStudyAnswers(); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); });
const $$ = (sel)=>Array.from(host.querySelectorAll(sel));
const btnExact = (text)=>Array.from(host.querySelectorAll('button')).find((b)=>b.textContent === text);
const btn = (text)=>$$('button').find((b)=>b.textContent.indexOf(text) >= 0);
const click = (el)=>act(()=>{ el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
const flush = ()=>act(async ()=>{ await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

const note = (id, exact, extra)=>({ id, book: 'b1', chapter: 0, title: '滴天髓', chapterTitle: '天干', color: 'yellow', note: '', tags: [], anchor: exact ? { exact, para: 1, start: 5, end: 9 } : null, updatedAt: 1, ...extra });
const mkStudy = (over)=>({
	claimFor: ()=>null, chapterClaims: ()=>[], claimNote: jest.fn(()=>({ ok: true })), openClaim: jest.fn(), copy: jest.fn(), askElsewhere: jest.fn(), saveAnswer: jest.fn(),
	ask: jest.fn(async ()=>({ ok: true, answer: '「脫胎要火」:木要火才发。\n\n第二段。', model: 'm-1', checks: [{ text: '脫胎要火', ok: true, para: 1 }, { text: '木生于亥', ok: false, para: -1 }], question: 'Q', label: '第 2 段', labels: ['篇名', '第 2 段', '第 3 段'] })),
	...over,
});
const typeIn = (el, v)=>act(()=>{ Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
const renderPanel = (props)=>act(()=>{ ReactDOM.render(<DianJiNotesPanel notes={[]} marks={[]} chapter={0} lost={[]} moved={[]} onOpen={()=>{}} onSave={()=>({ ok: true })} onRemove={()=>{}} onExport={()=>{}} {...props} />, host); });

describe('笔记卡上的研读', ()=>{
	test('有原文的卡才出研读行;原处找不到的、整段的不出;没给 study(笔记页)也不出', ()=>{
		const notes = [note('n1', '脫胎要火'), note('n2', '春不容金'), note('n3', '')];
		renderPanel({ notes, lost: ['n2'], study: mkStudy() });
		expect($$('.dianji-notecard-study').length).toBe(1);
		renderPanel({ notes, lost: ['n2'] });
		expect($$('.dianji-notecard-study').length).toBe(0);
	});
	test('拿去验证:展开问法(三种、带 name 与读屏名),选「占几成」存成断语 → 用这条笔记起、要切到验证页;成了就收起', ()=>{
		const study = mkStudy();
		renderPanel({ notes: [note('n1', '脫胎要火')], study, paraNoOf: ()=>2 });
		click(btn('拿去验证'));
		expect(btn('拿去验证').getAttribute('aria-expanded')).toBe('true');
		const radios = $$('.dianji-study input[type="radio"]');
		expect(radios.length).toBe(3);
		expect(radios[0].getAttribute('name')).toBeTruthy();
		expect(host.querySelector('.dianji-study [aria-label="怎么问"]')).toBeTruthy();
		expect(host.querySelector('.dianji-study-crumb').textContent).toBe('《滴天髓》 天干 · 第 2 段');
		click(radios[2]);
		typeIn(host.querySelector('input[aria-label="条件:盘面里含的词"]'), '七杀 羊刃');
		click(btn('存成断语'));
		expect(study.claimNote).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'rate', true, { technique: 'bazi', contains: '七杀 羊刃', eventType: '', sample: SAMPLE_PRESETS[0].key });
		expect($$('.dianji-study').length).toBe(0);
	});
	test('先存着:不切页;没存成(库满 / 写不进)表单留着', ()=>{
		const study = mkStudy({ claimNote: jest.fn(()=>({ ok: false })) });
		renderPanel({ notes: [note('n1', '脫胎要火')], study });
		click(btn('拿去验证'));
		click(btn('先存着'));
		expect(study.claimNote).toHaveBeenCalledWith(expect.anything(), 'association', false, expect.objectContaining({ technique: 'bazi' }));
		expect($$('.dianji-study').length).toBe(1);
	});
	test('已经起过断语:按钮换成「断语 · 结论」,点了打开那一条', ()=>{
		const study = mkStudy({ claimFor: ()=>({ id: 'c9', runs: [] }) });
		renderPanel({ notes: [note('n1', '脫胎要火')], study });
		const b = btn('断语 ·');
		expect(b).toBeTruthy();
		expect(btn('拿去验证')).toBeFalsy();
		click(b);
		expect(study.openClaim).toHaveBeenCalledWith('c9');
	});
	test('起断语表单:列出这一卷已有的断语(点了打开那条);「问 AI 帮我拆」换成就地问「转成可验证的命题」', async ()=>{
		const study = mkStudy({ chapterClaims: ()=>[{ id: 'c1', quote: '身弱無制', title: 'x', runs: [] }] });
		study.ask = jest.fn(async ()=>({ ok: false, error: 'no_model' }));
		renderPanel({ notes: [note('n1', '脫胎要火')], study, paraNoOf: ()=>2 });
		click(btn('拿去验证'));
		expect(host.textContent).toContain('这一卷已有的断语 · 1');
		click(btn('身弱無制'));
		expect(study.openClaim).toHaveBeenCalledWith('c1');
		click(btn('问 AI 帮我拆'));
		await flush();
		expect(study.ask).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'claim', '', expect.anything());
		expect(host.querySelector('[aria-label="起一条断语"]')).toBe(null);
	});
	test('「问 AI 帮我拆」:表单填的留着 —— 收起回答回到表单接着填,焦点回「问 AI 帮我拆」;换问法焦点落在选中的问法上', async ()=>{
		const study = mkStudy({ ask: jest.fn(async ()=>({ ok: false, error: 'no_model' })) });
		renderPanel({ notes: [note('n1', '脫胎要火')], study });
		click(btn('拿去验证'));
		typeIn(host.querySelector('input[aria-label="条件:盘面里含的词"]'), '七杀');
		click($$('.dianji-study input[type="radio"]')[1]);
		click(btn('问 AI 帮我拆'));
		await act(async ()=>{ await new Promise((r)=>setTimeout(r, 0)); });
		expect(document.activeElement.getAttribute('aria-pressed')).toBe('true');   // 原来点的按钮随表单卸了:焦点给选中的问法
		expect(document.activeElement.textContent).toBe('转成可验证的命题');
		click(btn('这句怎么理解'));
		await act(async ()=>{ await new Promise((r)=>setTimeout(r, 0)); });
		expect(study.ask).toHaveBeenLastCalledWith(expect.anything(), 'explain', '', expect.anything());
		expect(document.activeElement.textContent).toBe('这句怎么理解');
		click(host.querySelector('[aria-label="收起问 AI"]'));
		await act(async ()=>{ await new Promise((r)=>setTimeout(r, 0)); });
		expect(host.querySelector('[aria-label="起一条断语"]')).toBeTruthy();
		expect(host.querySelector('input[aria-label="条件:盘面里含的词"]').value).toBe('七杀');
		expect($$('.dianji-study input[type="radio"]')[1].checked).toBe(true);
		expect(document.activeElement.getAttribute('data-study')).toBe('split');
		// 收起表单 = 不要了:再打开是空的
		click(host.querySelector('[aria-label="收起起断语"]'));
		click(btn('拿去验证'));
		expect(host.querySelector('input[aria-label="条件:盘面里含的词"]').value).toBe('');
		// 从研读行再点一次「拿去验证」收起,同样不留
		typeIn(host.querySelector('input[aria-label="条件:盘面里含的词"]'), '羊刃');
		click(btn('拿去验证'));
		expect(host.querySelector('[aria-label="起一条断语"]')).toBe(null);
		click(btn('拿去验证'));
		expect(host.querySelector('input[aria-label="条件:盘面里含的词"]').value).toBe('');
	});
	test('「焦点给选中的问法」只用一次:卡被筛掉再露出、问答面板重新挂上时不把焦点拉过去', async ()=>{
		const study = mkStudy({ ask: jest.fn(async ()=>({ ok: false, error: 'no_model' })) });
		const notes = [note('n1', '脫胎要火')];
		renderPanel({ notes, study });
		click(btn('拿去验证'));
		click(btn('问 AI 帮我拆'));
		await act(async ()=>{ await new Promise((r)=>setTimeout(r, 0)); });
		expect(document.activeElement.textContent).toBe('转成可验证的命题');
		document.activeElement.blur();
		renderPanel({ notes: [], study });
		renderPanel({ notes, study });
		await act(async ()=>{ await new Promise((r)=>setTimeout(r, 0)); });
		expect(host.querySelector('.dianji-study-qs')).toBeTruthy();
		expect(document.activeElement).toBe(document.body);
	});
	test('条件默认技法按这本书的门类(八字 / 紫微 / 七政),别的门类默认八字', ()=>{
		const opts = [{ value: 'bazi' }, { value: 'ziwei' }, { value: 'guolao' }];
		expect(defaultTechnique('紫微斗数', opts)).toBe('ziwei');
		expect(defaultTechnique('七政四余', opts)).toBe('guolao');
		expect(defaultTechnique('堪舆', opts)).toBe('bazi');
		expect(defaultTechnique('紫微斗数', [{ value: 'bazi' }])).toBe('bazi');
		const study = mkStudy({ category: '紫微斗数' });
		renderPanel({ notes: [note('n1', '脫胎要火')], study });
		click(btn('拿去验证'));
		click(btn('先存着'));
		expect(study.claimNote).toHaveBeenCalledWith(expect.anything(), 'association', false, expect.objectContaining({ technique: 'ziwei' }));
	});
	test('存好断语:先存着 → 焦点交回卡上;存成断语去验证页(已切走)不拉回焦点', async ()=>{
		const study = mkStudy();
		renderPanel({ notes: [note('n1', '脫胎要火')], study });
		click(btn('拿去验证'));
		host.querySelector('[aria-label="起一条断语"] button').focus();
		click(btn('先存着'));
		await act(async ()=>{ await new Promise((r)=>setTimeout(r, 0)); });
		expect(document.activeElement).toBe(btn('拿去验证'));
		click(btn('拿去验证'));
		document.activeElement.blur();
		click(btn('存成断语'));
		await act(async ()=>{ await new Promise((r)=>setTimeout(r, 0)); });
		expect(document.activeElement).toBe(document.body);
	});
	test('导出写明导出哪些:本卷 / 本书 / 筛出的,并把范围交给导出(文件名与标题照写)', ()=>{
		const onExport = jest.fn();
		const notes = [note('n1', '脫胎要火', { chapter: 0, note: '火指丙丁' }), note('n2', '春不容金', { chapter: 3, chapterTitle: '地支' })];
		renderPanel({ notes, study: mkStudy(), chapter: 0, onExport });
		click(btn('导出本卷笔记'));
		expect(onExport).toHaveBeenLastCalledWith([expect.objectContaining({ id: 'n1' })], [], { scope: 'chapter' });
		click($$('input[type="radio"]').find((r)=>r.getAttribute('name') === 'dianji-notes-scope' && r.value === 'book'));
		click(btn('导出本书笔记'));
		expect(onExport.mock.calls[1][0]).toHaveLength(2);
		expect(onExport.mock.calls[1][2]).toEqual({ scope: 'book' });
		typeIn(host.querySelector('input[aria-label^="在笔记里找"]'), '丙丁');
		click(btn('导出筛出的'));
		expect(onExport.mock.calls[2][2]).toEqual({ scope: 'filtered' });
	});
	test('导出的文件名与标题:本卷写这一卷的卷名(按卷目取,换卷途中新卷没到也不写上一卷的);本书不写卷名;筛出的写明', ()=>{
		const BOOK = { title: '滴天髓', chapters: [{ idx: 0, title: '通神論' }, { idx: 1, title: '六親論' }] };
		expect(notesExportNaming(BOOK, 1, '通神論', 'chapter')).toEqual({ name: '滴天髓-六親論-笔记.md', title: '《滴天髓》六親論 笔记' });
		expect(notesExportNaming(BOOK, 0, '', 'chapter').name).toBe('滴天髓-通神論-笔记.md');
		expect(notesExportNaming(BOOK, 0, '', 'book')).toEqual({ name: '滴天髓-笔记.md', title: '《滴天髓》笔记' });
		expect(notesExportNaming(BOOK, 0, '', 'filtered').name).toBe('滴天髓-笔记(筛出的).md');
		// 卷目里没有这一卷:用已载入的这一卷卷名;文件名去掉不能用的符号
		expect(notesExportNaming({ title: 'a/b', chapters: [] }, 0, '卷:一', 'chapter').name).toBe('ab-卷一-笔记.md');
	});
	test('换卷途中(阅读器手里还不是这一卷):回答里核对过的引文只写段号、不给跳', async ()=>{
		const study = mkStudy({ here: ()=>false });
		renderPanel({ notes: [note('n1', '脫胎要火')], study, onOpenPara: ()=>{} });
		click(btn('拿去验证'));
		click(btn('问 AI 帮我拆'));
		await flush();
		expect(host.querySelector('.dianji-study-checks .dianji-study-at').textContent).toBe('第 2 段');
	});
	test('「问 AI」的 aria-expanded 跟着菜单:点开是 true', async ()=>{
		renderPanel({ notes: [note('n1', '脫胎要火')], study: mkStudy() });
		const ask = host.querySelector('[data-study="ask"]');
		expect(ask.getAttribute('aria-expanded')).toBe('false');
		click(ask);
		await act(async ()=>{ await new Promise((r)=>setTimeout(r, 120)); });
		expect(host.querySelector('[data-study="ask"]').getAttribute('aria-expanded')).toBe('true');
	});
	test('看本卷 / 本书:打开时本卷有笔记先看本卷;换到本书看全部;在笔记里找按原句 / 批注 / 标签', ()=>{
		const notes = [note('n1', '脫胎要火', { chapter: 0, note: '火指丙丁' }), note('n2', '春不容金', { chapter: 3, chapterTitle: '地支' })];
		renderPanel({ notes, study: mkStudy(), chapter: 0 });
		expect($$('.dianji-notecard').length).toBe(1);
		const scope = $$('input[type="radio"]').find((r)=>r.getAttribute('name') === 'dianji-notes-scope' && r.value === 'book');
		click(scope);
		expect($$('.dianji-notecard').length).toBe(2);
		typeIn(host.querySelector('input[aria-label^="在笔记里找"]'), '丙丁');
		expect($$('.dianji-notecard').length).toBe(1);
		typeIn(host.querySelector('input[aria-label^="在笔记里找"]'), '没有的词');
		expect(host.textContent).toContain('没有「没有的词」');
	});
	test('本卷没有笔记:先看本书;起过的断语按范围列,状态栏点「本书断语」换到本书并清掉筛选', ()=>{
		const notes = [note('n2', '春不容金', { chapter: 3 })];
		const claims = [{ id: 'c1', quote: '春不容金', title: 't', source: { chapter: 3, chapterTitle: '地支' } }, { id: 'c2', quote: '甲木參天', title: 't', source: { chapter: 0, chapterTitle: '天干' } }];
		const study = mkStudy();
		renderPanel({ notes, study, chapter: 0, claims });
		expect($$('.dianji-notecard').length).toBe(1);
		expect(host.textContent).toContain('本书起过的断语 2');
		const chap = $$('input[type="radio"]').find((r)=>r.getAttribute('name') === 'dianji-notes-scope' && r.value === 'chapter');
		click(chap);
		expect(host.textContent).toContain('这一卷还没有笔记');
		expect(host.textContent).toContain('本卷起过的断语 1');
		let cleared = 0;
		renderPanel({ notes, study, chapter: 0, claims, focusClaims: 1, onClaimsFocused: ()=>{ cleared += 1; } });
		expect(host.textContent).toContain('本书起过的断语 2');
		expect(cleared).toBe(1);
	});
	test('「问 AI」的展开状态跟着菜单走(面板开着也念「收起」的菜单);收起后焦点交回卡上的按钮', async ()=>{
		const study = mkStudy({ ask: jest.fn(async ()=>({ ok: false, error: 'no_model' })) });
		renderPanel({ notes: [note('n1', '脫胎要火')], study });
		const ask = btn('问 AI');
		expect(ask.getAttribute('aria-expanded')).toBe('false');
		click(btn('拿去验证'));
		expect(host.querySelector('#dj-study-n1')).toBeTruthy();
		expect(btn('拿去验证').getAttribute('aria-controls')).toBe('dj-study-n1');
		const close = host.querySelector('[aria-label="收起起断语"]');
		close.focus();
		click(close);
		await act(async ()=>{ await new Promise((r)=>setTimeout(r, 0)); });
		expect(document.activeElement).toBe(btn('拿去验证'));
	});
	test('筛选把开着的卡藏起再显示:不在读者什么都没点的时候又问一次', async ()=>{
		const study = mkStudy({ ask: jest.fn(()=>new Promise(()=>{})) });   // 一直在等:藏起时还没回(没有记着的回答可显示)
		const notes = [note('n1', '脫胎要火', { color: 'yellow' }), note('n2', '春不容金', { color: 'red' })];
		renderPanel({ notes, study });
		click(btn('拿去验证'));
		click(host.querySelector('[aria-label="起一条断语"] .ant-btn-link'));   // 问 AI 帮我拆 = 点了一下问法
		await flush();
		expect(study.ask).toHaveBeenCalledTimes(1);
		const red = $$('.dianji-notes-filter button').find((b)=>b.textContent.indexOf('红') >= 0 || b.querySelector('.is-red'));
		click(red);
		expect($$('.dianji-notecard').length).toBe(1);
		click($$('.dianji-notes-filter button')[0]);
		await flush();
		expect($$('.dianji-notecard').length).toBe(2);
		expect(study.ask).toHaveBeenCalledTimes(1);
	});
	test('复制带出处走阅读器给的那一条', ()=>{
		const study = mkStudy();
		renderPanel({ notes: [note('n1', '脫胎要火')], study });
		click(btn('复制带出处'));
		expect(study.copy).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }));
	});
});

describe('就地回答', ()=>{
	test('选了预设问法就问;答分段出、引文逐条标核对结果、本卷的引文给段号跳转;写明用的模型与只带了哪一段', async ()=>{
		const study = mkStudy();
		const jumped = [];
		act(()=>{ ReactDOM.render(<NoteAskPanel n={note('n1', '脫胎要火')} study={study} qkey="explain" autoAsk={nextAskNonce()} onClose={()=>{}} onOpenPara={(p)=>jumped.push(p)} />, host); });
		await flush();
		expect(study.ask).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'explain', '', expect.anything());
		expect($$('.dianji-study-ans p').map((p)=>p.textContent)).toEqual(['「脫胎要火」:木要火才发。', '第二段。']);
		const items = $$('.dianji-study-checks li');
		expect(items[0].className).toContain('is-ok');
		expect(items[0].textContent).toContain('逐字一致');
		expect(items[1].className).toContain('is-bad');
		expect(items[1].textContent).toContain('原文里没找到');
		click(btn('第 2 段'));
		expect(jumped).toEqual([1]);
		expect(host.textContent).toContain('用的是 m-1');
		expect(host.textContent).toContain('只带上了第 2 段的原文');
		expect(host.querySelector('[role="status"][aria-live="polite"]').textContent).toContain('回答到了');
		click(btn('存回书上'));
		expect(study.saveAnswer).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), '「脫胎要火」:木要火才发。\n\n第二段。', 'Q');
		await flush();
		click(btn('到 AI 分析接着问'));
		// 接着问:刚才的问与答一起带过去
		expect(study.askElsewhere).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'explain', { question: 'Q', answer: '「脫胎要火」:木要火才发。\n\n第二段。' });
	});
	test('别的卷的笔记:核对过的引文写段号但不给跳转(跳转只在本卷);跳转按原文现找,找不到就说', async ()=>{
		const study = mkStudy({ locate: jest.fn(()=>-1) });
		act(()=>{ ReactDOM.render(<NoteAskPanel n={note('n1', '脫胎要火')} study={study} qkey="explain" autoAsk={nextAskNonce()} onClose={()=>{}} onOpenPara={null} />, host); });
		await flush();
		expect(host.querySelector('.dianji-study-checks .dianji-study-at').textContent).toBe('第 2 段');
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		const jumped = [];
		act(()=>{ ReactDOM.render(<NoteAskPanel n={note('n1', '脫胎要火')} study={study} qkey="explain" onClose={()=>{}} onOpenPara={(p)=>jumped.push(p)} />, host); });
		click(btn('第 2 段'));
		expect(study.locate).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), '脫胎要火', 1);
		expect(jumped).toEqual([]);
	});
	test('存回书上:存的那一下按钮不可再点(连点两下只存一次)', async ()=>{
		let done;
		const study = mkStudy({ saveAnswer: jest.fn(()=>new Promise((r)=>{ done = r; })) });
		act(()=>{ ReactDOM.render(<NoteAskPanel n={note('n1', '脫胎要火')} study={study} qkey="explain" autoAsk={nextAskNonce()} onClose={()=>{}} />, host); });
		await flush();
		click(btn('存回书上'));
		expect(btn('正在存').disabled).toBe(true);
		click(btn('正在存'));
		expect(study.saveAnswer).toHaveBeenCalledTimes(1);
		await act(async ()=>{ done(true); await Promise.resolve(); });
		expect(btn('存回书上').disabled).toBe(false);
	});
	test('接到号就认掉(onConsumed);重新挂上(号已清零)不自动再问,只给「问」按钮', async ()=>{
		const study = mkStudy();
		const nonce = nextAskNonce();
		const n = note('n1', '脫胎要火');
		const consumed = [];
		study.ask = jest.fn(()=>new Promise(()=>{}));   // 一直没回:卸掉时还在等
		act(()=>{ ReactDOM.render(<NoteAskPanel n={n} study={study} qkey="explain" autoAsk={nonce} onConsumed={(x)=>consumed.push(x)} onClose={()=>{}} />, host); });
		await flush();
		expect(study.ask).toHaveBeenCalledTimes(1);
		expect(consumed).toEqual([nonce]);
		const sig = study.ask.mock.calls[0][3];
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		expect(sig && sig.aborted).toBe(true);   // 卸掉即中止那一次请求
		act(()=>{ ReactDOM.render(<NoteAskPanel n={n} study={study} qkey="explain" autoAsk={0} onClose={()=>{}} />, host); });
		await flush();
		expect(study.ask).toHaveBeenCalledTimes(1);
		expect(btnExact('问')).toBeTruthy();
	});
	test('面板开着时在菜单里再点同一种问法:上次没答上(超时 / 取消)就重问;已有回答就不重问', async ()=>{
		const n = note('n1', '脫胎要火');
		const study = mkStudy({ ask: jest.fn(async ()=>({ ok: false, error: 'timeout', timeoutMs: 90000 })) });
		const render = (ask)=>act(()=>{ ReactDOM.render(<NoteAskPanel n={n} study={study} qkey="explain" autoAsk={ask} onClose={()=>{}} />, host); });
		render(nextAskNonce());
		await flush();
		expect(host.textContent).toContain('等了 90 秒');
		render(0);
		render(nextAskNonce());
		await flush();
		expect(study.ask).toHaveBeenCalledTimes(2);
		study.ask = jest.fn(async ()=>({ ok: true, answer: 'A', model: 'm', checks: [], question: 'Q', label: '第 2 段', labels: [] }));
		render(nextAskNonce());
		await flush();
		expect(study.ask).toHaveBeenCalledTimes(1);
		render(nextAskNonce());
		await flush();
		expect(study.ask).toHaveBeenCalledTimes(1);
	});
	test('每种问法各记一份回答:换到另一种再换回来,不重问(不再花一次钱)', async ()=>{
		const n = note('n1', '脫胎要火');
		const study = mkStudy({ ask: jest.fn(async (x, key)=>({ ok: true, answer: `答:${key}`, model: 'm', checks: [], question: key, label: '第 2 段', labels: [] })) });
		const show = (qkey)=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); act(()=>{ ReactDOM.render(<NoteAskPanel key={qkey} n={n} study={study} qkey={qkey} autoAsk={nextAskNonce()} onClose={()=>{}} />, host); }); };
		show('explain'); await flush();
		show('claim'); await flush();
		show('explain'); await flush();
		expect(study.ask).toHaveBeenCalledTimes(2);
		expect(host.querySelector('.dianji-study-ans').textContent).toBe('答:explain');
	});
	test('播报区只有文字、外层不标忙:等待时「取消」在播报区外', async ()=>{
		const study = mkStudy({ ask: jest.fn(()=>new Promise(()=>{})) });
		act(()=>{ ReactDOM.render(<NoteAskPanel n={note('n1', '脫胎要火')} study={study} qkey="explain" autoAsk={nextAskNonce()} onClose={()=>{}} />, host); });
		await flush();
		const live = host.querySelector('[role="status"][aria-live="polite"]');
		expect(live.textContent).toContain('正在问');
		expect(live.querySelector('button')).toBe(null);
		expect(live.closest('[aria-busy="true"]')).toBe(null);
		expect(live.querySelector('[aria-busy], [aria-live]')).toBe(null);
		expect(btn('取消')).toBeTruthy();
	});
	test('study.ask 抛了也不会卡在「正在问」', async ()=>{
		const study = mkStudy({ ask: jest.fn(async ()=>{ throw new Error('boom'); }) });
		act(()=>{ ReactDOM.render(<NoteAskPanel n={note('n1', '脫胎要火')} study={study} qkey="explain" autoAsk={nextAskNonce()} onClose={()=>{}} />, host); });
		await flush();
		expect(host.textContent).not.toContain('正在问');
		expect(host.textContent).toContain('boom');
	});
	test('收起再打开同一问:回答还在,不重问(要留下来就存回书上)', async ()=>{
		const study = mkStudy();
		const n = note('n1', '脫胎要火');
		act(()=>{ ReactDOM.render(<NoteAskPanel n={n} study={study} qkey="explain" autoAsk={nextAskNonce()} onClose={()=>{}} />, host); });
		await flush();
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		act(()=>{ ReactDOM.render(<NoteAskPanel n={n} study={study} qkey="explain" autoAsk={nextAskNonce()} onClose={()=>{}} />, host); });
		await flush();
		expect(study.ask).toHaveBeenCalledTimes(1);
		expect($$('.dianji-study-ans p').length).toBe(2);
	});
	test('问什么换成另一种:点上面的问题条(只在就地能答的三种之间换);要命盘 / 全库的到 AI 分析问', async ()=>{
		const study = mkStudy();
		const sw = [];
		act(()=>{ ReactDOM.render(<NoteAskPanel n={note('n1', '脫胎要火')} study={study} qkey="explain" autoAsk={nextAskNonce()} onClose={()=>{}} onSwitch={(k)=>sw.push(k)} />, host); });
		await flush();
		const chips = $$('.dianji-study-qs button');
		expect(chips.map((b)=>b.textContent)).toEqual(['这句怎么理解', '转成可验证的命题', '自己问']);
		expect(chips[0].getAttribute('aria-pressed')).toBe('true');
		click(chips[0]);
		click(chips[1]);
		expect(sw).toEqual(['claim']);
		click(btn('各书怎么说'));
		expect(study.askElsewhere).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'compare');
	});
	test('自己问:写好了再点「问」才发', async ()=>{
		const study = mkStudy();
		act(()=>{ ReactDOM.render(<NoteAskPanel n={note('n1', '脫胎要火')} study={study} qkey="free" onClose={()=>{}} />, host); });
		await flush();
		expect(study.ask).not.toHaveBeenCalled();
		expect(btnExact('问').disabled).toBe(true);
	});
	test('没选模型:说清楚并给「去 AI 分析配模型」;原处找不到:说找不到、不给重问', async ()=>{
		act(()=>{ ReactDOM.render(<NoteAskPanel n={note('n1', '脫胎要火')} study={mkStudy({ ask: async ()=>({ ok: false, error: 'no_model' }) })} qkey="explain" autoAsk={nextAskNonce()} onClose={()=>{}} />, host); });
		await flush();
		expect(btn('去「AI分析」配模型')).toBeTruthy();
		expect(btn('再问一次')).toBeFalsy();
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		act(()=>{ ReactDOM.render(<NoteAskPanel n={note('n2', '脫胎要火')} study={mkStudy({ ask: async ()=>({ ok: false, error: 'lost' }) })} qkey="explain" autoAsk={nextAskNonce()} onClose={()=>{}} />, host); });
		await flush();
		expect(host.textContent).toContain('原处找不到这段原文了');
		expect(btn('再问一次')).toBeFalsy();
	});
});
