// 「验证」页:断语库(存取 / 锁定 / 改了已锁命题留旧版 / 上限)、命题草稿(从书上一句起草、空判据、排除资料有误的例)、
// 只供看的两样(分组森林图、打乱对照)—— 用只看资料字段的判据造假命例,不起盘、不碰后端。
import * as K from '../../../headless/verifyKernel';
import { listClaims, saveClaim, lockClaim, saveClaimRun, removeClaim, claimFingerprint, VERIFY_CLAIMS_KEY, VERIFY_CLAIMS_MAX } from '../verify/verifyStore';
import { draftFromQuote, emptyPredicates, referencedPredicates, withExcluded, claimVerdict, claimVerdictText, ALL_EVENT_TYPES, eventTypeLabel } from '../verify/claimDraft';
import { forestFor, caseSource } from '../verify/appRunner';
import { riskRatio, mantelHaenszelRR, hypergeometricNull, zeroCountUpper95 } from '../verify/verifyStats';
import { requestOpenClaim, takePendingVerifyOpen, VERIFY_OPEN_EVENT } from '../verify/verifyNav';

const fieldClaim = (extra = {})=>({
	title: '资料等级 AA 的人男性更多',
	cases: { celebrities: { rodden: ['AA'] }, limit: 60 },
	define: { 前件: { field: 'rodden', eq: 'AA' }, 结果: { field: 'gender', eq: 'male' } },
	statements: [{ id: 's1', kind: 'association', feature: '前件', label: '结果', alternative: 'greater', alpha: '0.05' }],
	...extra,
});

// 造 n 例:前 a 例 AA,其中 m 例男;其余 A 级,其中 k 例男;出生年交替 1850 / 1950
function fakeCases(a, m, rest, k){
	const out = [];
	for(let i = 0; i < a + rest; i += 1){
		const aa = i < a;
		const male = aa ? i < m : (i - a) < k;
		out.push({ key: `c${i}`, fields: { id: `c${i}`, name: `人${i}`, rodden: aa ? 'AA' : 'A', gender: male ? 'male' : 'female', birthYear: i % 2 ? 1850 : 1950 }, categories: [], events: [], results: {} });
	}
	return out;
}

beforeEach(()=>{ window.localStorage.clear(); });

describe('断语库', ()=>{
	test('存 → 读回;锁定记指纹;已锁且没改 = 原样', ()=>{
		const r = saveClaim({ claim: fieldClaim(), title: '甲' });
		expect(r.ok).toBe(true);
		expect(listClaims()).toHaveLength(1);
		const lk = lockClaim(r.entry.id);
		expect(lk.ok).toBe(true);
		expect(lk.entry.locked.fp).toBe(claimFingerprint(fieldClaim()));
		const again = lockClaim(r.entry.id);
		expect(again.entry.locked.at).toBe(lk.entry.locked.at);
	});

	test('改了已锁的命题:旧版连同结果收进留档,新版解锁、结果清空', ()=>{
		const r = saveClaim({ claim: fieldClaim(), title: '甲' });
		lockClaim(r.entry.id);
		saveClaimRun(r.entry.id, { at: 1, mode: 'app', statements: [{ id: 's1', kind: 'association', verdict: 'holds' }] });
		expect(claimVerdict(listClaims()[0])).toBe('holds');
		const changed = fieldClaim({ statements: [{ id: 's1', kind: 'association', feature: '前件', label: '结果', alternative: 'greater', alpha: '0.01' }] });
		const s = saveClaim({ ...listClaims()[0], claim: changed });
		expect(s.entry.locked).toBe(null);
		expect(s.entry.lastRun).toBe(null);
		expect(s.entry.versions).toHaveLength(1);
		expect(s.entry.versions[0].lastRun.statements[0].verdict).toBe('holds');
		expect(claimVerdict(s.entry)).toBe('none');
		// 只改断语名(命题不变)不算改命题
		const t = saveClaim({ ...listClaims()[0], title: '乙' });
		expect(t.entry.versions).toHaveLength(1);
	});

	test('锁着但内容被别处改过:先留档再锁新版', ()=>{
		const r = saveClaim({ claim: fieldClaim(), title: '甲' });
		lockClaim(r.entry.id);
		const raw = JSON.parse(window.localStorage.getItem(VERIFY_CLAIMS_KEY));
		raw[0].claim = fieldClaim({ title: '被改过' });
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify(raw));
		const lk = lockClaim(r.entry.id);
		expect(lk.ok).toBe(true);
		expect(lk.entry.locked.fp).toBe(claimFingerprint(fieldClaim({ title: '被改过' })));
		expect(lk.entry.versions).toHaveLength(1);
	});

	test('坏数据剔除;满了不收新的;删除', ()=>{
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify([null, { id: 'x' }, { id: 'ok', claim: {}, title: 't' }]));
		expect(listClaims().map((c)=>c.id)).toEqual(['ok']);
		const many = Array.from({ length: VERIFY_CLAIMS_MAX }, (_, i)=>({ id: `v${i}`, claim: {}, title: `${i}`, updatedAt: i }));
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify(many));
		const full = saveClaim({ claim: fieldClaim() });
		expect(full.ok).toBe(false);
		expect(full.full).toBe(true);
		const rm = removeClaim('v3');
		expect(rm.ok).toBe(true);
		expect(listClaims()).toHaveLength(VERIFY_CLAIMS_MAX - 1);
	});

	test('出处字段规整(锚点数值非负、超长截断)', ()=>{
		const r = saveClaim({ claim: fieldClaim(), source: { book: 'ditiansui', chapter: -2, title: '滴天髓', anchor: { para: 3, start: 1, end: 4, exact: '天道', prefix: 'x'.repeat(80) } } });
		expect(r.entry.source.chapter).toBe(0);
		expect(r.entry.source.anchor.prefix.length).toBe(32);
		expect(saveClaim({ claim: fieldClaim(), source: { chapter: 1 } }).entry.source).toBe(null);
	});
});

describe('命题草稿', ()=>{
	test('从书上一句起草:相关性命题、判据留空待填、内核编得过', ()=>{
		const d = draftFromQuote({ quote: '羊刃驾杀,威權顯赫', source: { title: '三命通會', chapterTitle: '卷五' } });
		expect(d.title).toContain('羊刃驾杀');
		// 出处单独显示在标题上方,标题不再重复书名
		expect(d.title).not.toContain('三命通會');
		expect(d.statements[0].kind).toBe('association');
		expect(emptyPredicates(d).sort()).toEqual(['条件', '结果'].sort());
		const filled = { ...d, define: { 条件: { technique: 'bazi', contains: '羊刃' }, 结果: { event: { type: 'Award' } } } };
		expect(emptyPredicates(filled)).toEqual([]);
		expect(()=>K.compileClaim(filled)).not.toThrow();
	});

	test('排除资料有误的例:写进每条命题的 where,理由进说明;重复排除不重复记', ()=>{
		const c1 = withExcluded(fieldClaim(), 'c7', '出生时刻有两说');
		expect(c1.define['排除的例']).toEqual({ field: 'id', in: ['c7'] });
		expect(c1.statements[0].where).toEqual({ not: '排除的例' });
		expect(c1.description).toContain('c7');
		const c2 = withExcluded(c1, 'c9', '');
		expect(c2.define['排除的例'].in).toEqual(['c7', 'c9']);
		expect(c2.statements[0].where).toEqual({ not: '排除的例' });
		expect(withExcluded(c2, 'c9', '再来').description).toBe(c2.description);
		// 原来就有 where 的:与排除合成「且」
		const c3 = withExcluded(fieldClaim({ statements: [{ id: 's1', kind: 'association', feature: '前件', label: '结果', where: { field: 'gender', in: ['male', 'female'] } }] }), 'c1');
		expect(c3.statements[0].where.all).toHaveLength(2);
		// 排除后内核照样编得过,且真把那一例排掉
		const compiled = K.compileClaim(c2);
		const cases = fakeCases(10, 8, 10, 2);
		cases.forEach((c)=>K.prepareCase(compiled, c));
		const det = K.evaluateClaimDetailed(compiled, cases);
		const st = det.statements[0];
		const n = st.table.featureAndLabel + st.table.featureOnly + st.table.labelOnly + st.table.neither;
		expect(n).toBe(18);   // 20 例里排掉 c7、c9
	});
});

describe('只供看的两样', ()=>{
	test('森林图:全部一行 + 按出生年代分层合并 + 各组;前件在组里全有或全无的组标「没法比」', ()=>{
		const claim = fieldClaim();
		const compiled = K.compileClaim(claim);
		const cases = fakeCases(40, 32, 40, 8);
		cases.forEach((c)=>K.prepareCase(compiled, c));
		const f = forestFor(compiled, claim, cases).s1;
		expect(f[0].key).toBe('all');
		expect(f[0].rr).toBeCloseTo(4, 6);   // 32/40 ÷ 8/40
		expect(f[1].key).toBe('mh-decade');
		expect(f[0].lo).toBeLessThan(f[0].rr);
		expect(f[0].hi).toBeGreaterThan(f[0].rr);
		const aa = f.find((r)=>r.key === 'rodden-AA');
		expect(aa.estimable).toBe(false);
		expect(aa.reason).toBe('group');
		expect(f.find((r)=>r.key === 'pre1900').rr).toBeGreaterThan(1);
	});

	test('风险比与 Katz 区间(与通行统计软件对过的值);零格只在分子格为 0 时修正;两组都没结果 = 无法估计', ()=>{
		const a = riskRatio(17, 17, 10, 56);
		expect(a.rr).toBeCloseTo(3.30, 2);
		expect(a.lo).toBeCloseTo(1.701, 2);
		expect(a.hi).toBeCloseTo(6.401, 2);
		expect(a.corrected).toBe(false);
		const b = riskRatio(5, 0, 3, 10);   // 非事件格为 0:不修正
		expect(b.rr).toBeCloseTo(4.33, 2);
		expect(b.lo).toBeCloseTo(1.61, 1);
		expect(b.corrected).toBe(false);
		expect(riskRatio(0, 10, 4, 30).corrected).toBe(true);
		expect(riskRatio(0, 10, 0, 30)).toMatchObject({ estimable: false, reason: 'no-events' });
		expect(riskRatio(0, 0, 3, 30)).toMatchObject({ estimable: false, reason: 'group' });
	});

	test('分层合并:只有一层时等于那一层的风险比;层里只有一组的不计', ()=>{
		const one = mantelHaenszelRR([[17, 17, 10, 56]]);
		expect(one.rr).toBeCloseTo(riskRatio(17, 17, 10, 56).rr, 9);
		expect(one.lo).toBeLessThan(one.rr);
		const two = mantelHaenszelRR([[17, 17, 10, 56], [3, 0, 0, 0]]);
		expect(two.strata).toBe(1);
		expect(mantelHaenszelRR([]).estimable).toBe(false);
	});

	test('偶然时的分布:超几何的均值 = n1·m/n,分位在可能取值之内,概率和为 1', ()=>{
		const nd = hypergeometricNull(12, 28, 20, 140);
		expect(nd.mean).toBeCloseTo((40 * 32) / 200, 9);
		expect(nd.pmf.reduce((s, x)=>s + x.p, 0)).toBeCloseTo(1, 9);
		expect(nd.q025).toBeLessThanOrEqual(nd.mean);
		expect(nd.q975).toBeGreaterThanOrEqual(nd.mean);
		expect(nd.actual).toBe(12);
		expect(hypergeometricNull(0, 0, 3, 4)).toBe(null);
	});

	test('零反例的单侧 95% 上界(三定律)', ()=>{
		expect(zeroCountUpper95(1)).toBeCloseTo(0.95, 9);
		expect(zeroCountUpper95(100)).toBeCloseTo(0.0295, 3);
		expect(zeroCountUpper95(100)).toBeLessThan(3 / 100);
	});

	test('命例 → 起盘来源:时区 / 经纬度只认合法值', ()=>{
		expect(caseSource({ fields: { birth: '1900-01-01 12:00:00', zone: '+08:00', gpsLat: '39.9', gpsLon: '116.4', gender: 'male', name: '甲' } })).toEqual({ kind: 'natal', birth: '1900-01-01 12:00:00', zone: '+08:00', gpsLat: 39.9, gpsLon: 116.4, gender: 'male', name: '甲' });
		const s = caseSource({ fields: { birth: 'x', zone: 'Asia/Shanghai', gpsLat: '', gpsLon: null, gender: 'x' } });
		expect(s.zone).toBeUndefined();
		expect(s.gpsLat).toBeUndefined();
		expect(s.gender).toBe('unknown');
	});
});

describe('从典籍打开某一条', ()=>{
	test('先记下、打开时取一次;已打开时发事件', ()=>{
		const seen = [];
		const on = (e)=>seen.push(e.detail);
		window.addEventListener(VERIFY_OPEN_EVENT, on);
		const nav = jest.fn();
		expect(requestOpenClaim('v1', nav)).toBe(true);
		expect(nav).toHaveBeenCalledWith('verify');
		expect(seen).toEqual(['v1']);
		expect(takePendingVerifyOpen()).toBe('v1');
		expect(takePendingVerifyOpen()).toBe(null);
		expect(requestOpenClaim('', nav)).toBe(false);
		window.removeEventListener(VERIFY_OPEN_EVENT, on);
	});
});

describe('验证内核进软件界面的打包', ()=>{
	// 界面打包会把 a ** b 改写成 Math.pow(a, b),BigInt 进 Math.pow 抛「Cannot convert a BigInt value to a number」
	// (验证页命题会因此编不过)。内核一律用 bpow;这里按去掉注释与字串后的源码核一遍,再实跑一条用到大数次幂的检验。
	test('内核源码不用 ** 运算;精确检验照常', ()=>{
		const fs = require('fs');
		const path = require('path');
		const src = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'headless', 'verifyKernel.js'), 'utf8');
		const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, '""');
		expect(code.includes('**')).toBe(false);
		const claim = { title: 't', cases: { celebrities: {} }, define: { a: { field: 'x', eq: '1' }, b: { field: 'y', eq: '1' } }, statements: [{ id: 's1', kind: 'rate', feature: 'a', p0: '1/3', alpha: '0.05' }] };
		const compiled = K.compileClaim(claim);
		const cases = Array.from({ length: 40 }, (_, i)=>({ key: `k${i}`, fields: { x: i % 4 ? '1' : '0', y: '1' }, categories: [], events: [], results: {} }));
		cases.forEach((c)=>K.prepareCase(compiled, c));
		const det = K.evaluateClaimDetailed(compiled, cases);
		expect(det.statements[0].verdict).toBe('holds');   // 30/40 远高于 1/3
	});
});

describe('断语库:运行结果挂在跑的那一版上', ()=>{
	test('中途停下的不盖掉同一版已有的完整结果;没有完整结果时照存并保留「中途停下」', ()=>{
		const r = saveClaim({ claim: fieldClaim(), title: '甲' });
		const fp = claimFingerprint(fieldClaim());
		saveClaimRun(r.entry.id, { at: 1, mode: 'app', claimFp: fp, aborted: true, statements: [{ id: 's1', kind: 'association', verdict: 'holds' }] });
		expect(listClaims()[0].lastRun.aborted).toBe(true);
		saveClaimRun(r.entry.id, { at: 2, mode: 'app', claimFp: fp, statements: [{ id: 's1', kind: 'association', verdict: 'not_supported' }], hints: { s1: { sequentialStop: true } } });
		expect(listClaims()[0].lastRun.hints.s1.sequentialStop).toBe(true);
		const k = saveClaimRun(r.entry.id, { at: 3, mode: 'app', claimFp: fp, aborted: true, statements: [{ id: 's1', kind: 'association', verdict: 'holds' }] });
		expect(k.kept).toBe(true);
		expect(listClaims()[0].lastRun.at).toBe(2);
	});

	test('跑的时候命题改过:结果挂到留档里那一版;哪一版都对不上 = 不存', ()=>{
		const r = saveClaim({ claim: fieldClaim(), title: '甲' });
		const fpOld = lockClaim(r.entry.id).entry.locked.fp;
		saveClaim({ ...listClaims()[0], claim: fieldClaim({ title: '改过' }) });
		const s = saveClaimRun(r.entry.id, { at: 5, mode: 'app', claimFp: fpOld, statements: [{ id: 's1', kind: 'association', verdict: 'holds' }] });
		expect(s.toVersion).toBe(true);
		const c = listClaims()[0];
		expect(c.lastRun).toBe(null);
		expect(c.versions[0].lastRun.statements[0].verdict).toBe('holds');
		expect(saveClaimRun(r.entry.id, { at: 6, mode: 'certificate', claimFp: 'nope', statements: [] }).mismatch).toBe(true);
	});

	test('锁着但存储里命题被改过:留档标出「被改过」,另记实际指纹', ()=>{
		const r = saveClaim({ claim: fieldClaim(), title: '甲' });
		lockClaim(r.entry.id);
		const raw = JSON.parse(window.localStorage.getItem(VERIFY_CLAIMS_KEY));
		raw[0].claim = fieldClaim({ title: '被改过' });
		window.localStorage.setItem(VERIFY_CLAIMS_KEY, JSON.stringify(raw));
		const lk = lockClaim(r.entry.id).entry;
		expect(lk.versions[0].tampered).toBe(true);
		expect(lk.versions[0].claimFpActual).toBe(claimFingerprint(fieldClaim({ title: '被改过' })));
	});

	test('「看资料字段」值留空算没填', ()=>{
		const st = [{ id: 's1', kind: 'rate', feature: '前件', p0: '1/2' }];
		expect(emptyPredicates({ define: { 前件: { field: 'gender', eq: '' } }, statements: st })).toEqual(['前件']);
		expect(emptyPredicates({ define: { 前件: { field: 'gender', eq: 'male' } }, statements: st })).toEqual([]);
	});

	test('只查命题用到的判据:换成「占几成」后不再用的「结果」空着不拦;where 与判据互引的都算用到', ()=>{
		const define = { 前件: { field: 'gender', eq: 'male' }, 结果: { event: { type: '' } }, 排除的例: { field: 'id', in: [] }, 子: { field: 'rodden', eq: '' }, 合: { all: ['子'] } };
		expect(emptyPredicates({ define, statements: [{ id: 's1', kind: 'rate', feature: '前件', p0: '1/2' }] })).toEqual([]);
		expect(referencedPredicates({ define, statements: [{ id: 's1', kind: 'rate', feature: '前件', where: { not: '排除的例' } }] }).has('排除的例')).toBe(true);
		expect(emptyPredicates({ define, statements: [{ id: 's1', kind: 'rate', feature: '合', p0: '1/2' }] })).toEqual(['子']);
	});

	test('试跑(先试 60 人)与中途停下一样:不盖掉同一版已有的完整结果;试跑标记存得下', ()=>{
		const r = saveClaim({ claim: fieldClaim(), title: '甲' });
		const fp = claimFingerprint(fieldClaim());
		saveClaimRun(r.entry.id, { at: 1, mode: 'app', claimFp: fp, cases: 60, trial: true, statements: [{ id: 's1', kind: 'association', verdict: 'holds' }] });
		expect(listClaims()[0].lastRun.trial).toBe(true);
		saveClaimRun(r.entry.id, { at: 2, mode: 'app', claimFp: fp, cases: 300, statements: [{ id: 's1', kind: 'association', verdict: 'not_supported' }] });
		const k = saveClaimRun(r.entry.id, { at: 3, mode: 'app', claimFp: fp, cases: 60, trial: true, statements: [{ id: 's1', kind: 'association', verdict: 'holds' }] });
		expect(k.kept).toBe(true);
		expect(listClaims()[0].lastRun.at).toBe(2);
	});

	test('只改断语名(条目上的名字)不改命题指纹、不让已锁的结果作废', ()=>{
		const r = saveClaim({ claim: fieldClaim(), title: '甲' });
		lockClaim(r.entry.id);
		saveClaimRun(r.entry.id, { at: 1, mode: 'app', claimFp: claimFingerprint(fieldClaim()), statements: [{ id: 's1', kind: 'association', verdict: 'holds' }] });
		const c = listClaims()[0];
		saveClaim({ ...c, title: '改了名' });
		const c2 = listClaims()[0];
		expect(c2.title).toBe('改了名');
		expect(c2.versions).toHaveLength(0);
		expect(c2.locked).not.toBe(null);
		expect(c2.lastRun.at).toBe(1);
	});
});

describe('结论说法与事件类型中文名', ()=>{
	test('断语库 / 典籍段旁的说法按问法给:「是否全都」的支持只说「未见反例」', ()=>{
		const ent = (kind, verdict)=>({ lastRun: { statements: [{ kind, verdict }] } });
		expect(claimVerdictText(ent('implication', 'holds'))).toBe('未见反例');
		expect(claimVerdictText(ent('association', 'holds'))).toBe('显著支持');
		expect(claimVerdictText(ent('rate', 'not_supported'))).toBe('看不出关系');
		expect(claimVerdictText({})).toBe('还没跑');
		// 试跑 / 中途停下只看了一部分人:不当结论说(断语库与典籍段旁都写「不作结论」)
		expect(claimVerdictText({ lastRun: { trial: true, statements: [{ kind: 'association', verdict: 'holds' }] } })).toBe('未跑完 · 不作结论');
		expect(claimVerdictText({ lastRun: { aborted: true, statements: [{ kind: 'association', verdict: 'holds' }] } })).toBe('未跑完 · 不作结论');
		expect(claimVerdict({ lastRun: { trial: true, statements: [{ kind: 'association', verdict: 'holds' }] } })).toBe('partial');
	});

	test('名人库 142 种事件类型都有中文名;判据正则按匹配上的类型反查,不在句子里露英文', ()=>{
		expect(ALL_EVENT_TYPES).toHaveLength(142);
		ALL_EVENT_TYPES.forEach((t)=>{ expect(/[A-Za-z]/.test(t.label)).toBe(false); expect(new RegExp(t.value, 'i').test(t.en)).toBe(true); });
		expect(eventTypeLabel('War or Terrorism')).toBe('死于战争或恐怖袭击');
		expect(eventTypeLabel('Marriage')).toBe('结婚');
		expect(eventTypeLabel('Death of')).toMatch(/等 \d+ 种$/);
		expect(eventTypeLabel('Nonexistent kind')).toContain('名人库里没有这种事件');
	});
});
