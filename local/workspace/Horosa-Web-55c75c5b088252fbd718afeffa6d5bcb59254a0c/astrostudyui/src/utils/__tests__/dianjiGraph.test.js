// 典籍检索页的关系图谱:同段词怎么数、线上的字怎么取、怎么摆(纯函数)
import { sameAsQuery, sharedClause, cooccurringEntities, sourceBooks, radialLayout, labelWidth, shortWord, graphHeight, entityCap, GRAPH_CLAUSE_MAX, GRAPH_ENTITY_MAX, NODE_WORD_MAX, SOURCE_WORD_MAX } from '../dianjiGraph';
import { buildEntityMatcher } from '../dianjiEntities';
import { withSelected, earliestEra } from '../../components/dianji/search/DianJiSearchCharts';
import { ensureNeutralMatcher } from '../scriptNeutralMatch';

// 简繁互认要转换器(典籍页打开时就载入;这里先载好)
beforeAll(async ()=>{ await ensureNeutralMatcher(); });

const ent = (kind, id, label, surface)=>({ kind, id, label, sub: '', note: '', surface: surface || label });
const matcherOf = (list)=>buildEntityMatcher(list, new Set());

describe('同段词', ()=>{
	test('与检索词同一个词、互相包含、简繁另一写法的,不当成另一个节点', ()=>{
		expect(sameAsQuery('羊刃', ['羊刃'])).toBe(true);
		expect(sameAsQuery('天乙貴人', ['天乙'])).toBe(true);
		expect(sameAsQuery('天乙', ['天乙贵人'])).toBe(true);
		expect(sameAsQuery('陽刃', ['阳刃'])).toBe(true);
		expect(sameAsQuery('飛刃', ['羊刃', '陽刃'])).toBe(false);
		expect(sameAsQuery('', ['羊刃'])).toBe(false);
	});
	test('线上的字:同一小句(逗号句号之间)里两个都写到的最短那句;超过上限或不在一句里就不写;书名号里的不拆', ()=>{
		expect(sharedClause('羊刃重重必克妻,飛刃相沖。論陽刃與飛刃', ['羊刃', '陽刃'], '飛刃')).toBe('論陽刃與飛刃');
		expect(sharedClause('羊刃重重,飛刃相沖', ['羊刃'], '飛刃')).toBe('');
		expect(sharedClause('羊刃與飛刃又與七殺又與正官相見而凶', ['羊刃'], '飛刃')).toBe('');   // 超过 GRAPH_CLAUSE_MAX
		expect(Array.from('《三命通會》論羊刃').length).toBeLessThanOrEqual(GRAPH_CLAUSE_MAX);
		expect(sharedClause('《三命通會》論羊刃', ['羊刃'], '《三命通會》')).toBe('《三命通會》論羊刃');
		// 检索词简体、原文繁体也认
		expect(sharedClause('論陽刃與飛刃', ['阳刃'], '飛刃')).toBe('論陽刃與飛刃');
	});
	test('按同段的段数排,一段里同一个词只数一次;同段过两段以上的够四个时,只同段过一次的不要', ()=>{
		const m = matcherOf([ent('term', 't1', '飛刃'), ent('person', 'p1', '萬民英'), ent('term', 't2', '七殺'), ent('term', 't3', '正官'), ent('term', 't4', '偏財'), ent('term', 't5', '食神')]);
		const P = (i, text, bookId = 'b1')=>({ bookId, chapter: 0, chapterTitle: '卷一', paragraph: i, text });
		const few = cooccurringEntities([P(0, '羊刃飛刃飛刃'), P(1, '羊刃飛刃萬民英', 'b2')], { matcher: m, books: [], queries: ['羊刃'] });
		expect(few.map((n)=>[n.word, n.paras, n.bookCount])).toEqual([['飛刃', 2, 2], ['萬民英', 1, 1]]);
		expect(few[0].at).toEqual({ bookId: 'b1', chapter: 0, chapterTitle: '卷一', paragraph: 0, no: null, kind: '', head: '' });
		// 出处带显示段号、块类与篇名(卡上照阅读器的叫法写「第 N 段」/「篇名」)
		const withNo = cooccurringEntities([{ ...P(0, '羊刃飛刃'), no: 3, kind: 'p', head: '論羊刃' }], { matcher: m, books: [], queries: ['羊刃'] });
		expect(withNo[0].at).toMatchObject({ no: 3, kind: 'p', head: '論羊刃' });
		const many = cooccurringEntities([P(0, '羊刃七殺正官偏財食神'), P(1, '羊刃七殺正官偏財食神'), P(2, '羊刃飛刃')], { matcher: m, books: [], queries: ['羊刃'] });
		expect(many.map((n)=>n.word).sort()).toEqual(['七殺', '偏財', '正官', '食神']);
		// 至多 GRAPH_ENTITY_MAX 个
		const lots = Array.from({ length: 14 }, (_, i)=>ent('term', `x${i}`, `詞${String.fromCharCode(0x4e00 + i)}`));
		const text = `羊刃${lots.map((x)=>x.label).join('')}`;
		expect(cooccurringEntities([P(0, text), P(1, text)], { matcher: matcherOf(lots), books: [], queries: ['羊刃'] })).toHaveLength(GRAPH_ENTITY_MAX);
		// 名录还没载入 / 没有原文:空
		expect(cooccurringEntities(null, { matcher: m, queries: ['羊刃'] })).toEqual([]);
	});
	test('「同段还要有」的词不当节点,也不当线上那句话的中心:线上只写与检索词同一小句的', ()=>{
		const m = matcherOf([ent('term', 't1', '飛刃'), ent('term', 't2', '七殺')]);
		const P = (i, text)=>({ bookId: 'b', chapter: 0, paragraph: i, text });
		const got = cooccurringEntities([P(0, '羊刃重重,飛刃逢七殺'), P(1, '羊刃見七殺,飛刃')], { matcher: m, books: [], queries: ['羊刃', '飛刃'], clauseQueries: ['羊刃'] });
		expect(got.map((n)=>n.word)).toEqual(['七殺']);
		expect(got[0].clause).toBe('羊刃見七殺');
		const only = cooccurringEntities([P(0, '羊刃重重,飛刃逢七殺')], { matcher: m, books: [], queries: ['羊刃', '飛刃'], clauseQueries: ['羊刃'] });
		expect(only[0].clause).toBe('');
	});
	test('同一个词有几种写法:节点上写出现最多的那种', ()=>{
		const t = { kind: 'term', id: 't1', label: '飛刃', sub: '', note: '' };
		const m = matcherOf([{ ...t, surface: '飛刃' }, { ...t, surface: '飞刃' }]);
		const P = (i, text)=>({ bookId: 'b', chapter: 0, paragraph: i, text });
		const got = cooccurringEntities([P(0, '羊刃飞刃'), P(1, '羊刃飞刃'), P(2, '羊刃飛刃')], { matcher: m, books: [], queries: ['羊刃'] });
		expect(got[0]).toMatchObject({ word: '飞刃', paras: 3 });
		expect(got[0].ent.surface).toBe('飞刃');
	});
	test('出自的书:分面里段数最多的前几本', ()=>{
		expect(sourceBooks([{ id: 'a', title: '甲', count: 9 }, { id: 'b', title: '乙', count: 3 }], 1)).toEqual([{ id: 'src:a', kind: 'source', bookId: 'a', word: '甲', paras: 9 }]);
		expect(sourceBooks(null)).toEqual([]);
	});
});

describe('摆位', ()=>{
	const E = (i, paras, clause = '')=>({ id: `e${i}`, kind: 'term', word: `詞${i}`, paras, clause });
	const inside = (g)=>g.nodes.every((n)=>n.x - n.r >= 0 && n.x + n.r <= g.w && n.y - n.r >= 0 && n.y + n.r <= g.h);
	test('同段词在上方一圈、最常一起出现的在正上;出自的书在下方;节点都在画布里', ()=>{
		const ents = [E(0, 9), E(1, 5), E(2, 3), E(3, 2)];
		const srcs = sourceBooks([{ id: 'a', title: '三命通會', count: 30 }, { id: 'b', title: '淵海子平', count: 10 }]);
		const g = radialLayout(ents, srcs, { w: 360, h: 340, centerWord: '羊刃' });
		const n0 = g.nodes.find((n)=>n.id === 'e0');
		expect(n0.y).toBeLessThan(g.center.y);
		expect(Math.abs(n0.x - g.center.x)).toBeLessThan(g.w * 0.25);
		g.nodes.filter((n)=>n.kind === 'source').forEach((n)=>expect(n.y).toBeGreaterThan(g.center.y));
		g.nodes.filter((n)=>n.kind !== 'source').forEach((n)=>expect(n.y).toBeLessThan(g.center.y + 1));
		expect(inside(g)).toBe(true);
		// 段数多的节点大、书线粗
		expect(n0.r).toBeGreaterThan(g.nodes.find((n)=>n.id === 'e3').r);
		expect(g.edges.find((e)=>e.id === 'src:a').width).toBeGreaterThan(g.edges.find((e)=>e.id === 'src:b').width);
	});
	test('线上的字:放得下就写、互不相压、不压节点、不出画布;放不下就不写(卡里照样有)', ()=>{
		const ents = Array.from({ length: 8 }, (_, i)=>E(i, 8 - i, `原文第${i}句很長`));
		const g = radialLayout(ents, sourceBooks([{ id: 'a', title: '甲書', count: 3 }]), { w: 360, h: 340, centerWord: '羊刃' });
		const fs = 11;
		const boxes = g.edges.filter((e)=>e.label).map((e)=>({ x: e.lx - e.lw / 2, y: e.ly - (fs + 6) / 2, w: e.lw, h: fs + 6 }));
		expect(boxes.length).toBeGreaterThan(0);
		const ov = (a, b)=>a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
		boxes.forEach((b, i)=>{
			expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= g.w && b.y + b.h <= g.h).toBe(true);
			boxes.forEach((c, k)=>{ if(k !== i){ expect(ov(b, c)).toBe(false); } });
			g.nodes.forEach((n)=>expect(ov(b, { x: n.x - n.r, y: n.y - n.r, w: n.r * 2, h: n.r * 2 })).toBe(false));
			expect(ov(b, { x: g.center.x - g.center.r, y: g.center.y - g.center.r, w: g.center.r * 2, h: g.center.r * 2 })).toBe(false);
		});
		// 短斜线上的长字:中点压到节点时沿线挪着找空,找得到就写
		const one = radialLayout([E(0, 2, '論陽刃與飛刃'), E(1, 1)], [], { w: 360, h: 342, centerWord: '羊刃' });
		expect(one.edges.find((e)=>e.id === 'e0').label).toBe('論陽刃與飛刃');
	});
	test('没有出自的书:同段词排满一整圈', ()=>{
		const g = radialLayout([E(0, 3), E(1, 3), E(2, 3), E(3, 3)], [], { w: 360, h: 360, centerWord: '羊刃' });
		expect(g.nodes.some((n)=>n.y > g.center.y + 10)).toBe(true);
		expect(inside(g)).toBe(true);
	});
	test('节点名:过长截断加「…」;书名先去掉末尾括号里的附注', ()=>{
		expect(shortWord('天乙貴人', NODE_WORD_MAX)).toBe('天乙貴人');
		expect(shortWord('子平真詮評註本', NODE_WORD_MAX)).toBe('子平真詮…');
		expect(shortWord('管氏地理指蒙（附青烏先生葬經）', SOURCE_WORD_MAX, { dropNote: true })).toBe('管氏地理指蒙');
		expect(shortWord('御定星曆考原(四庫本)', SOURCE_WORD_MAX, { dropNote: true })).toBe('御定星曆考原');
		expect(shortWord('（只有附注）', 6, { dropNote: true })).toBe('（只有附注）');
	});
	test('🔴 节点名互不相压:各种栏宽下,名字不压别的名字、别的节点、中心,也不出画布(真书名长短)', ()=>{
		const names = ['七殺', '天乙貴人', '萬民英', '正官', '子平真詮評註本', '傷官見官', '劉基', '食神制殺格', '偏財', '三命通會'];
		const books = ['三命通會', '星學大成', '神峰通考', '管氏地理指蒙（附青烏先生葬經）'];
		const ents = names.map((x, i)=>({ id: `e${i}`, kind: i % 3 ? 'term' : 'person', word: x, paras: 20 - i * 2, clause: i % 2 ? '' : `論羊刃與${x}` }));
		const srcs = sourceBooks(books.map((t, i)=>({ id: `b${i}`, title: t, count: 200 - i * 40 })));
		const fs = 11;
		const ov = (a, b)=>a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
		for(let w = 280; w <= 440; w += 8){
			const h = graphHeight(w);
			[[ents, srcs], [ents.slice(0, 6), srcs.slice(0, 2)], [ents, []]].forEach(([es, ss])=>{
				const g = radialLayout(es, ss, { w, h, fs, centerWord: '羊刃', centerSub: '586 段 · 82 本' });
				const subW = labelWidth('586 段 · 82 本', fs);
				const cbox = { x: g.center.x - Math.max(g.center.r, subW / 2), y: g.center.y - g.center.r, w: Math.max(g.center.r * 2, subW), h: g.center.r * 2 + fs * 2.6 };
				g.nodes.forEach((n, i)=>{
					const b = n.lbox;
					expect(b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h).toBe(true);
					expect(ov(b, cbox)).toBe(false);
					g.nodes.forEach((o, k)=>{
						if(k === i){ return; }
						expect(ov(b, o.lbox)).toBe(false);
						expect(ov(b, { x: o.x - o.r, y: o.y - o.r, w: o.r * 2, h: o.r * 2 })).toBe(false);
					});
					expect(Array.from(n.label).length).toBeLessThanOrEqual(n.kind === 'source' ? SOURCE_WORD_MAX : NODE_WORD_MAX);
				});
			});
		}
	});
	test('栏窄时同段词少画几个(至少 6 个);画布至少 340 高', ()=>{
		expect(entityCap(280)).toBe(7);
		expect(entityCap(400)).toBe(GRAPH_ENTITY_MAX);
		expect(entityCap(100)).toBe(6);
		expect(graphHeight(280)).toBe(340);
		expect(graphHeight(600)).toBe(460);
		const ents = Array.from({ length: 10 }, (_, i)=>({ id: `e${i}`, kind: 'term', word: `詞${i}`, paras: 12 - i, clause: '' }));
		expect(radialLayout(ents, [], { w: 280, h: 340 }).nodes).toHaveLength(7);
	});
	test('角度上相邻的同段词一里一外(不按热度名次的奇偶 —— 那样会整半圈一样远)', ()=>{
		const ents = Array.from({ length: 8 }, (_, i)=>({ id: `e${i}`, kind: 'term', word: `詞${i}`, paras: 9 - i, clause: '' }));
		const g = radialLayout(ents, sourceBooks([{ id: 'a', title: '甲書', count: 3 }]), { w: 360, h: 342, centerWord: '羊刃' });
		const ring = g.nodes.filter((n)=>n.kind !== 'source').map((n)=>({ ang: Math.atan2(n.y - g.center.y, n.x - g.center.x), d: Math.hypot(n.x - g.center.x, n.y - g.center.y) }))
			.sort((a, b)=>((a.ang < -Math.PI / 2 ? a.ang + 2 * Math.PI : a.ang) - (b.ang < -Math.PI / 2 ? b.ang + 2 * Math.PI : b.ang)));
		for(let i = 1; i < ring.length; i += 1){ expect(Math.abs(ring[i].d - ring[i - 1].d)).toBeGreaterThan(5); }
	});
	test('检索词较长:菱形里只写前三字加「…」(全文在读屏名与标题里),字落在菱形里', ()=>{
		const fs = 11;
		const g = radialLayout([], [], { w: 360, h: 342, fs, centerWord: '身弱不能任財' });
		expect(g.center.text).toBe('身弱不…');
		[['羊'], ['羊刃'], ['三奇貴'], ['天乙貴人'], ['身弱不能任財']].forEach(([q])=>{
			const c = radialLayout([], [], { w: 360, h: 342, fs, centerWord: q }).center;
			// 字的半高处菱形的宽 ≥ 字宽(汉字一个字号)
			expect(Array.from(c.text).length * c.fs).toBeLessThanOrEqual(2 * (c.r - c.fs / 2));
		});
	});
	test('字宽:汉字一个字号、拉丁字母半个', ()=>{
		expect(labelWidth('羊刃', 10)).toBe(28);
		expect(labelWidth('ab', 10)).toBe(20);
	});
});

describe('分布即筛选', ()=>{
	test('勾着却不在这次结果里的项补上(数 0),好取消', ()=>{
		expect(withSelected([{ key: 'a', label: 'A', count: 3 }], ['a', 'b'], (k)=>`名${k}`)).toEqual([{ key: 'a', label: 'A', count: 3 }, { key: 'b', label: '名b', count: 0 }]);
	});
	test('最早见于:按时代先后取第一个有段的,年代待考不算', ()=>{
		expect(earliestEra([{ name: '清', count: 3 }, { name: '宋辽金元', count: 1 }, { name: '年代待考', count: 9 }])).toBe('宋辽金元');
		expect(earliestEra([{ name: '年代待考', count: 9 }])).toBe('');
		expect(earliestEra([{ name: '明', count: 0 }])).toBe('');
	});
});
