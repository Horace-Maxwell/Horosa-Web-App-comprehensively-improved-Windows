// 书阁(书架)的纯计算:题签拆括注、卡上的作者行、书名 / 作者原地筛与命中处、书目表排序、可靠性小表的句读短说法、长地址断行点。
// 不碰界面状态,单测直接调。
import { containsNeutral, indexNeutral } from '../../../utils/scriptNeutralMatch';
import { COMPLETENESS_TONE } from '../../../utils/dianjiText';
import { DIANJI_SHELF_SORTS } from '../../../utils/dianjiState';

// 题签:书名本身一行,括注(校本、别名;全角 / 半角括号都认)另起小字
export function coverTitle(title){
	const full = `${title || ''}`.trim();
	const notes = [];
	const main = full.replace(/[(（]([^)）]*)[)）]/g, (m, x)=>{ if(x.trim()){ notes.push(x.trim()); } return ''; }).trim() || full;
	return { main, note: notes.join(';') };
}

// 朝代字段有的带一整句考订(「明清传本;具体刊刻年代待据扉页和版心核验」):卡片与书目表只写分号前那半句,全文在来历里
export function dynastyShort(d){ return `${d || ''}`.split(/[;；]/)[0].trim(); }
export function byLine(book, full){
	const b = book || {};
	return [full ? b.dynasty : dynastyShort(b.dynasty), b.author].filter(Boolean).join(' · ') || '佚名';
}

// 书名 / 作者原地筛(繁简都认:输「渊海」认《淵海子平》);空词 = 不筛
export function matchesTitleQuery(book, q){
	const w = `${q || ''}`.trim();
	if(!w){ return true; }
	return containsNeutral(`${(book && book.title) || ''}\u0000${(book && book.author) || ''}`, w);
}
// 命中处切段(给题签 / 作者行标亮):[{ text, hit }]。繁简互认按逐字对位,命中长度 = 检索词的字数;找不到就整段原样
export function splitTitleHit(text, q){
	const t = `${text || ''}`;
	const w = Array.from(`${q || ''}`.trim());
	if(!t || !w.length){ return [{ text: t, hit: false }]; }
	const at = indexNeutral(t, w.join(''));
	if(at < 0){ return [{ text: t, hit: false }]; }
	const chars = Array.from(t);
	// indexNeutral 回的是码元位置:换成字位置(扩展区汉字占两个码元)
	let units = 0; let ci = 0;
	while(ci < chars.length && units < at){ units += chars[ci].length; ci += 1; }
	const end = Math.min(chars.length, ci + w.length);
	return [{ text: chars.slice(0, ci).join(''), hit: false }, { text: chars.slice(ci, end).join(''), hit: true }, { text: chars.slice(end).join(''), hit: false }].filter((x)=>x.text);
}

// 书目表排序:书库次序(= 按门类分组)/ 书名 / 作者 / 完整程度 / 字数 / 卷数;中文按拼音排,地区参数写死(不随系统语言变)
export const SHELF_SORT_KEYS = DIANJI_SHELF_SORTS;
const COMP_ORDER = ['complete', 'complete-as-source', 'complete-as-anthology-witness', 'partial', 'fragment', 'scan-only'];
const pinyin = (a, b)=>`${a}`.localeCompare(`${b}`, 'zh-Hans-CN-u-co-pinyin');
const isScan = (b)=>(b && b.layout === 'scan' ? 1 : 0);
export function sortShelfBooks(books, key, dir){
	const list = (books || []).map((b, i)=>({ b, i }));
	const by = {
		cat: (x, y)=>x.i - y.i,
		title: (x, y)=>pinyin(coverTitle(x.b.title).main, coverTitle(y.b.title).main) || x.i - y.i,
		author: (x, y)=>pinyin(x.b.author || '佚名', y.b.author || '佚名') || x.i - y.i,
		comp: (x, y)=>((COMP_ORDER.indexOf(x.b.completeness) + 1 || 99) - (COMP_ORDER.indexOf(y.b.completeness) + 1 || 99)) || x.i - y.i,
		// 影印本没有字数:按页数排在有字数的书之后(倒序时也在最后),不和字数混比
		chars: (x, y)=>(isScan(x.b) - isScan(y.b)) || (isScan(x.b) ? (x.b.scanPages || 0) - (y.b.scanPages || 0) : (x.b.charCount || 0) - (y.b.charCount || 0)) || x.i - y.i,
		vol: (x, y)=>((x.b.chapterCount || 0) - (y.b.chapterCount || 0)) || x.i - y.i,
	}[SHELF_SORT_KEYS.indexOf(key) >= 0 ? key : 'cat'];
	const asc = list.slice().sort(by);
	if(dir !== 'desc'){ return asc.map((x)=>x.b); }
	if(key === 'chars'){ const desc = asc.slice().reverse(); return desc.filter((x)=>!isScan(x.b)).concat(desc.filter((x)=>isScan(x.b))).map((x)=>x.b); }
	return asc.reverse().map((x)=>x.b);
}

// 完整程度的「形」:完整的打勾;残本半圆、片段几道短线、影印本取景框、辑录本叠页 —— 不只靠颜色区分
export const COMPLETENESS_ICON = { complete: 'tick', 'complete-as-source': 'tick', 'complete-as-anthology-witness': 'stack', partial: 'half', fragment: 'frag', 'scan-only': 'scan' };
export function completenessTone(c){ return COMPLETENESS_TONE[c] || 'info'; }

// 可靠性小表里「句读」一行的短说法与提醒级别(长句接在后面)
const READING_SHORT = {
	'machine-punctuated-initial': { label: '机器初步', tone: 'warn' },
	'source-punctuation-reflowed': { label: '来源自带', tone: 'good' },
	'source-unpunctuated': { label: '白文未加', tone: 'warn' },
	'scan-only': { label: '无文字', tone: 'info' },
};
export function readingShort(status){ return READING_SHORT[`${status || ''}`] || { label: '未登记', tone: 'warn' }; }

// 长地址断行:只在「/」后给断行机会,短段整段不拆(网址不在词中间断开);过长的段才逐字断
export function urlSegments(u){
	const parts = `${u || ''}`.split('/');
	return parts.map((seg, i)=>({ text: seg + (i < parts.length - 1 ? '/' : ''), keep: Array.from(seg).length <= 22 }));
}

// 书目表窄了收哪几列:tight 收门类 / 卷数;tighter 只留书名与作者(其余来历里都有)。
// 正按哪一列排,那一列不收(收了看不出是按什么排的);按门类排时组名行(或页眉的门类名)已写明门类,门类列照收
const TIGHT_HIDE = { tight: ['cat', 'vol'], tighter: ['cat', 'vol', 'comp', 'chars'] };
export function hiddenTableCols(tight, sortKey){
	return (TIGHT_HIDE[tight] || []).filter((k)=>k === 'cat' || k !== sortKey);
}
