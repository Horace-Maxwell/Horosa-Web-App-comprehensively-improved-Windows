// 「验证」页:什么时候能下结论、结论怎么说、数据怎么存。
//   · 盘没起出来(某技法一例都没起出)不给结论、不存、不盖掉之前的好结果;起盘失败码说成白话;
//   · 只跑了一部分人(试跑 / 中途停下 / 软件里跑不全)不作结论,不进库级统计与典籍段旁的结论;
//   · 「占几成」= 有条件的人里结果占几成(条件进 where);早先只数全样本的写法标出待复核;
//   · 浅色带按这条的方向与门槛画,带外 ⟺ 精确检验显著;Holm 按顺序已停的那条照实写「≤ 门槛」;
//   · 事件类型只数一种(锚定);简介里的词按字面、不分大小写;命题形状与命令行同一套检查;
//   · 凭据三层自证、读对命令行的键名;软件取名人库与命令行同一种取法(资料等级转大写、跑不全照实标出)。
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as K from '../../../headless/verifyKernel';
import { listClaims, saveClaim, saveClaimRun, removeClaim, claimFingerprint, earlierDifferentVerdict } from '../verify/verifyStore';
import { castFailures, castBlocked, castFailureReason, claimVerdict, claimVerdictText, claimFilterKey, runConclusive, statementForKind, rateCondition, rateNeedsReview, sentenceNames, claimShapeError, draftFromQuote, withExcludedMany, excludedKeys, COMMON_EVENT_TYPES, ALL_EVENT_TYPES, eventTypeHits, SAMPLE_PRESETS } from '../verify/claimDraft';
import { predPhrase, wordsToRegex, autoClaimTitle, claimPhrases } from '../verify/claimText';
import { nullAcceptance, levelText } from '../verify/verifyStats';
import { certificateIntegrity, runFromCertificate } from '../verify/certMatch';
import { rememberDraft, recallDraft, __resetDraftsForTests, DRAFTS_MAX, emptyHistory, historyPush, historyUndo, historyRedo } from '../verify/draftHistory';
import { sortClaims, matchClaim, libraryStats } from '../../components/verify/VerifyList';
import VerifyResults from '../../components/verify/VerifyResults';
import { celebrityCases, APP_RUN_MAX_CASES } from '../verify/appRunner';
import { getCelebrityDb, queryRows } from '../astrodata/celebrityDb';

jest.mock('../astrodata/celebrityDb', ()=>({ getCelebrityDb: jest.fn(async ()=>({})), queryRows: jest.fn(()=>[]) }));

const fieldClaim = (extra = {})=>({
	title: '资料等级 AA 的人男性更多',
	cases: { celebrities: { rodden: ['AA'] }, limit: 60 },
	clock: { now: '2030-01-01 12:00', tz: 'Asia/Shanghai' },
	define: { 条件: { field: 'rodden', eq: 'AA' }, 结果: { field: 'gender', eq: 'male' } },
	statements: [{ id: 's1', kind: 'association', feature: '条件', label: '结果', alternative: 'greater', alpha: '0.05' }],
	...extra,
});
// 造 n 例:前 a 例 AA,其中 m 例男;其余 A 级,其中 k 例男
function fakeCases(a, m, rest, k){
	const out = [];
	for(let i = 0; i < a + rest; i += 1){
		const aa = i < a; const male = aa ? i < m : (i - a) < k;
		out.push({ key: `c${i}`, fields: { id: `c${i}`, name: `人${i}`, rodden: aa ? 'AA' : 'A', gender: male ? 'male' : 'female', birthYear: i % 2 ? 1850 : 1950 }, categories: [], events: [], results: {} });
	}
	return out;
}
const blockedStats = { bazi: { ok: 0, failed: 60, truncated: 0, codes: { E_TOOL_NOT_FOUND: 60 } } };
const assocStatement = (extra = {})=>({ id: 's1', kind: 'association', verdict: 'holds', significant: true, p: '1.0000000e-04', threshold: '1.0000000e-02', params: { alternative: 'greater', alpha: '0.01', minCases: 30, minSupport: 5 },
	table: { featureAndLabel: 20, featureOnly: 10, labelOnly: 10, neither: 20 }, rateWithFeature: '0.666667', rateWithoutFeature: '0.333333', lift: '1.333333', oddsRatio: '4.000000', n: 60, unknown: 0, ...extra });

beforeEach(()=>{ window.localStorage.clear(); __resetDraftsForTests(); });

describe('盘没起出来:不给结论、不存', ()=>{
	test('失败码说成白话:起盘工具没载入 / 本机计算服务没起出盘 / 其余照写代码;只算失败的技法', ()=>{
		expect(castFailureReason({ E_TOOL_NOT_FOUND: 3 })).toBe('起盘工具没载入');
		expect(castFailureReason({ E_TOOL_DISABLED: 1 })).toBe('起盘工具没载入');
		expect(castFailureReason({ E_CAST_BACKEND_FAILED: 5, E_TOOL_THREW: 1 })).toBe('本机计算服务没起出盘');
		expect(castFailureReason({ E_ARGS_INVALID: 2 })).toBe('代码 E_ARGS_INVALID');
		const run = { cellStats: { bazi: { ok: 0, failed: 60, codes: { E_TOOL_NOT_FOUND: 60 } }, ziwei: { ok: 60, failed: 0, codes: {} } } };
		expect(castFailures(run).map((x)=>x.technique)).toEqual(['bazi']);
		expect(castBlocked(run)).toBe(true);
		expect(castBlocked({ cellStats: { bazi: { ok: 50, failed: 10, codes: {} } } })).toBe(false);
	});

	test('🔴 整批起盘失败的运行不存、不盖掉之前的好结果;断语删了 = missing', ()=>{
		const r = saveClaim({ claim: fieldClaim(), title: '甲' });
		const fp = claimFingerprint(fieldClaim());
		saveClaimRun(r.entry.id, { at: 1, mode: 'app', claimFp: fp, cases: 60, statements: [{ id: 's1', kind: 'association', verdict: 'holds' }] });
		const x = saveClaimRun(r.entry.id, { at: 2, mode: 'app', claimFp: fp, cases: 0, statements: [{ id: 's1', kind: 'association', verdict: 'insufficient' }], cellStats: blockedStats });
		expect([x.ok, x.castFailed]).toEqual([false, true]);
		expect(listClaims()[0].lastRun.at).toBe(1);
		expect(claimVerdict(listClaims()[0])).toBe('holds');
		removeClaim(r.entry.id);
		expect(saveClaimRun(r.entry.id, { at: 3, mode: 'app', claimFp: fp, statements: [] }).missing).toBe(true);
	});

	test('🔴 结果页:整批失败 → 一块说明写技法、人数、原因(不当警报,由页上的播报区念一次),不出裁决;部分失败 → 提醒这些人没算进', ()=>{
		const blocked = renderToStaticMarkup(<VerifyResults run={{ at: 1, mode: 'app', cases: 0, statements: [assocStatement({ verdict: 'insufficient' })], cellStats: blockedStats }} techName={(k)=>(k === 'bazi' ? '八字' : k)} unsaved />);
		expect(blocked).not.toContain('role="alert"');   // 盘一换就重挂的结果区不当警报读;这次没结论由页上的播报区念一次
		expect(blocked).toContain('<h3>这次没有结论:盘没起出来</h3>');
		expect(blocked).toContain('八字');
		expect(blocked).toContain('60 人一个都没起出盘');
		expect(blocked).toContain('起盘工具没载入');
		expect(blocked).toContain('也没有存');
		expect(blocked).not.toContain('还判不了');
		expect(blocked).not.toContain('显著支持');
		const some = renderToStaticMarkup(<VerifyResults run={{ at: 1, mode: 'app', cases: 50, statements: [assocStatement()], cellStats: { bazi: { ok: 50, failed: 10, codes: { E_CAST_BACKEND_FAILED: 10 } } } }} />);
		expect(some).toContain('有 10 人没起出盘(本机计算服务没起出盘)');
		expect(some).toContain('没算进下面的计数');
		expect(some).toContain('显著支持');
	});
});

describe('只跑了一部分人:不作结论', ()=>{
	const ent = (lastRun)=>({ lastRun: { statements: [{ kind: 'association', verdict: 'holds', params: { alpha: '0.05' } }], ...lastRun } });
	test('试跑 / 中途停下 / 没跑全 = partial;断语库筛选把「未见反例」与「显著支持」分开', ()=>{
		expect(claimVerdict(ent({ trial: true }))).toBe('partial');
		expect(claimVerdict(ent({ aborted: true }))).toBe('partial');
		expect(claimVerdict(ent({ capped: { want: 'all', ran: 2000 } }))).toBe('partial');
		expect(claimVerdictText(ent({ capped: { want: 'all', ran: 2000 } }))).toBe('未跑完 · 不作结论');
		expect(runConclusive(ent({}).lastRun)).toBe(true);
		expect(claimFilterKey(ent({}))).toBe('holds');
		expect(claimFilterKey({ lastRun: { statements: [{ kind: 'implication', verdict: 'holds' }] } })).toBe('unrefuted');
		expect(claimFilterKey(ent({ trial: true }))).toBe('partial');
	});
	test('🔴 库级统计只数能下结论的那次', ()=>{
		const s = libraryStats([ent({}), ent({ trial: true }), ent({ aborted: true }), { lastRun: null }]);
		expect(s).toEqual({ tested: 1, holds: 1, expected: 0.05, fromVersions: 0, fromTrash: 0 });
	});
	test('🔴 结果页:试跑只给「未跑完 · 不作结论」与判据计数,不出显著支持', ()=>{
		const html = renderToStaticMarkup(<VerifyResults run={{ at: 1, mode: 'app', cases: 60, trial: true, statements: [assocStatement()], definitions: [{ name: '条件', yes: 20, no: 40, unknown: 0 }] }} />);
		expect(html).toContain('未跑完 · 不作结论');
		expect(html).toContain('判据有没有写准');
		expect(html).not.toContain('显著支持');
		expect(html).not.toContain('统计细节');
	});
});

describe('「占几成」= 有条件的人里结果占几成', ()=>{
	test('🔴 换成占几成:条件进 where(排除的例留着),结果当 feature;换回比较两组原样还原', ()=>{
		const st = { id: 's1', kind: 'association', feature: '条件', label: '结果', where: { not: '排除的例' }, alternative: 'greater', alpha: '0.05' };
		const r = statementForKind(st, 'rate');
		expect(r.where).toEqual({ all: ['条件', { not: '排除的例' }] });
		expect([r.feature, r.p0, r.alternative]).toEqual(['结果', '1/2', 'greater']);
		expect(rateCondition(r)).toBe('条件');
		expect(sentenceNames(r)).toEqual({ cond: '条件', result: '结果' });
		const back = statementForKind(r, 'association');
		expect([back.feature, back.label]).toEqual(['条件', '结果']);
		expect(back.where).toEqual({ not: '排除的例' });
		const imp = statementForKind(r, 'implication');
		expect([imp.if, imp.then]).toEqual(['条件', '结果']);
	});
	test('🔴 内核照它数:有条件(AA)的人里男性占几成;排除的例不进', ()=>{
		const claim = fieldClaim({ define: { 条件: { field: 'rodden', eq: 'AA' }, 结果: { field: 'gender', eq: 'male' }, 排除的例: { field: 'id', in: ['c0'] } } });
		const rate = statementForKind({ ...claim.statements[0], where: { not: '排除的例' } }, 'rate');
		const compiled = K.compileClaim({ ...claim, statements: [{ ...rate, minCases: 5 }] });
		const cases = fakeCases(20, 15, 20, 5);
		cases.forEach((c)=>K.prepareCase(compiled, c));
		const s = K.evaluateClaimDetailed(compiled, cases).statements[0];
		expect([s.n, s.hits]).toEqual([19, 14]);
	});
	test('早先只数全样本的写法标「待复核」;新写法不标', ()=>{
		expect(rateNeedsReview({ kind: 'rate', feature: '前件', p0: '1/2' })).toBe(true);
		expect(rateNeedsReview({ kind: 'rate', feature: '结果', where: '条件', p0: '1/2' })).toBe(false);
	});
	test('排除写进 where 时与条件合在一起;一次排几例、理由带名字;已排除的不重复', ()=>{
		const claim = fieldClaim({ statements: [{ id: 's1', kind: 'rate', where: '条件', feature: '结果', p0: '1/2' }] });
		const c1 = withExcludedMany(claim, ['c1', 'c2', 'c1'], '出生时刻有两说', (k)=>({ c1: '张三' }[k] || ''));
		expect(excludedKeys(c1)).toEqual(['c1', 'c2']);
		expect(c1.statements[0].where).toEqual({ all: ['条件', { not: '排除的例' }] });
		expect(rateCondition(c1.statements[0])).toBe('条件');
		expect(c1.description).toBe('排除 c1(张三)、c2:出生时刻有两说');
		expect(withExcludedMany(c1, ['c2'], '再来').description).toBe(c1.description);
		expect(()=>K.compileClaim(c1)).not.toThrow();
	});
});

describe('浅色带与门槛的符号', ()=>{
	test('🔴 带按这条的方向与门槛画:带外 ⟺ 费希尔精确检验显著(逐个可能的四格表)', ()=>{
		let checked = 0;
		[[8, 12, 3, 27], [12, 30, 9, 41], [5, 15, 10, 10], [3, 17, 6, 34]].forEach(([a, b, c, d])=>{
			const n1 = a + b; const n0 = c + d; const m = a + c;
			[['0.05', 'greater'], ['0.01', 'greater'], ['0.05', 'less'], ['0.01', 'two-sided'], ['0.05', 'two-sided']].forEach(([thr, alt])=>{
				const acc = nullAcceptance(a, b, c, d, alt, Number(thr));
				const [tn, td] = K.parseRational(thr);
				for(let x = Math.max(0, m - n0); x <= Math.min(n1, m); x += 1){
					const p = K.fisherExact(x, n1 - x, m - x, n0 - (m - x), alt);
					const sig = K.ratCmp(p.num, p.den, tn, td) <= 0;
					expect(`${a},${b},${c},${d} ${alt} ${thr} x=${x}: ${x < acc.loK || x > acc.hiK}`).toBe(`${a},${b},${c},${d} ${alt} ${thr} x=${x}: ${sig}`);
					checked += 1;
				}
			});
		});
		expect(checked).toBeGreaterThan(100);
		expect(levelText(0.99)).toBe('99%');
		expect(levelText(0.995)).toBe('99.5%');
	});
	test('🔴 Holm 按顺序已停:p 不大于本档门槛,写「≤ 门槛」并说明;不显著的写「>」', ()=>{
		const st = assocStatement({ verdict: 'not_supported', significant: false, p: '4.0000000e-03', threshold: '5.0000000e-03' });
		const stopped = renderToStaticMarkup(<VerifyResults run={{ at: 1, mode: 'app', cases: 60, statements: [st], hints: { s1: { sequentialStop: true } }, correction: 'holm' }} />);
		expect(stopped).toContain('≤ 门槛');
		expect(stopped).toContain('逐步校正');
		const plain = renderToStaticMarkup(<VerifyResults run={{ at: 1, mode: 'app', cases: 60, statements: [assocStatement({ verdict: 'not_supported', significant: false, p: '2.0000000e-02' })] }} />);
		expect(plain).toContain('&gt; 门槛');
	});
	test('白话用判据短语、不写「反而」;判不出的人数写出来;分组森林图里一组能比就不整组略去(读屏有等价表)', ()=>{
		const forest = [{ key: 'all', family: 'all', label: '全部', estimable: true, rr: 1.5, lo: 1, hi: 2, n: 60 }, { key: 'male', family: 'gender', label: '男', estimable: true, rr: 1.4, lo: 0.9, hi: 2.1, n: 30 }, { key: 'female', family: 'gender', label: '女', estimable: false, reason: 'group', n: 30 }];
		const html = renderToStaticMarkup(<VerifyResults run={{ at: 1, mode: 'app', cases: 60, statements: [assocStatement({ verdict: 'not_supported', significant: false, p: '0.5', rateWithFeature: '0.2', rateWithoutFeature: '0.4', unknown: 5 })], extras: { forest: { s1: forest } } }} phrases={{ s1: { cond: '八字 · 含「伤官」', result: '生平有「离婚」' } }} />);
		expect(html).toContain('有八字 · 含「伤官」的人里,生平有「离婚」的占 20.0%;没有的人里占 40.0%');
		expect(html).toContain('方向与书上说的相反');
		expect(html).not.toContain('反而');
		expect(html).toContain('另有 5 人判不出');
		expect(html).toContain('性别 · 男');
	});
});

describe('判据写法与命题形状', ()=>{
	test('🔴 常见事件类型每一种只配上名人库里的一种(不把「父母离婚」「出狱或出院」一起数进去)', ()=>{
		COMMON_EVENT_TYPES.forEach((t)=>{ expect(`${t.label}:${eventTypeHits(t.value).length}`).toBe(`${t.label}:1`); });
		expect(COMMON_EVENT_TYPES.length).toBe(26);
		expect(eventTypeHits('Divorce').map((x)=>x.label).sort()).toEqual(['父母离婚', '离婚'].sort());
		expect(eventTypeHits('Institutionalized').length).toBe(2);
		expect(ALL_EVENT_TYPES.find((x)=>x.label === '离婚').value).toBe(COMMON_EVENT_TYPES.find((x)=>x.label === '离婚').value);
	});
	test('简介里的词按字面找、不分大小写;句子里写「简介里含」不重字', ()=>{
		const spec = { field: 'summary', regex: wordsToRegex('C++ a.b'), flags: 'i' };
		expect(spec.regex).toBe('C\\+\\+|a\\.b');
		const p = K.compilePredicate(spec, {});
		expect(p.test({ fields: { summary: 'loves c++ code' } })).toBe(true);
		expect(p.test({ fields: { summary: 'axb' } })).toBe(false);
		expect(predPhrase(spec, []).text).toBe('简介里含「C++」或「a.b」');
	});
	test('命题形状与命令行同一套检查:不认识的顶层键 / cases 键、缺此刻、人数不是正整数', ()=>{
		expect(claimShapeError(fieldClaim())).toBe('');
		// 判据还空着的草稿:与命令行同一句(编不过的判据);界面上判据空着时不显示这句,先提示补判据
		expect(claimShapeError(draftFromQuote({ quote: '羊刃驾杀' }))).toMatch(/contains 要非空字符串/);
		expect(claimShapeError({ ...fieldClaim(), nope: 1 })).toMatch(/不认识的键「nope」/);
		expect(claimShapeError({ ...fieldClaim(), cases: { celebrities: { rodden: ['AA'] }, sample: 3 } })).toMatch(/cases 里不认识的键「sample」/);
		expect(claimShapeError({ ...fieldClaim(), clock: undefined })).toMatch(/clock\.now 必填/);
		expect(claimShapeError({ ...fieldClaim(), cases: { celebrities: {}, limit: 0 } })).toMatch(/cases\.limit 要正整数/);
		expect(SAMPLE_PRESETS.map((x)=>x.key)).toEqual(['aa', 'aaa']);   // 「先试 60 人」是按钮,不是样本
	});
	test('自动起名与结果页白话:条件 → 结果', ()=>{
		const tech = [{ value: 'bazi', label: '八字' }];
		const c = draftFromQuote({});
		const divorce = COMMON_EVENT_TYPES.find((t)=>t.label === '离婚').value;
		const filled = { ...c, define: { 条件: { technique: 'bazi', contains: '伤官' }, 结果: { event: { type: divorce } } } };
		expect(autoClaimTitle(c, tech)).toBe('');
		expect(autoClaimTitle(filled, tech)).toBe('八字 · 含「伤官」 → 生平有「离婚」');
		expect(claimPhrases(filled, tech)).toEqual({ s1: { cond: '八字 · 含「伤官」', result: '生平有「离婚」' } });
	});
});

describe('凭据', ()=>{
	// 照命令行的样子出一份凭据:判定层由内核按一批命例算出(复算要对得上)
	const mk = ()=>{
		const define = { F: { field: 'f', eq: '1' }, L: { field: 'l', eq: '1' } };
		const sts = [{ id: 's1', kind: 'association', feature: 'F', label: 'L', alternative: 'greater', alpha: '0.01' }];
		const claim = { cases: { celebrities: { rodden: ['AA'] } }, clock: { now: '2030-01-01T04:00:00.000Z', tz: 'Asia/Shanghai' }, techniques: [], options: {}, define, statements: sts, correction: 'holm' };
		const compiled = K.compileClaim({ define, statements: sts, correction: 'holm' });
		const cs = []; const add = (f, l, n)=>{ for(let i = 0; i < n; i += 1){ cs.push({ key: `k${cs.length}`, fields: { f: `${f}`, l: `${l}` } }); } };
		add(1, 1, 30); add(1, 0, 10); add(0, 1, 5); add(0, 0, 35); cs.forEach((c)=>K.prepareCase(compiled, c));
		const statements = K.evaluateClaim(compiled, cs);
		const definitions = [{ name: '条件', yes: 3, no: 4, unknown: 0 }];
		return { format: 'horosa-verify-certificate/1', claim, statements, definitions, cases: { count: 80 }, run: { cells: { bazi: { ok: 7, failed: 0, truncated: 1 } } }, display: { s1: { sequentialStop: true } },
			fingerprints: { claim: K.fingerprint(claim), statements: K.fingerprint(statements), definitions: K.fingerprint(definitions) } };
	};
	const resign = (c)=>{ c.fingerprints.statements = K.fingerprint(c.statements); return c; };
	test('🔴 三层自证:改了裁决或判据计数都认得出', ()=>{
		expect(certificateIntegrity(mk())).toBe('');
		const t1 = mk(); t1.statements[0].verdict = 'refuted';
		expect(certificateIntegrity(t1)).toMatch(/判定/);
		const t2 = mk(); t2.definitions[0].yes = 99;
		expect(certificateIntegrity(t2)).toMatch(/判据计数/);
		expect(certificateIntegrity({})).toMatch(/不是命令行/);
		const t3 = mk(); delete t3.format;
		expect(certificateIntegrity(t3)).toMatch(/格式标记/);
	});
	test('🔴 改了裁决又重算了指纹(自证照样一致):按凭据里的计数重算裁决,对不上就不认', ()=>{
		const forged = resign((()=>{ const c = mk(); c.statements[0].verdict = c.statements[0].verdict === 'holds' ? 'not_supported' : 'holds'; return c; })());
		expect(certificateIntegrity(forged)).toMatch(/命题 s1 的「(verdict|significant)」与它自己的计数对不上/);
		const forgedP = resign((()=>{ const c = mk(); c.statements[0].p = '5.0000000e-1'; return c; })());
		expect(certificateIntegrity(forgedP)).toMatch(/「p」与它自己的计数对不上/);
		// 算不了指纹的值(JSON 里写 1e999 = 无穷大):不抛错,报一句
		const inf = mk(); inf.claim.x = Infinity;
		expect(certificateIntegrity(inf)).toMatch(/算不了指纹/);
	});
	test('读对命令行的键名:说明在 display、校正在命题里、起盘统计在 run.cells', ()=>{
		const run = runFromCertificate(mk(), 'fp');
		expect(run.hints).toEqual({ s1: { sequentialStop: true } });
		expect(run.correction).toBe('holm');
		expect(run.cellStats.bazi).toEqual({ ok: 7, failed: 0, truncated: 1, codes: {} });
		expect([run.mode, run.cases, run.claimFp]).toEqual(['certificate', 80, 'fp']);
		// 运行时刻:凭据文件的修改时刻(凭据为了逐字可复核不记时刻);将来的时刻不认
		expect(runFromCertificate(mk(), 'fp', 1234567).at).toBe(1234567);
		expect(runFromCertificate(mk(), 'fp', Date.now() + 1e9).at).toBeLessThanOrEqual(Date.now());
	});
});

describe('数据:运行记录、草稿、撤销、次序', ()=>{
	test('🔴 同一版每次运行都记下;完整结论变了看得出来', ()=>{
		const r = saveClaim({ claim: fieldClaim(), title: '甲' });
		const fp = claimFingerprint(fieldClaim());
		saveClaimRun(r.entry.id, { at: 1, mode: 'app', claimFp: fp, cases: 60, statements: [{ id: 's1', kind: 'association', verdict: 'holds' }] });
		saveClaimRun(r.entry.id, { at: 2, mode: 'app', claimFp: fp, cases: 60, trial: true, statements: [{ id: 's1', kind: 'association', verdict: 'not_supported' }] });
		expect(earlierDifferentVerdict(listClaims()[0])).toBe(null);
		saveClaimRun(r.entry.id, { at: 3, mode: 'app', claimFp: fp, cases: 60, statements: [{ id: 's1', kind: 'association', verdict: 'not_supported' }] });
		const c = listClaims()[0];
		expect(c.runLog.map((x)=>[x.at, x.partial])).toEqual([[3, false], [2, true], [1, false]]);
		expect(earlierDifferentVerdict(c).at).toBe(1);
		// 改了已锁命题:运行记录随旧版留档,新版从零记
		saveClaim({ ...c, locked: { fp, at: 1 } });
		const changed = saveClaim({ ...listClaims()[0], claim: fieldClaim({ title: '改过' }) });
		expect(changed.entry.runLog).toEqual([]);
		expect(changed.entry.versions[0].runLog).toHaveLength(3);
	});
	test('草稿跟着断语走、有上限;撤销 / 重做一步一步走', ()=>{
		for(let i = 0; i < DRAFTS_MAX + 3; i += 1){ rememberDraft(`v${i}`, { n: i }); }
		expect(recallDraft('v0')).toBe(null);
		expect(recallDraft(`v${DRAFTS_MAX + 2}`)).toEqual({ n: DRAFTS_MAX + 2 });
		rememberDraft('v5', null);
		expect(recallDraft('v5')).toBe(null);
		let h = emptyHistory();
		h = historyPush(h, null); h = historyPush(h, { a: 1 });   // 改了两步:null → {a:1} → {a:2}
		const u1 = historyUndo(h, { a: 2 });
		expect(u1.value).toEqual({ a: 1 });
		const u2 = historyUndo(u1.history, u1.value);
		expect(u2.value).toBe(null);
		expect(historyUndo(u2.history, null)).toBe(null);
		const r1 = historyRedo(u2.history, null);
		expect(r1.value).toEqual({ a: 1 });
		expect(historyRedo(historyPush(r1.history, r1.value), { a: 3 })).toBe(null);   // 新的一步清掉重做
	});
	test('断语库次序稳定(按新建先后,运行 / 改名不跳位);搜名字、原句、书名', ()=>{
		const list = [{ id: 'a', title: '乙', createdAt: 1, updatedAt: 9, lastRun: { at: 5 } }, { id: 'b', title: '甲', createdAt: 2, updatedAt: 3, lastRun: null, quote: '羊刃驾杀', source: { title: '三命通会' } }];
		expect(sortClaims(list, 'created').map((x)=>x.id)).toEqual(['b', 'a']);
		expect(sortClaims(list, 'run').map((x)=>x.id)).toEqual(['a', 'b']);
		expect(matchClaim(list[1], '驾杀')).toBe(true);
		expect(matchClaim(list[1], '三命')).toBe(true);
		expect(matchClaim(list[0], '三命')).toBe(false);
	});
});

describe('软件里取名人库:与命令行同一种取法', ()=>{
	beforeEach(()=>{ queryRows.mockReset(); getCelebrityDb.mockClear(); });
	const people = (n)=>Array.from({ length: n }, (_, i)=>({ title: `T${i}`, cid: `c${i}`, name: `人${i}`, birth_chart: '1950-01-01 12:00:00', birth_year: 1950, has_time: 1, zone: '+08:00', gpsLat: 30, gpsLon: 120, pos: '', gender: 1, rodden: 'AA', wiki_summary: '', evt_json: '[]' }));
	test('🔴 资料等级去空格转大写;命题没写人数、又多于上限 = 只取前上限人并标出没跑全', async ()=>{
		queryRows.mockImplementation((db, sql, params)=>(/^SELECT title/.test(sql) ? people(params[params.length - 2]) : []));
		const got = await celebrityCases({ celebrities: { rodden: [' aa ', 'a'], withTime: true } });
		const call = queryRows.mock.calls[0];
		expect(call[2].slice(0, 2)).toEqual(['AA', 'A']);
		expect(call[2][2]).toBe(APP_RUN_MAX_CASES + 1);
		expect(got.list).toHaveLength(APP_RUN_MAX_CASES);
		expect(got.capped).toEqual({ want: 'all', ran: APP_RUN_MAX_CASES });
		// 分类只查这批人的、分批查
		const catCalls = queryRows.mock.calls.filter((c)=>/FROM category/.test(c[1]));
		expect(catCalls.length).toBe(Math.ceil(APP_RUN_MAX_CASES / 400));
	});
	test('写了人数且在上限内:照取,不标', async ()=>{
		queryRows.mockImplementation((db, sql, params)=>(/^SELECT title/.test(sql) ? people(params[params.length - 2]) : []));
		const got = await celebrityCases({ celebrities: { rodden: ['AA'] }, limit: 300 });
		expect(queryRows.mock.calls[0][2]).toEqual(['AA', 300, 0]);
		expect([got.list.length, got.capped]).toEqual([300, null]);
	});
});
