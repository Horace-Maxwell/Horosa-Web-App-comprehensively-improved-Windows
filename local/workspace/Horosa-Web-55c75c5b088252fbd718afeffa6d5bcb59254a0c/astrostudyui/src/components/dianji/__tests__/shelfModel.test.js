// 书阁的纯计算:作者行、原地筛与命中处、书目表排序、句读短说法、长地址断行点
import { byLine, dynastyShort, matchesTitleQuery, splitTitleHit, sortShelfBooks, readingShort, urlSegments, completenessTone, hiddenTableCols } from '../shelf/shelfModel';

const B = [
	{ id: 'a', title: '滴天髓', author: '舊題京圖撰', dynasty: '明清傳本;具体刊刻年代待据扉页和版心核验', completeness: 'complete', charCount: 16000, chapterCount: 2 },
	{ id: 'b', title: '三命通會', author: '萬民英', dynasty: '明', completeness: 'partial', charCount: 510000, chapterCount: 12 },
	{ id: 'c', title: '卜筮全書', author: '', dynasty: '', completeness: 'scan-only', layout: 'scan', scanPages: 752, chapterCount: 9 },
	{ id: 'd', title: '卜筮正宗', author: '王洪緒', dynasty: '清', completeness: 'fragment', charCount: 3000, chapterCount: 1 },
];
const ids = (list)=>list.map((b)=>b.id);

describe('作者行', ()=>{
	test('朝代带一整句考订的:卡上只写分号前半句,来历里写全', ()=>{
		expect(dynastyShort(B[0].dynasty)).toBe('明清傳本');
		expect(byLine(B[0])).toBe('明清傳本 · 舊題京圖撰');
		expect(byLine(B[0], true)).toBe(`${B[0].dynasty} · 舊題京圖撰`);
		expect(byLine(B[2])).toBe('佚名');
	});
});

describe('原地筛与命中处', ()=>{
	test('书名、作者都认;空词不筛', ()=>{
		expect(matchesTitleQuery(B[1], '三命')).toBe(true);
		expect(matchesTitleQuery(B[1], '萬民')).toBe(true);
		expect(matchesTitleQuery(B[1], '滴天')).toBe(false);
		expect(matchesTitleQuery(B[1], '  ')).toBe(true);
		expect(matchesTitleQuery(B[1], '通會萬')).toBe(false);   // 书名与作者之间不连成一串
	});
	test('命中处切成三段;找不到 / 空词整段原样;扩展区汉字按字算', ()=>{
		expect(splitTitleHit('三命通會', '通會')).toEqual([{ text: '三命', hit: false }, { text: '通會', hit: true }]);
		expect(splitTitleHit('三命通會', '滴')).toEqual([{ text: '三命通會', hit: false }]);
		expect(splitTitleHit('三命通會', '')).toEqual([{ text: '三命通會', hit: false }]);
		expect(splitTitleHit('\u{20000}命理', '命')).toEqual([{ text: '\u{20000}', hit: false }, { text: '命', hit: true }, { text: '理', hit: false }]);
	});
});

describe('书目表排序', ()=>{
	test('书库次序 = 原样;倒序反过来', ()=>{
		expect(ids(sortShelfBooks(B, 'cat', 'asc'))).toEqual(['a', 'b', 'c', 'd']);
		expect(ids(sortShelfBooks(B, 'cat', 'desc'))).toEqual(['d', 'c', 'b', 'a']);
	});
	test('🔴 字数:影印本没有字数,顺序倒序都排在最后', ()=>{
		expect(ids(sortShelfBooks(B, 'chars', 'asc'))).toEqual(['d', 'a', 'b', 'c']);
		expect(ids(sortShelfBooks(B, 'chars', 'desc'))).toEqual(['b', 'a', 'd', 'c']);
	});
	test('卷数 / 完整程度 / 作者(拼音,佚名照「佚」排);不认识的键按书库次序', ()=>{
		expect(ids(sortShelfBooks(B, 'vol', 'desc'))).toEqual(['b', 'c', 'a', 'd']);
		expect(ids(sortShelfBooks(B, 'comp', 'asc'))).toEqual(['a', 'b', 'd', 'c']);
		expect(ids(sortShelfBooks(B, 'author', 'asc'))).toEqual(['a', 'b', 'd', 'c']);
		expect(ids(sortShelfBooks(B, 'nope', 'asc'))).toEqual(['a', 'b', 'c', 'd']);
		expect(sortShelfBooks(B, 'title', 'asc')).not.toBe(B);   // 不改原数组
	});
});

describe('来历抽屉', ()=>{
	test('句读短说法与提醒级别;没登记的按要留意', ()=>{
		expect(readingShort('source-punctuation-reflowed')).toEqual({ label: '来源自带', tone: 'good' });
		expect(readingShort('machine-punctuated-initial')).toEqual({ label: '机器初步', tone: 'warn' });
		expect(readingShort('scan-only')).toEqual({ label: '无文字', tone: 'info' });
		expect(readingShort('')).toEqual({ label: '未登记', tone: 'warn' });
		expect(completenessTone('partial')).toBe('warn');
		expect(completenessTone('???')).toBe('info');
	});
	test('🔴 长地址只在「/」后断行;短段整段不拆,过长的段才允许逐字断', ()=>{
		const segs = urlSegments('https://example.org/wiki/卜筮全書/abcdefghijklmnopqrstuvwxyz0123');
		expect(segs.map((s)=>s.text).join('')).toBe('https://example.org/wiki/卜筮全書/abcdefghijklmnopqrstuvwxyz0123');
		expect(segs.map((s)=>s.keep)).toEqual([true, true, true, true, true, false]);
		expect(urlSegments('')).toEqual([{ text: '', keep: true }]);
	});
});

test('书目表窄了收列:先收门类 / 卷数,再窄只留书名与作者;正按哪一列排那一列不收(门类除外:组名已写明)', ()=>{
	expect(hiddenTableCols('', 'chars')).toEqual([]);
	expect(hiddenTableCols('tight', 'cat')).toEqual(['cat', 'vol']);
	expect(hiddenTableCols('tight', 'vol')).toEqual(['cat']);
	expect(hiddenTableCols('tighter', 'chars')).toEqual(['cat', 'vol', 'comp']);
	expect(hiddenTableCols('tighter', 'comp')).toEqual(['cat', 'vol', 'chars']);
	expect(hiddenTableCols('tighter', 'title')).toEqual(['cat', 'vol', 'comp', 'chars']);
});
