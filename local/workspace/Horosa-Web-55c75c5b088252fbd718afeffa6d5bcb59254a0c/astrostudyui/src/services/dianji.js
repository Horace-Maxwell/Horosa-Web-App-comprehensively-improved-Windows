// 典籍(玄学古籍书库)取数 —— 走本机计算服务直连(与玄学史同一条路;Java 后端没有这些路由)。
// 后端 webdianjisrv 返回原始 JSON(无 ResultCode 包裹,错误回 {err:…})。全部只读。
import { buildKentangEndpoint } from '../integrations/kentang/serviceRoot';
import { cachedKentangFetch } from '../utils/kentangCache';
import { scriptQueryVariants, ensureScriptConverter } from '../utils/scriptMode';

const cache = new Map();
export const DIANJI_ERRORS = {
	'dianji.data.missing': '典籍库文件不在(安装不完整,或正在更新):重启软件后再试',
	'dianji.book.not_found': '书库里没有这本书',
	'dianji.chapter.not_found': '这本书没有这一卷',
	'dianji.id.required': '没有指定是哪本书',
	'dianji.scan.offline': '影印页要联网取(第一次看某一页时);现在连不上,联网后重试。看过的页会留在本机',
	'dianji.scan.upstream': '影印页来源暂时无响应,稍后重试',
	'dianji.scan.busy': '影印页来源正在限速(请求太密),等几秒再试',
	'dianji.scan.unknown_file': '这份影印本不在书库登记里',
	'dianji.scan.bad_page': '没有这一页',
	'dianji.figure.unknown': '这幅图不在书库登记里(图版包与本机书库版本不一致)',
	'dianji.figure.bad': '这幅图的内容与登记的不符(图版包可能已损坏),没有装',
	'dianji.figure.not_installed': '图版还没装这一幅',
	'dianji.figure.forbidden': '只有星阙自己的页面能装 / 卸图版(这次请求来自别的网页,已拒)',
	'dianji.mine.missing': '这本藏书已经不在资料库里了(可能在 AI 分析的「资料」里删掉了)',
};
export function dianjiErrorText(e){
	const code = `${(e && e.message) || e || ''}`;
	if(DIANJI_ERRORS[code]){ return DIANJI_ERRORS[code]; }
	// 连不上(请求本身失败)与书库回了一个错(服务在、但这次没取成)分开说:后者不再说成「没有回应」
	if(!code || code === 'dianji.fetch.failed' || /failed to fetch|networkerror|load failed|timeout|aborted|econnrefused/i.test(code)){ return '本机计算服务没有回应:确认服务在运行后重试'; }
	return `书库这次没取成(${code.slice(0, 60)}):重试一次;还不行就重启软件`;
}

async function post(action, payload){
	const r = await cachedKentangFetch(buildKentangEndpoint('dianji', action), { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(payload || {}) }, { retries: 0 });
	const t = await r.text();
	const rsp = t ? JSON.parse(t) : null;
	if(!rsp || rsp.err){ throw new Error(rsp && rsp.err ? `${rsp.err}` : 'dianji.fetch.failed'); }
	return rsp;
}
// 图版状态 / 卸掉:每次现问现做,不进缓存(noStore:缓存会把装没装冻住、把卸掉只做一次)
async function postRaw(action, payload){
	const r = await cachedKentangFetch(buildKentangEndpoint('dianji', action), { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(payload || {}) }, { noStore: true });
	const t = await r.text();
	const rsp = t ? JSON.parse(t) : null;
	if(!rsp || rsp.err){ throw new Error(rsp && rsp.err ? `${rsp.err}` : 'dianji.fetch.failed'); }
	return rsp;
}
// 不变的内容(书目 / 单书 / 分卷正文 / 出处)按「动作 + 参数」记住:同一卷来回翻不重取
async function cached(action, payload){
	const key = `${action}:${JSON.stringify(payload || {})}`;
	if(cache.has(key)){ return cache.get(key); }
	const res = await post(action, payload);
	cache.set(key, res);
	if(cache.size > 80){ cache.delete(cache.keys().next().value); }
	return res;
}
// 带命中段原文的检索(关系图谱用,一包几百 KB):不进全站共享的三级缓存(那里有 32MB 的本机持久预算,几十次检索就会把别的技法挤掉),
// 只在这里记最近几次(来回点分布、去掉小签时不重取)
const bigCache = new Map();
const BIG_KEEP = 8;
async function postBig(action, payload){
	const key = `${action}:${JSON.stringify(payload || {})}`;
	if(bigCache.has(key)){ const v = bigCache.get(key); bigCache.delete(key); bigCache.set(key, v); return v; }
	const res = await postRaw(action, payload);
	bigCache.set(key, res);
	while(bigCache.size > BIG_KEEP){ bigCache.delete(bigCache.keys().next().value); }
	return res;
}
export function __resetDianjiCacheForTests(){ cache.clear(); bigCache.clear(); }

export const fetchDianjiCatalog = ()=>cached('catalog', {});
export const fetchDianjiBook = (id)=>cached('book', { id });
export const fetchDianjiChapter = (id, idx, layer)=>cached('chapter', { id, idx, layer: layer || 'reading' });
export const fetchDianjiAbout = ()=>cached('about', {});

// 检索词连同它的简体 / 繁体写法一起发(库里简繁混存:搜「羊刃」也要出「陽刃」);转换器按需加载,没加载到就只发原词。
// exact = 只搜原词(不带另一种写法);categories / eras / books 多选筛选;sort = relevance / era / book;bodyOnly = 只搜正文不搜小注。
// also = 同一段里还得有的词(每个词同样连同简繁写法一起发,exact 时只发原词);texts = 另要排在前面的这么多段原文(关系图谱数同段一起出现的词)。
export async function searchDianji({ q, category, book, books, categories, eras, sort, bodyOnly, exact, offset, limit, perBook, also, texts }){
	const text = `${q || ''}`.trim();
	if(!text){ return { queries: [], totalHits: 0, bookHits: 0, books: [], hits: [], facets: { category: [], era: [], book: [] }, titleHits: [], truncated: false, elapsedMs: 0 }; }
	const list = (v)=>(Array.isArray(v) ? v.filter(Boolean) : []);
	if(!exact){
		try{ await ensureScriptConverter(); }catch(e){ /* 没加载到:只按原词搜 */ }
	}
	const variants = (w)=>{
		if(exact){ return []; }
		try{ return scriptQueryVariants(w, { anyScript: true }) || []; }catch(e){ return []; }
	};
	const alts = variants(text);
	const alsoGroups = list(also).map((w)=>`${w}`.trim()).filter(Boolean).map((w)=>[w].concat(variants(w).filter((v)=>v !== w)));
	return (texts ? postBig : post)('search', {
		q: text, ...(alts.length ? { q_any: alts } : {}), ...(category ? { category } : {}), ...(book ? { book } : {}),
		...(list(books).length ? { books: list(books) } : {}), ...(list(categories).length ? { categories: list(categories) } : {}), ...(list(eras).length ? { eras: list(eras) } : {}),
		...(sort ? { sort } : {}), ...(bodyOnly ? { body_only: true } : {}), ...(offset ? { offset } : {}),
		...(alsoGroups.length ? { also: alsoGroups } : {}), ...(texts ? { texts } : {}),
		limit: limit || 60, per_book: perBook || 5,
	});
}

// 影印本一页:后端按页取图并缓存在本机,这里取成 blob 地址给 <img>(桌面壳的图片来源只认本页与 blob)。
// 最近 40 页的地址留着(来回翻不重取),更早的回收。
const scanUrls = new Map();
const SCAN_KEEP = 40;
export async function fetchDianjiScanPage(file, page, width){
	const key = `${file}#${page}@${width || 1200}`;
	if(scanUrls.has(key)){ const u = scanUrls.get(key); scanUrls.delete(key); scanUrls.set(key, u); return u; }
	const r = await cachedKentangFetch(buildKentangEndpoint('dianji', 'scan'), { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ file, page, w: width || 1200 }) }, { retries: 0, noStore: true });   // 回的是图片:不进文本缓存
	const type = `${(r.headers && r.headers.get && r.headers.get('Content-Type')) || ''}`;
	if(type.indexOf('json') >= 0){
		let rsp = null;
		try{ rsp = JSON.parse(await r.text()); }catch(e){ rsp = null; }
		throw new Error(rsp && rsp.err ? `${rsp.err}` : 'dianji.scan.upstream');
	}
	if(r.ok === false || (type && type.indexOf('image/') !== 0)){ throw new Error('dianji.scan.upstream'); }   // 不是图就不当图显示
	const blob = await r.blob();
	if(blob && blob.type && blob.type.indexOf('image/') !== 0){ throw new Error('dianji.scan.upstream'); }
	const url = URL.createObjectURL(blob);
	scanUrls.set(key, url);
	while(scanUrls.size > SCAN_KEEP){ const k = scanUrls.keys().next().value; try{ URL.revokeObjectURL(scanUrls.get(k)); }catch(e){ /* 已回收 */ } scanUrls.delete(k); }
	return url;
}

// ── 图版(可选数据):原书图按块上的 img 从本机计算服务取(装在本机数据目录);取成 blob 地址给 <img>(桌面壳的图片来源只认本页与 blob)
export const DIANJI_FIGURES_CHANGED_EVENT = 'horosa:dianji-figures-changed';
export const fetchDianjiFigureStatus = ()=>postRaw('figures_status', {});
export const removeDianjiFigures = ()=>postRaw('figures_remove', {});
const figureUrls = new Map();
const FIGURE_KEEP = 60;
export function __resetDianjiFigureUrlsForTests(){ figureUrls.forEach((u)=>{ try{ URL.revokeObjectURL(u); }catch(e){ /* 已回收 */ } }); figureUrls.clear(); }
export async function fetchDianjiFigure(book, img){
	const key = `${book}/${img}`;
	if(figureUrls.has(key)){ const u = figureUrls.get(key); figureUrls.delete(key); figureUrls.set(key, u); return u; }
	const r = await cachedKentangFetch(buildKentangEndpoint('dianji', 'figure'), { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ book, img }) }, { noStore: true });   // 回的是图片:不进文本缓存
	const type = `${(r.headers && r.headers.get && r.headers.get('Content-Type')) || ''}`;
	if(type.indexOf('json') >= 0){
		let rsp = null;
		try{ rsp = JSON.parse(await r.text()); }catch(e){ rsp = null; }
		throw new Error(rsp && rsp.err ? `${rsp.err}` : 'dianji.figure.not_installed');
	}
	if(r.ok === false || (type && type.indexOf('image/') !== 0)){ throw new Error('dianji.figure.not_installed'); }
	const blob = await r.blob();
	if(blob && blob.type && blob.type.indexOf('image/') !== 0){ throw new Error('dianji.figure.not_installed'); }
	const url = URL.createObjectURL(blob);
	figureUrls.set(key, url);
	while(figureUrls.size > FIGURE_KEEP){ const k = figureUrls.keys().next().value; try{ URL.revokeObjectURL(figureUrls.get(k)); }catch(e){ /* 已回收 */ } figureUrls.delete(k); }
	return url;
}
// 装一张(原字节);服务端只收库里登记过、内容指纹与文件名一致的。回 { written }
export async function putDianjiFigure(book, img, bytes, signal){
	const url = `${buildKentangEndpoint('dianji', 'figure_put')}?book=${encodeURIComponent(book)}&img=${encodeURIComponent(img)}`;
	const r = await cachedKentangFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes, ...(signal ? { signal } : {}) }, { retries: 1, noStore: true });   // 写入:不进缓存
	const t = await r.text();
	const rsp = t ? JSON.parse(t) : null;
	if(!rsp || rsp.err){ throw new Error(rsp && rsp.err ? `${rsp.err}` : 'dianji.fetch.failed'); }
	return rsp;
}
