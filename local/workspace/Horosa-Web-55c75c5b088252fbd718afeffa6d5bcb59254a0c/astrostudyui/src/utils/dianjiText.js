// 典籍正文的纯函数:段落归类(正文 / 小标题 / 图注 / 表)、检索词高亮切片、自己加的书怎么分卷、引用文字怎么写。
// 不碰存储、不碰网络;界面与 AI 工具共用。
import { rareSafeText } from './rareChars';

// 一段是什么:heading 小标题(### / ####)· figure 原书图的图注 · table 表(等宽原样)· verse 段内有换行(歌诀、条目)· text 普通段
export function classifyParagraph(p){
	const s = `${p || ''}`;
	const h = /^(#{3,6})\s+(.*)$/.exec(s);
	if(h && s.indexOf('\n') < 0){ return { kind: 'heading', level: Math.min(6, h[1].length), text: h[2].trim() }; }
	const f = /^〔图:(.*)〕$/.exec(s.trim());
	if(f){ return { kind: 'figure', text: f[1].trim() || '原书图' }; }
	if(/^\s*\|/.test(s) && s.split('\n').every((l)=>/^\s*\|/.test(l))){ return { kind: 'table', text: s }; }
	const clean = s.replace(/\*\*/g, '');   // 来源转录里零星的加粗记号:不当正文显示
	return { kind: clean.indexOf('\n') >= 0 ? 'verse' : 'text', text: clean };
}

// 把一段文字按若干检索词切成 [{ text, hit }](供高亮;词按长的优先,不重叠)
// 从 i 起能否匹配 q:字与字之间可隔一个全角空格(原书行内的分隔,阅读层照留);回匹配长度,不匹配回 0
function matchLen(s, i, q){
	let j = i;
	for(let k = 0; k < q.length; k += 1){
		if(k > 0 && s[j] === '\u3000' && s[j + 1] === q[k] && q[k] !== '\u3000'){ j += 1; }
		if(s[j] !== q[k]){ return 0; }
		j += 1;
	}
	return j - i;
}

export function splitByQueries(text, queries){
	const s = `${text || ''}`;
	const qs = (Array.isArray(queries) ? queries : []).map((x)=>`${x || ''}`).filter(Boolean).sort((a, b)=>b.length - a.length);
	if(!qs.length || !s){ return [{ text: s, hit: false }]; }
	const out = [];
	let i = 0; let buf = '';
	while(i < s.length){
		let n = 0;
		for(let k = 0; k < qs.length && !n; k += 1){ n = matchLen(s, i, qs[k]); }
		if(n){ if(buf){ out.push({ text: buf, hit: false }); buf = ''; } out.push({ text: s.slice(i, i + n), hit: true }); i += n; }
		else{ buf += s[i]; i += 1; }
	}
	if(buf){ out.push({ text: buf, hit: false }); }
	return out;
}

// 字数的人话:6,073,912 → 「607 万字」;19,474 → 「1.9 万字」;856 → 「856 字」
// 检索摘录的前后文按「字」截(扩展区汉字在字串里占两个码元,按码元截会把它劈成半个、画成乱码),再过一遍罕见字回退显示
export function snippetTail(s, n){ const a = Array.from(`${s || ''}`); return rareSafeText(a.slice(Math.max(0, a.length - n)).join('')); }
export function snippetHead(s, n){ return rareSafeText(Array.from(`${s || ''}`).slice(0, n).join('')); }

export function charCountText(n){
	const v = Number(n) || 0;
	if(v >= 100000){ return `${Math.round(v / 10000)} 万字`; }
	if(v >= 10000){ return `${(Math.round(v / 1000) / 10).toFixed(1).replace(/\.0$/, '')} 万字`; }
	return `${v} 字`;
}

// 一本书的篇幅怎么说:有文字的按字数;只有影印本的按页数(影印本没有录入的文字,写「0 字」会误导)
export function bookCharText(b){ return b && b.layout === 'scan' ? `影印 ${b.scanPages || 0} 页` : charCountText(b ? b.charCount : 0); }
export function bookSizeText(b){ return b && b.layout === 'scan' ? `影印 ${b.chapterCount || 0} 册 · ${b.scanPages || 0} 页` : `${charCountText(b ? b.charCount : 0)} · ${(b && b.chapterCount) || 0} 卷`; }

// 完整程度 → 语气(界面用它配图标与颜色之外的文字;不只靠颜色)
export const COMPLETENESS_TONE = { complete: 'good', 'complete-as-source': 'good', 'complete-as-anthology-witness': 'info', partial: 'warn', fragment: 'warn', 'scan-only': 'info' };

// ── 自己加的书:一整篇文字怎么分卷 ──
// 先认标题行(Markdown 的 # / ##,或「卷一」「第三章」「序」这类单独成行的短标题);一个都认不出就按约三千字在段落边界切。
const TITLE_LINE = /^(?:#{1,3}\s+.+|[\s　]*(?:卷[一二三四五六七八九十百上中下之首末0-9]+|第[一二三四五六七八九十百千0-9]+[卷章回篇节編编部]|[序跋引凡例目录目錄緒论绪论緒論後记后记後記附录附錄]{1,3})[^\n]{0,24})$/;
export const USER_CHAPTER_CHARS = 3000;
export function splitUserBook(text){
	const src = `${text || ''}`.replace(/\r\n/g, '\n').trim();
	if(!src){ return []; }
	const lines = src.split('\n');
	const marks = [];
	lines.forEach((l, i)=>{ if(l.length <= 40 && TITLE_LINE.test(l) && l.trim()){ marks.push(i); } });
	const out = [];
	if(marks.length >= 2){
		if(marks[0] > 0){ const head = lines.slice(0, marks[0]).join('\n').trim(); if(head){ out.push({ title: '卷首', text: head }); } }
		marks.forEach((start, k)=>{
			const end = k + 1 < marks.length ? marks[k + 1] : lines.length;
			const body = lines.slice(start + 1, end).join('\n').trim();
			out.push({ title: lines[start].replace(/^#{1,3}\s+/, '').trim().slice(0, 40), text: body });
		});
		return out.filter((c)=>c.text || c.title);
	}
	// 没有可认的标题:按段落攒到约三千字一卷(空行分段;一整块超过六万字、没有空行的大文本按单行再分,否则整本一卷一段、渲染卡死)
	const paras = [];
	src.split(/\n\s*\n/).map((p)=>p.trim()).filter(Boolean).forEach((p)=>{ if(p.length > USER_GIANT_BLOCK){ splitParagraphs(p).forEach((x)=>paras.push(x)); }else{ paras.push(p); } });
	let cur = []; let size = 0;
	const flush = ()=>{ if(cur.length){ out.push({ title: `第 ${out.length + 1} 部分`, text: cur.join('\n\n') }); cur = []; size = 0; } };
	paras.forEach((p)=>{ if(size + p.length > USER_CHAPTER_CHARS && cur.length){ flush(); } cur.push(p); size += p.length; });
	flush();
	return out;
}
// 分段:按空行。常见的中文 TXT「一段一行、段间不空行」会整卷成一块(当歌诀排,只剩一个「⋯」、收藏 / 引都是整卷):
// 一块里行数多、而且是成句的长行(平均每行 ≥ 20 字,歌诀口诀是短行、照旧成块)→ 按行分段;单行超长(过 USER_LONG_LINE 字)在句末切开
const USER_GIANT_BLOCK = 60000;
const USER_LONG_LINE = 4000;
function cutLongLine(line){
	if(line.length <= USER_LONG_LINE){ return [line]; }
	const out = [];
	let rest = line;
	while(rest.length > USER_LONG_LINE){
		const win = rest.slice(0, USER_LONG_LINE);
		let at = Math.max(win.lastIndexOf('。'), win.lastIndexOf('！'), win.lastIndexOf('？'), win.lastIndexOf('；'));
		if(at < USER_LONG_LINE / 4){ at = USER_LONG_LINE - 1; }
		out.push(rest.slice(0, at + 1));
		rest = rest.slice(at + 1);
	}
	if(rest.trim()){ out.push(rest); }
	return out;
}
export function splitParagraphs(text){
	const blocks = `${text || ''}`.split(/\n\s*\n/).map((p)=>p.replace(/^\n+|\n+$/g, '')).filter((p)=>p.trim());
	const out = [];
	blocks.forEach((p)=>{
		const lines = p.split('\n').filter((l)=>l.trim());
		const avg = lines.length ? lines.reduce((n, l)=>n + l.trim().length, 0) / lines.length : 0;
		if(lines.length >= 8 && avg >= 20){ lines.forEach((l)=>cutLongLine(l.trim()).forEach((x)=>out.push(x))); return; }
		if(lines.length === 1){ cutLongLine(p).forEach((x)=>out.push(x)); return; }
		out.push(p);
	});
	return out;
}

// 引用到别处时的文字:开头一行写明出处(书名 · 卷名 · 第几段起),正文照原样;AI 回答据此标注来源
export function buildCitationText({ title, author, dynasty, chapterTitle, paragraphs, from, sourceName, mine }){
	const who = [dynasty, author].filter(Boolean).join(' ');
	const head = `【出处】《${title || ''}》${who ? `(${who})` : ''}${chapterTitle ? ` · ${chapterTitle}` : ''}${Number.isInteger(from) ? ` · 第 ${from + 1} 段起` : ''}${mine ? ' · 我的藏书' : (sourceName ? ` · 数字文本来自${sourceName}` : '')}`;
	return `${head}\n\n${(paragraphs || []).map((p)=>classifyParagraph(p).text).join('\n\n')}`;
}
export function citationName({ title, chapterTitle }){ return `《${title || ''}》${chapterTitle ? ` ${chapterTitle}` : ''}`.slice(0, 60); }

// ── 书架筛选:时代归成七段 ──
// 书目里的时代是整理记录的原话(「明刊傳本」「清雍正輯錄本」「宋元傳本」…),筛选用大段;
// 写了两个朝代的按先出现的那一段算(「明清傳本」归明),认不出的归「年代待考」。
export const DIANJI_ERAS = ['先秦两汉', '魏晋南北朝', '隋唐五代', '宋辽金元', '明', '清', '年代待考'];
const ERA_RULES = [
	['魏晋南北朝', /北周|北齊|北齐|北魏|南北朝|[晉晋魏]/],
	['隋唐五代', /後周|后周|南唐|五代|[隋唐]/],
	['宋辽金元', /[宋遼辽金元]/],
	['明', /明/],
	['清', /清/],
	['先秦两汉', /[周秦漢汉]|先秦|戰國|战国|春秋/],
];
export function eraOf(dynasty){
	const t = `${dynasty || ''}`;
	let best = null;
	ERA_RULES.forEach(([era, re])=>{
		const m = re.exec(t);
		if(m && (best === null || m.index < best.at)){ best = { era, at: m.index }; }
	});
	return best ? best.era : '年代待考';
}
// 按筛选条件留下的书;f = { completeness, era, provider }(空 = 不筛)
export function filterBooks(books, f){
	const c = (f && f.completeness) || '';
	const e = (f && f.era) || '';
	const p0 = (f && f.provider) || '';
	return (books || []).filter((b)=>(!c || b.completeness === c) && (!e || eraOf(b.dynasty) === e) && (!p0 || b.provider === p0));
}

// 网址给人看的写法:把 %E4%BA%94… 这类百分号编码还原成汉字(打开链接仍用原串);还原失败(编码不完整)就原样显示
export function readableUrl(u){
	const s = `${u || ''}`;
	try { return decodeURI(s); } catch(e){ return s; }
}

// 一本书阅读层的句读情况(书库 reading_status 四种全登记;界面「这本书可靠吗 · 句读」与 AI 工具同一份)。
// 此前只登记了两种,另两种(来源无标点也没加、只有影印本)落到「加了句读」的缺省句,与同页注意事项自相矛盾
const READING_STATUS = {
	'machine-punctuated-initial': { ui: '来源没有标点:句读由机器初步添加,没有逐字人工校对。引用时请对照底本层。', ai: '阅读层的句读由机器初步添加,未经逐字人工校对;引用时对照底本层(layer=base)' },
	'source-punctuation-reflowed': { ui: '来源自带标点:照原样保留,只重排了分段。', ai: '来源自带标点,阅读层只重排了分段' },
	'source-unpunctuated': { ui: '来源没有标点,本库也还没加:阅读层与底本层一样是不加句读的白文。', ai: '来源没有标点,本库也还没加句读:正文是白文,引用时自行断句' },
	'scan-only': { ui: '只有影印本:正文还没录入,没有句读可言,请看影印页。', ai: '只有影印本,正文尚未录入(没有可引的文字)' },
};
export function dianjiReadingStatusText(status, forAi){
	const hit = READING_STATUS[`${status || ''}`];
	if(hit){ return forAi ? hit.ai : hit.ui; }
	return forAi ? '句读情况未登记;引用时对照底本层(layer=base)' : '这本书的句读情况没有登记,引用时请对照底本层。';
}
