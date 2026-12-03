// AI 回答里的书名 → 点回典籍原文。
// 依据只有一个:用户自己「引」过的那几处(资料库里标「典籍引用」、带定位键的笔记)。回答里出现这些书的《书名》时,
// 把书名包成一个链接,点了打开典籍阅读页、落到引的那一段。没引过的书不加链接(不猜模型说的是哪一段)。
// 链接是在安全渲染之后加的:书名来自本机资料、定位键只含规定的字符,两者都先转义。
import { DIANJI_CITE_TAG } from './dianjiCite';
import { checkQuote, citeMarksIn } from './dianjiQuoteCheck';

// 定位键 → 位置:dianji|mine : 书 : 卷|all : 起-止|all(书 id 里不含冒号);末尾「:r编号」= 退役的旧引文(书库重建后那几段文字变了),
// 位置照解(打开时再按原文找回)
export function parseCiteKey(key){
	const m = /^(dianji|mine):([^:]+):(\d+|all):(\d+)(?:-(\d+))?(?:@\d+-\d+)?(?::r\d+)*$|^(dianji|mine):([^:]+):(\d+|all):all(?::r\d+)*$/.exec(`${key || ''}`);
	if(!m){ return null; }
	if(m[1]){ return { mine: m[1] === 'mine', book: m[2], chapter: m[3] === 'all' ? 0 : Number(m[3]), paragraph: Number(m[4]) }; }
	return { mine: m[6] === 'mine', book: m[7], chapter: m[8] === 'all' ? 0 : Number(m[8]), paragraph: null };
}

// 资料库清单 → [{ title, key }]:每本书取最近引的那一处(同一本书引了几处,书名链接落到最近那处)
export function citeIndexFromMaterials(materials){
	const best = {};
	(Array.isArray(materials) ? materials : []).forEach((m)=>{
		if(!m || !m.citeKey || !Array.isArray(m.tags) || m.tags.indexOf(DIANJI_CITE_TAG) < 0 || !parseCiteKey(m.citeKey)){ return; }
		const t = /^《([^》]{1,40})》/.exec(`${m.name || ''}`);
		if(!t){ return; }
		const at = `${m.updatedAt || m.createdAt || ''}`;
		if(!best[t[1]] || at > best[t[1]].at){ best[t[1]] = { title: t[1], key: m.citeKey, at }; }
	});
	return Object.keys(best).sort().map((k)=>({ title: best[k].title, key: best[k].key }));
}

const esc = (s)=>`${s}`.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const reEsc = (s)=>`${s}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KEY_OK = /^[A-Za-z0-9_.:@\-㐀-鿿]+$/;

// 渲染好的回答 HTML 里,把《书名》(书名在 titles 里)包成链接。titles = [{ title, key }];同一个书名的不同写法(繁 / 简)
// 由调用方各给一条、指向同一个定位键。代码块、已有链接里的不动;标签属性里的不动(只改标签之间的文字)。
export function linkDianjiCitations(html, titles){
	const list = (Array.isArray(titles) ? titles : []).filter((t)=>t && t.title && t.key && KEY_OK.test(t.key));
	if(!html || !list.length){ return html || ''; }
	const keyOf = {};
	list.forEach((t)=>{ if(!keyOf[t.title]){ keyOf[t.title] = t.key; } });
	const names = Object.keys(keyOf).sort((a, b)=>b.length - a.length);
	const re = new RegExp(`《(${names.map(reEsc).join('|')})》`, 'g');
	let skip = 0;   // 在 <a> / <code> / <pre> 里面
	return `${html}`.split(/(<[^>]*>)/).map((part)=>{
		if(part.charAt(0) === '<'){
			const m = /^<(\/?)(a|code|pre)\b/i.exec(part);
			if(m){ skip = Math.max(0, skip + (m[1] ? -1 : 1)); }
			return part;
		}
		if(skip || part.indexOf('《') < 0){ return part; }
		return part.replace(re, (all, name)=>`<a href="#" class="dianji-cite-link" data-dianji-cite="${esc(keyOf[name])}" title="在典籍里打开引的这段原文">${all}</a>`);
	}).join('');
}

// 打开典籍、落到这一处:先记下要去哪(典籍页还没打开过时,打开后取用),再发事件(已打开时立刻去),再切页
let pending = null;
export const DIANJI_OPEN_EVENT = 'horosa:dianji-open';
export function takePendingDianjiOpen(){ const p = pending; pending = null; return p; }
export function requestOpenDianjiCite(key, navigate){
	return requestOpenDianjiAt(parseCiteKey(key), navigate);
}
// 同上,直接给位置 { book, mine, chapter, paragraph }
export function requestOpenDianjiAt(at, navigate){
	if(!at || !at.book){ return false; }
	pending = at;
	try{ window.dispatchEvent(new CustomEvent(DIANJI_OPEN_EVENT, { detail: at })); }catch(e){ /* 没有窗口:只记 pending */ }
	if(typeof navigate === 'function'){ navigate('dianji'); }
	return true;
}

// ── 回答里的〔典N〕→ 引文芯片 ──
// citeNos = { N: { key, name, text } }(N = 引文的永久编号);fold = 繁体专用字折回简体(核对引文用,可缺)。
// 每个芯片按出现先后配上它前面那段「原文」的核对结果:✓ 与原文逐字一致 / ⚠ 原文里找不到 / 无引号 = 只标出处。
// 点芯片:有定位键的打开典籍那一段(data-dianji-cite,与书名链接同一个委托处理)。代码块、已有链接里的不动。

export function citeChipStatuses(content, citeNos, fold){
	return citeMarksIn(content).map((m)=>{
		const c = citeNos && citeNos[m.n];
		if(!c){ return { n: m.n, state: 'unknown' }; }
		if(!m.quote){ return { n: m.n, state: 'plain' }; }
		const r = checkQuote(m.quote, c.text, fold);
		if(r.ok === null){ return { n: m.n, state: 'plain' }; }
		return { n: m.n, state: r.ok ? 'ok' : 'bad', missing: r.missing };
	});
}

// 核对就地做:每个芯片取「渲染出来的文字里、它前面那段」去核(与芯片放在哪一处是同一份文字),
// 不再按原 Markdown 先数一张序号表 —— 那样代码块 / 链接里的〔典N〕会让后面的芯片配错核对结果,给编造的原文打上 ✓。
const unescapeHtml = (t)=>`${t}`.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function statusFor(before, n, citeNos, fold){
	const c = citeNos && citeNos[n];
	if(!c){ return { state: 'unknown' }; }
	const marks = citeMarksIn(`${before}〔典${n}〕`);
	const m = marks[marks.length - 1];
	if(!m || !m.quote){ return { state: 'plain' }; }
	const r = checkQuote(m.quote, c.text, fold);
	if(r.ok === null){ return { state: 'plain' }; }
	return { state: r.ok ? 'ok' : 'bad', missing: r.missing };
}
// 出处卡里的原文摘录:空白折成一格,超过 CITE_CARD_EXCERPT 字截断加「…」(卡里看个大概;全文点芯片打开)
export const CITE_CARD_EXCERPT = 240;
export function citeCardExcerpt(text){
	const s = `${text || ''}`.replace(/\s+/g, ' ').trim();
	return s.length > CITE_CARD_EXCERPT ? `${s.slice(0, CITE_CARD_EXCERPT)}…` : s;
}
export function linkDianjiCiteChips(html, content, citeNos, fold){
	if(!html || `${html}`.indexOf('〔典') < 0){ return html || ''; }
	let skip = 0;
	let seen = '';   // 到目前为止渲染出来的文字(去掉标签)
	return `${html}`.split(/(<[^>]*>)/).map((part)=>{
		if(part.charAt(0) === '<'){
			const m = /^<(\/?)(a|code|pre)\b/i.exec(part);
			if(m){ skip = Math.max(0, skip + (m[1] ? -1 : 1)); }
			if(/^<(br|\/p|\/li|\/h\d|\/blockquote|\/tr)\b/i.test(part)){ seen += '\n'; }
			return part;
		}
		const text = unescapeHtml(part);
		if(skip || part.indexOf('〔典') < 0){ seen += text; return part; }
		const base = seen;
		seen += text;
		return part.replace(/〔典(\d{1,6})〕/g, (all, num, at)=>{
			const s = statusFor(base + unescapeHtml(part.slice(0, at)), Number(num), citeNos, fold);
			const c = citeNos && citeNos[Number(num)];
			// 出处卡(悬停 / 键盘聚焦弹出,可移上去、Esc 收起,见 components/dianji/DianJiCiteCard)读芯片上的 data-cite-*;不用原生 title
			// (原生提示移不上去、键盘聚焦看不到核对结果)。不可点的芯片也能 Tab 到,好让键盘读到卡。
			if(!c){ return `<span class="dianji-cite-chip is-unknown" tabindex="0" role="note" data-cite-n="${esc(num)}" data-cite-state="unknown" data-cite-note="${esc(`编号 ${num} 不是你引过的典籍原文`)}" aria-label="${esc(`典${num}:编号 ${num} 不是你引过的典籍原文`)}">典${esc(num)}?</span>`; }
			const note = s.state === 'ok' ? '✓ 引文与原文逐字一致' : (s.state === 'bad' ? `⚠ 这段引文在原文里找不到:${(s.missing || []).join('、').slice(0, 60)}` : '只标了出处(前面没有引号里的原文可核对)');
			const open = c.key && KEY_OK.test(c.key) && parseCiteKey(c.key) ? ` href="#" data-dianji-cite="${esc(c.key)}"` : '';
			const tag = open ? 'a' : 'span';
			const focus = open ? '' : ' tabindex="0" role="note"';
			const excerpt = citeCardExcerpt(c.text);
			return `<${tag} class="dianji-cite-chip is-${s.state}"${open}${focus} data-cite-n="${esc(num)}" data-cite-state="${esc(s.state)}" data-cite-name="${esc(c.name || '')}" data-cite-note="${esc(note)}"${excerpt ? ` data-cite-text="${esc(excerpt)}"` : ''}${open ? ' data-cite-open="1"' : ''} aria-label="${esc(`引文 典${num}:${c.name || ''}。${note}`)}">典${esc(num)}${s.state === 'bad' ? ' ⚠' : (s.state === 'ok' ? ' ✓' : '')}</${tag}>`;
		});
	}).join('');
}
