// 「看几例」带命中句:看技法正文的判据判成「是」时,从正文里取出命中的那一句(起盘时取好,正文随后丢掉);
// all / any 把分支的命中句传上来,「不含」没有可指的句子;不进判定、不进指纹。
import * as K from '../../../headless/verifyKernel';
import { runClaimInApp } from '../verify/appRunner';
import { getCelebrityDb, queryRows } from '../astrodata/celebrityDb';
import { runTool } from '../aiTools/registry';
import { normRun } from '../verify/verifyStore';

jest.mock('../astrodata/celebrityDb', ()=>({ getCelebrityDb: jest.fn(async ()=>({})), queryRows: jest.fn(()=>[]) }));
jest.mock('../aiTools/registry', ()=>({ runTool: jest.fn() }));

const TEXT = ['[起盘信息]', '日主 甲木 生于酉月', '[格局]', '伤官见官,为祸百端:年干丁火伤官透出,月令酉金正官当令。', '财格不成', '[大运]', '大运 32 岁起'].join('\n');
const caseOf = (content, extra = {})=>({ key: 'c1', fields: { name: '甲' }, categories: [], events: [], results: { bazi: { ok: true, content, sections: [{ title: '起盘信息', text: '日主 甲木 生于酉月' }, { title: '格局', text: '伤官见官,为祸百端:年干丁火伤官透出,月令酉金正官当令。\n财格不成' }, { title: '大运', text: '大运 32 岁起' }] } }, ...extra });

describe('内核:命中句', ()=>{
	const claim = {
		define: {
			伤官见官: { technique: 'bazi', section: '格局', contains: ['伤官', '正官'] },
			正则: { technique: 'bazi', regex: '大运\\s*(\\d+)\\s*岁' },
			数值: { technique: 'bazi', number: { regex: '大运\\s*(\\d+)', op: '>=', value: 30 } },
			都要: { all: ['伤官见官', '正则'] },
			任一: { any: [{ technique: 'bazi', contains: '没有这几个字' }, '正则'] },
			不含: { not: { technique: 'bazi', contains: '食神' } },
		},
		statements: [{ id: 's1', kind: 'implication', if: '伤官见官', then: '正则' }],
	};
	test('🔴 判成「是」的取出命中那一行;prepareCase 之后丢掉正文照样读得到', ()=>{
		const compiled = K.compileClaim(claim);
		const c = caseOf(TEXT);
		K.prepareCase(compiled, c);
		c.results.bazi = { ok: true, truncated: false };   // 与软件里一样:判完丢正文
		const ex = Object.fromEntries(compiled.definitions.map((d)=>[d.name, d.pred.explain(c)]));
		expect(ex.伤官见官).toBe('伤官见官,为祸百端:年干丁火伤官透出,月令酉金正官当令。');   // 两个词同在一行:只给这一行
		expect(ex.正则).toBe('大运 32 岁起');
		expect(ex.数值).toBe('大运 32 岁起');
		expect(ex.都要).toBe('伤官见官,为祸百端:年干丁火伤官透出,月令酉金正官当令。 · 大运 32 岁起');
		expect(ex.任一).toBe('大运 32 岁起');
		expect(ex.不含).toBe('');                    // 「不含」判成是,也没有可指的句子
	});
	test('判成「否」的不给句子;太长的行以命中处为中心截一段、两头加「…」', ()=>{
		const compiled = K.compileClaim({ define: { 甲: { technique: 'bazi', contains: '辛金' }, 乙: { technique: 'bazi', contains: '关键字' } }, statements: [{ id: 's1', kind: 'implication', if: '甲', then: '乙' }] });
		const long = `${'前'.repeat(200)}关键字${'后'.repeat(200)}`;
		const c = caseOf(long);
		K.prepareCase(compiled, c);
		const by = Object.fromEntries(compiled.definitions.map((d)=>[d.name, d.pred.explain(c)]));
		const jia = by.甲; const yi = by.乙;
		expect(jia).toBe('');
		expect(yi.startsWith('…') && yi.endsWith('…')).toBe(true);
		expect(yi).toContain('关键字');
		expect(yi.length).toBeLessThanOrEqual(92);
	});
	test('行内连续空白(制表 / 全角空格 / 回车)并成一个空格;截断按码位,不把增补区的字劈成两半', ()=>{
		expect(K.lineExcerpt('前一行\n  日主\t\t甲木　　生于  酉月\r\n后一行', 6, 2)).toBe('日主 甲木 生于 酉月');
		// 增补区汉字(𠀀 = U+20000,两个 UTF-16 单元)铺满整行:截出来的每个码位都完整、按码位数不超过上限 + 两头的「…」
		const wide = `${'𠀀'.repeat(150)}关键字${'𠀀'.repeat(150)}`;
		const cut = K.lineExcerpt(wide, wide.indexOf('关键字'), 3);
		expect(cut).toContain('关键字');
		expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(cut)).toBe(false);
		expect(Array.from(cut).length).toBeLessThanOrEqual(92);
		// 命中处在规整之后的行里仍居中(前面一大片空白不把窗口推偏)
		const spaced = `${' \t'.repeat(100)}${'甲'.repeat(120)}关键字${'乙'.repeat(120)}`;
		expect(K.lineExcerpt(spaced, spaced.indexOf('关键字'), 3)).toContain('关键字');
	});
	test('两个词不在同一行:各取所在那一行(各自按码位截),用「 … 」连起来,码位完整', ()=>{
		const compiled = K.compileClaim({ define: { 两词: { technique: 'bazi', contains: ['甲词', '乙词'] } }, statements: [{ id: 's1', kind: 'implication', if: '两词', then: '两词' }] });
		const text = `${'𠀀'.repeat(80)}甲词${'𠀀'.repeat(80)}\n${'𠀀'.repeat(80)}乙词${'𠀀'.repeat(80)}`;
		const c = caseOf(text);
		K.prepareCase(compiled, c);
		const hit = compiled.definitions[0].pred.explain(c);
		const [a, b] = hit.split(' … ');
		expect([a.includes('甲词'), b.includes('乙词')]).toEqual([true, true]);
		[a, b].forEach((x)=>{ expect(x.startsWith('…') && x.endsWith('…')).toBe(true); expect(Array.from(x).length).toBeLessThanOrEqual(92); });
		expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(hit)).toBe(false);
	});
	test('prepareCase(…, { snippets: false }):不取命中句,判定一样', ()=>{
		const compiled = K.compileClaim(claim);
		const a = caseOf(TEXT); K.prepareCase(compiled, a);
		const b = caseOf(TEXT); K.prepareCase(compiled, b, { snippets: false });
		expect(b.leaf).toEqual(a.leaf);
		expect(b.leafSnip).toEqual([]);
		b.results.bazi = { ok: true, truncated: false };
		expect(compiled.definitions.map((d)=>d.pred.explain(b))).toEqual(compiled.definitions.map(()=>''));
	});
	test('不进判定与指纹:同一份命题,加没加命中句判定结果一模一样', ()=>{
		const compiled = K.compileClaim(claim);
		const c = caseOf(TEXT);
		K.prepareCase(compiled, c);
		expect(compiled.definitions.map((d)=>d.pred.test(c))).toEqual(compiled.definitions.map(()=>true));   // 这一例六个判据都判成「是」(「不含」= 正文里没有食神)
		// 取 / 不取命中句两种准备,判定结果(各命题的计数、检验值、裁决)逐字节相同 —— 命中句不进判定
		const plain = K.compileClaim(claim);
		const c2 = caseOf(TEXT);
		K.prepareCase(plain, c2, { snippets: false });
		expect(c2.leaf).toEqual(c.leaf);
		const many = (snip)=>[0, 1, 2, 3].map((i)=>{ const x = caseOf(i % 2 ? TEXT : TEXT.replace('伤官见官', '正官格'), { key: `c${i}` }); K.prepareCase(compiled, x, { snippets: snip }); x.results.bazi = { ok: true, truncated: false }; return x; });
		expect(K.fingerprint(K.evaluateClaim(compiled, many(false)))).toBe(K.fingerprint(K.evaluateClaim(compiled, many(true))));
	});
});

describe('软件里运行:「看几例」里判成「是」的人带命中句', ()=>{
	const people = (n)=>Array.from({ length: n }, (_, i)=>({ title: `T${i}`, cid: `c${i}`, name: `人${i}`, birth_chart: '1950-01-01 12:00:00', birth_year: 1950, has_time: 1, zone: '+08:00', gpsLat: 30, gpsLon: 120, pos: '', gender: 1, rodden: 'AA', wiki_summary: '', evt_json: '[]' }));
	beforeEach(()=>{
		queryRows.mockReset(); getCelebrityDb.mockClear();
		queryRows.mockImplementation((db, sql, params)=>(/^SELECT title/.test(sql) ? people(Math.min(4, params[params.length - 2])) : []));
		// 偶数号的人格局里有伤官见官
		runTool.mockImplementation(async (name, args)=>{
			const even = /人[02]/.test(JSON.stringify(args.source || {}));
			return { ok: true, data: { content: even ? TEXT : TEXT.replace('伤官见官,为祸百端:年干丁火伤官透出,月令酉金正官当令。', '食神生财'), truncated: false } };
		});
	});
	test('🔴 判成「是」的每人带命中句;判成「否」的没有;存进断语库时命中句留着(上限 200 字)', async ()=>{
		const run = await runClaimInApp({ title: 't', clock: { now: '2030-06-01 12:00', tz: 'Asia/Shanghai' }, cases: { celebrities: { rodden: ['AA'] }, limit: 4 }, define: { 伤官见官: { technique: 'bazi', section: '格局', contains: ['伤官', '正官'] } }, statements: [{ id: 's1', kind: 'rate', feature: '伤官见官', p0: '1/2', alternative: 'two-sided' }] }, { concurrency: 1 });
		const ex = run.defExamples.find((d)=>d.name === '伤官见官');
		expect(ex.yes.length).toBeGreaterThan(0);
		ex.yes.forEach((p)=>expect(p.hit).toBe('伤官见官,为祸百端:年干丁火伤官透出,月令酉金正官当令。'));
		ex.no.forEach((p)=>expect(p.hit).toBeUndefined());
		const kept = normRun(run).defExamples.find((d)=>d.name === '伤官见官');
		expect(kept.yes[0].hit).toBe(ex.yes[0].hit);
		// 存进库时按码位截 200,截了加「…」;增补区字不被劈开
		const clip = (hit)=>normRun({ ...run, defExamples: [{ name: 'x', yes: [{ key: 'k', name: 'n', hit }], no: [], unknown: [] }] }).defExamples[0].yes[0].hit;
		expect(clip('长'.repeat(500))).toBe(`${'长'.repeat(200)}…`);
		expect(clip('长'.repeat(200))).toBe('长'.repeat(200));
		const wide = clip('𠀀'.repeat(300));
		expect([Array.from(wide).length, wide.endsWith('…'), /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(wide)]).toEqual([201, true, false]);
	});
});
