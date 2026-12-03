// 典籍「接着读」:最近读过一本书一条,记到卷里第几段(影印本记第几页);重开同一卷落回原处
import { touchDianjiRecent, listDianjiRecent, recentPositionOf, DIANJI_RECENT_KEY } from '../dianjiState';

beforeEach(()=>window.localStorage.clear());

test('记段号:同一卷只给卷(打开时)不冲掉原来的段号;换卷从头记', ()=>{
	touchDianjiRecent({ book: 'b1', title: '书', chapter: 2, chapterTitle: '卷三', paragraph: 17 });
	expect(recentPositionOf('b1', false, 2)).toEqual({ paragraph: 17, scanPage: null, frac: 0, head: '' });
	touchDianjiRecent({ book: 'b1', title: '书', chapter: 2, chapterTitle: '卷三' });   // 重开同一卷
	expect(recentPositionOf('b1', false, 2).paragraph).toBe(17);
	touchDianjiRecent({ book: 'b1', title: '书', chapter: 3, chapterTitle: '卷四' });   // 换卷
	expect(recentPositionOf('b1', false, 3)).toEqual({ paragraph: null, scanPage: null, frac: 0, head: '' });
	expect(recentPositionOf('b1', false, 2)).toBe(null);   // 一本书只记一处(最后读的那卷)
	expect(listDianjiRecent().length).toBe(1);
});

test('影印本记页码;自己的藏书与内置书同名不串', ()=>{
	touchDianjiRecent({ book: 'x', title: '影', chapter: 0, scanPage: 5 });
	touchDianjiRecent({ book: 'x', mine: true, title: '我的', chapter: 1, paragraph: 3 });
	expect(recentPositionOf('x', false, 0)).toEqual({ paragraph: null, scanPage: 5, frac: 0, head: '' });
	expect(recentPositionOf('x', true, 1)).toEqual({ paragraph: 3, scanPage: null, frac: 0, head: '' });
	expect(recentPositionOf('x', true, 0)).toBe(null);
});

test('旧格式 / 写坏的值:读得出、坏字段丢掉不报错', ()=>{
	window.localStorage.setItem(DIANJI_RECENT_KEY, JSON.stringify([
		{ book: 'old', title: '旧', chapter: 1, ts: 5 },
		{ book: 'bad', chapter: 0, paragraph: -3, scanPage: 0, ts: 4 },
		{ book: 'bad2', chapter: 0, paragraph: '12', scanPage: 2.5, ts: 3 },
		'garbage', null,
	]));
	expect(recentPositionOf('old', false, 1)).toEqual({ paragraph: null, scanPage: null, frac: 0, head: '' });
	const bad = listDianjiRecent().find((x)=>x.book === 'bad');
	expect('paragraph' in bad || 'scanPage' in bad).toBe(false);
	const bad2 = listDianjiRecent().find((x)=>x.book === 'bad2');
	expect('paragraph' in bad2 || 'scanPage' in bad2).toBe(false);
	expect(listDianjiRecent().map((x)=>x.book)).toEqual(['old', 'bad', 'bad2']);
});

test('记段里读到哪儿(0–1):同一卷重开不冲掉;越界 / 非数丢掉', ()=>{
	touchDianjiRecent({ book: 'f', title: '书', chapter: 1, paragraph: 4, frac: 0.6, head: '' });
	touchDianjiRecent({ book: 'f', title: '书', chapter: 1 });
	expect(recentPositionOf('f', false, 1)).toEqual({ paragraph: 4, scanPage: null, frac: 0.6, head: '' });
	touchDianjiRecent({ book: 'g', title: '书', chapter: 0, paragraph: 1, frac: 1.5 });
	expect(recentPositionOf('g', false, 0).frac).toBe(0);
});
