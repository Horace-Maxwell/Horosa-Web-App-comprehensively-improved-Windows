// 典籍 · 人名 / 书名 / 术语标注:名录 → 认字表(别名取舍、繁简异体、读者词表优先、不要标的词)、最长匹配不重叠、
// 书名号整段认、每一节只标第一次;读者词表存取(同词一条、上限、坏数据剔除)。
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
	figureAliases, bookCoreTitle, entitySurfaces, buildEntityMatcher, findEntities, chapterEntities,
	listUserTerms, saveUserTerm, removeUserTerm, DIANJI_TERMS_KEY, DIANJI_TERMS_MAX,
} from '../dianjiEntities';
import { renderInline } from '../../components/dianji/reader/blocks';

const FIGS = [
	{ slug: 'jing-fang', name: '京房', alt_names: '李房；字君明', dynasty: '西汉', one_liner: '纳甲、八宫' },
	{ slug: 'liu-xiang', name: '刘向', alt_names: '字子政；本名更生', dynasty: '西汉', one_liner: '洪范五行传' },
	{ slug: 'dongfang', name: '东方朔', alt_names: 'None', dynasty: '西汉', one_liner: '射覆' },
	{ slug: 'yixing', name: '一行', alt_names: '张遂', dynasty: '唐', one_liner: '大衍历' },
];
const BOOKS = [
	{ id: 'kr3g0038', title: '三命指迷賦', dynasty: '宋', author: '' },
	{ id: 'kr3f0005', title: '(重修)革象新書', dynasty: '元' },
	{ id: 'yi', title: '易林' },
];
const TERMS = [{ name: '五星', slug: 'wu-xing', alt: '荧惑、岁星、太白', group: '天象', note: '五行星' }, { name: '六壬', slug: 'liu-ren', alt: 'None', group: '术数', note: '' }];
// 测试里的繁简:只认这几个
const V = { 东方朔: ['東方朔'], 刘向: ['劉向'], 荧惑: ['熒惑'], 岁星: ['歲星'] };
const variantsOf = (w)=>[w].concat(V[w] || []);

beforeEach(()=>{ window.localStorage.clear(); });

describe('名录 → 认字表', ()=>{
	test('别名:字与本名 / 改名一类都不取(「子云」这类字在古文里是常用词);None 当空', ()=>{
		expect(figureAliases('李房；字君明')).toEqual(['李房']);
		expect(figureAliases('字子政；本名更生')).toEqual([]);
		expect(figureAliases('李耳；老聃；伯阳')).toEqual(['李耳', '老聃', '伯阳']);
		expect(figureAliases('None')).toEqual([]);
		expect(bookCoreTitle('(重修)革象新書')).toBe('革象新書');
		expect(bookCoreTitle('太乙局（《古今圖書集成》輯錄本）')).toBe('太乙局');
	});

	test('繁简异体都认;两字书名不收;读者词表在前且同词以读者的为准;不要标的词不收', ()=>{
		const user = [{ id: 'u1', word: '京房', kind: 'term', note: '我的说法', updatedAt: 2 }, { id: 'u2', word: '太白', kind: 'mute', note: '', updatedAt: 1 }];
		const s = entitySurfaces({ figures: FIGS, terms: TERMS, books: BOOKS, user, variantsOf });
		const by = (w)=>s.find((x)=>x.surface === w);
		expect(by('東方朔').kind).toBe('person');
		expect(by('劉向').label).toBe('刘向');
		expect(by('京房').sub).toBe('我的词表');
		expect(by('京房').note).toBe('我的说法');
		expect(by('易林')).toBeUndefined();
		expect(by('革象新書').bookId).toBe('kr3f0005');
		expect(by('熒惑').label).toBe('五星');
		expect(by('太白')).toBeUndefined();
		expect(by('None')).toBeUndefined();
		expect(by('更生')).toBeUndefined();
		// 与常用词撞车的人名不自动标(别名照收)
		expect(by('一行')).toBeUndefined();
		expect(by('张遂').label).toBe('一行');
	});
});

describe('正文里认', ()=>{
	const m = buildEntityMatcher(entitySurfaces({ figures: FIGS, terms: TERMS, books: BOOKS, variantsOf }));
	test('最长匹配、不重叠;书名号整段认(书库里没有的也认成书名)', ()=>{
		const t = '劉向言熒惑守心,東方朔射覆;《三命指迷賦》云,《焦氏易林》曰。';
		const r = findEntities(t, m, BOOKS);
		expect(r.map((x)=>t.slice(x.start, x.end))).toEqual(['劉向', '熒惑', '東方朔', '《三命指迷賦》', '《焦氏易林》']);
		expect(r[3].ent.bookId).toBe('kr3g0038');
		expect(r[4].ent.sub).toBe('书库里没有这本');
		expect(findEntities('', m, BOOKS)).toEqual([]);
	});

	test('每一节只标第一次;遇到篇名重新算', ()=>{
		const texts = ['劉向曰', '劉向又曰,京房', '論二', '劉向'];
		const heads = [false, false, true, false];
		const r = chapterEntities(texts, heads, m, BOOKS);
		expect(r[0]).toHaveLength(1);
		expect(r[1].map((x)=>x.ent.label)).toEqual(['京房']);
		expect(r[2]).toEqual([]);
		expect(r[3]).toHaveLength(1);
	});

	test('画出来:虚线标注不改字,与划线、检索高亮叠得起来', ()=>{
		const t = '劉向言熒惑';
		const ents = findEntities(t, m, BOOKS).map((x)=>({ start: x.start, end: x.end, kind: x.ent.kind, key: `0:${x.start}`, label: x.ent.label }));
		const html = renderToStaticMarkup(<p>{renderInline(t, { entities: ents, highlights: [{ id: 'h1', start: 0, end: 3, color: 'yellow' }], queries: ['言'], onEntity: ()=>{} }).nodes}</p>);
		expect(html.replace(/<[^>]+>/g, '')).toBe(t);
		expect((html.match(/dianji-ent /g) || []).length).toBe(2);
		expect(html).toContain('data-ent="0:0"');
		expect(html).toContain('dianji-hl');
		expect(html).toContain('<mark');
	});
});

describe('读者词表', ()=>{
	test('同一个词只留一条;太短的不收;删除', ()=>{
		const a = saveUserTerm({ word: '天乙貴人', kind: 'term', note: '一' });
		expect(a.ok).toBe(true);
		const b = saveUserTerm({ word: '天乙貴人', kind: 'mute' });
		expect(b.entry.id).toBe(a.entry.id);
		expect(listUserTerms()).toHaveLength(1);
		expect(listUserTerms()[0].kind).toBe('mute');
		expect(saveUserTerm({ word: '天' }).ok).toBe(false);
		expect(removeUserTerm(a.entry.id).ok).toBe(true);
		expect(listUserTerms()).toEqual([]);
	});

	test('坏数据剔除;满了不收新的', ()=>{
		window.localStorage.setItem(DIANJI_TERMS_KEY, JSON.stringify([null, { id: 'x', word: '甲' }, { id: 'ok', word: '甲乙', kind: 'weird' }]));
		expect(listUserTerms().map((x)=>[x.id, x.kind])).toEqual([['ok', 'term']]);
		window.localStorage.setItem(DIANJI_TERMS_KEY, JSON.stringify(Array.from({ length: DIANJI_TERMS_MAX }, (_, i)=>({ id: `t${i}`, word: `詞${i}號`, kind: 'term', updatedAt: i }))));
		const r = saveUserTerm({ word: '新詞語', kind: 'term' });
		expect(r.ok).toBe(false);
		expect(r.full).toBe(true);
	});
});

describe('实体边界与停标', ()=>{
	test('实体不跨正文与夹注的分界;《…》书名也听「不要标」', ()=>{
		const figs = [{ slug: 'xu', name: '徐子平', alt_names: '子平' }];
		const user = [{ id: 'm', word: '焦氏易林', kind: 'mute', updatedAt: 1 }];
		const m = buildEntityMatcher(entitySurfaces({ figures: figs, books: BOOKS, user, variantsOf }), new Set(['焦氏易林']));
		// 「論子⦅平聲⦆」:sourceText 是「論子平聲」,正文 / 夹注分界在 2
		expect(findEntities('論子平聲', m, BOOKS, [2])).toEqual([]);
		expect(findEntities('論子平', m, BOOKS, [])).toHaveLength(1);
		expect(findEntities('《焦氏易林》曰', m, BOOKS)).toEqual([]);
	});

	test('词表同一个词只认最新那一条(恢复合并后两台机器的同词不会两条都生效)', ()=>{
		window.localStorage.setItem(DIANJI_TERMS_KEY, JSON.stringify([{ id: 'a', word: '天乙貴人', kind: 'term', note: '旧', updatedAt: 1 }, { id: 'b', word: '天乙貴人', kind: 'mute', updatedAt: 2 }]));
		const list = listUserTerms();
		expect(list).toHaveLength(1);
		expect(list[0].kind).toBe('mute');
	});
});
