// 典籍 · 加书:把一本 EPUB 读成带卷名的纯文字(Markdown 标题分卷)。只取文字,不取图片与样式。
// EPUB = 一个压缩包:META-INF/container.xml 指向书目文件(.opf),书目文件里 manifest 列全部文件、spine 给阅读顺序。
// 带版权加密的书(META-INF/encryption.xml 里加密了正文)读不出文字 —— 如实报,不出乱码。
// 压缩包用项目已有的 jszip(按需加载,不进首屏);XML / XHTML 用浏览器自带的解析器。

export const EPUB_ERRORS = {
	'epub.not_zip': '这个文件打不开:不是有效的 EPUB(EPUB 本质是一个压缩包)',
	'epub.no_container': '这个 EPUB 缺少目录文件(META-INF/container.xml),读不了',
	'epub.no_opf': '这个 EPUB 的书目文件找不到或读不懂',
	'epub.encrypted': '这本 EPUB 带版权加密,正文读不出来;请换一份没有加密的',
	'epub.empty': '这本 EPUB 里没有读到文字(可能整本都是图片)',
	'epub.too_large': '这本 EPUB 展开后太大,读不了',
};
export function epubErrorText(e){ return EPUB_ERRORS[`${(e && e.message) || e || ''}`] || ''; }
export function isEpubFile(file){ return /\.epub$/i.test(`${(file && file.name) || ''}`); }

// 展开后的正文总量上限(防压缩炸弹):单个文件 8 MB、合计 60 MB、至多 2000 个正文文件
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_BYTES = 60 * 1024 * 1024;
const MAX_SPINE_ITEMS = 2000;

const BLOCK_TAGS = new Set(['p', 'div', 'li', 'blockquote', 'pre', 'dt', 'dd', 'tr', 'section', 'article', 'figcaption', 'caption', 'address']);
const HEADING_LEVEL = { h1: 1, h2: 2, h3: 3, h4: 3, h5: 3, h6: 3 };
const SKIP_TAGS = new Set(['script', 'style', 'head', 'svg', 'math', 'nav', 'rt', 'rp', 'noscript', 'template']);

function parseXml(text, type){
	const doc = new DOMParser().parseFromString(text, type);
	return doc && !doc.getElementsByTagName('parsererror').length ? doc : null;
}
const localName = (el)=>`${el.localName || el.nodeName || ''}`.toLowerCase().replace(/^.*:/, '');
function byLocalName(root, name){
	return Array.from(root.getElementsByTagName('*')).filter((el)=>localName(el) === name);
}
// 相对路径按书目文件所在目录解析(去掉 #锚点 与 %编码)
export function resolveEpubPath(baseDir, href){
	let h = `${href || ''}`.split('#')[0];
	try{ h = decodeURIComponent(h); }catch(e){ /* 原样用 */ }
	const parts = (h.charAt(0) === '/' ? h.slice(1) : `${baseDir}${h}`).split('/');
	const out = [];
	parts.forEach((p)=>{ if(p === '..'){ out.pop(); }else if(p && p !== '.'){ out.push(p); } });
	return out.join('/');
}

// 一个正文文件 → 若干行(标题行前缀 #;段落一行一段)
export function xhtmlToLines(text){
	const doc = parseXml(text, 'application/xhtml+xml') || parseXml(text, 'text/html') || new DOMParser().parseFromString(text, 'text/html');
	const body = doc && (doc.body || byLocalName(doc, 'body')[0] || doc.documentElement);
	if(!body){ return []; }
	const lines = [];
	let buf = '';
	const flush = (prefix)=>{
		const t = buf.replace(/[ \t\r\n ]+/g, ' ').trim();
		buf = '';
		if(t){ lines.push(`${prefix || ''}${t}`); }
	};
	const walk = (node)=>{
		if(node.nodeType === 3){ buf += node.nodeValue; return; }
		if(node.nodeType !== 1){ return; }
		const name = localName(node);
		if(SKIP_TAGS.has(name)){ return; }
		if(name === 'br'){ flush(); return; }
		const level = HEADING_LEVEL[name];
		if(level){ flush(); Array.from(node.childNodes).forEach(walk); flush(`${'#'.repeat(level)} `); return; }
		const block = BLOCK_TAGS.has(name);
		if(block){ flush(); }
		Array.from(node.childNodes).forEach(walk);
		if(block){ flush(); }
	};
	walk(body);
	flush();
	return lines;
}

// arrayBuffer → { title, author, text, chapters, chars }。text 是带「# 卷名」的纯文字,交给藏书的分卷逻辑。
export async function parseEpub(arrayBuffer){
	const JSZip = (await import('jszip')).default;
	let zip;
	// 包一层字节视图再交给解压库:它按类型认数据,别处来的缓冲区(另一个执行环境造的)直接给会被当成「不认识的类型」
	try{ zip = await JSZip.loadAsync(arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer)); }catch(e){ throw new Error('epub.not_zip'); }
	const read = async (path)=>{
		const f = zip.file(path);
		if(!f){ return null; }
		const size = f._data && Number.isFinite(f._data.uncompressedSize) ? f._data.uncompressedSize : 0;
		if(size > MAX_ENTRY_BYTES){ throw new Error('epub.too_large'); }
		return f.async('string');
	};
	const containerText = await read('META-INF/container.xml');
	if(!containerText){ throw new Error('epub.no_container'); }
	const container = parseXml(containerText, 'application/xml');
	const rootfile = container ? byLocalName(container, 'rootfile')[0] : null;
	const opfPath = rootfile ? `${rootfile.getAttribute('full-path') || ''}` : '';
	const opfText = opfPath ? await read(opfPath) : null;
	const opf = opfText ? parseXml(opfText, 'application/xml') : null;
	if(!opf){ throw new Error('epub.no_opf'); }
	const baseDir = opfPath.indexOf('/') >= 0 ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
	const manifest = {};
	byLocalName(opf, 'item').forEach((it)=>{ manifest[it.getAttribute('id')] = { href: it.getAttribute('href') || '', type: `${it.getAttribute('media-type') || ''}`.toLowerCase() }; });
	const spine = byLocalName(opf, 'itemref').map((r)=>manifest[r.getAttribute('idref')]).filter((m)=>m && m.href && (/x?html/.test(m.type) || /\.x?html?$/i.test(m.href))).slice(0, MAX_SPINE_ITEMS);
	if(!spine.length){ throw new Error('epub.no_opf'); }
	// 版权加密:加密清单里点到了正文文件(只加密字体的不算)
	const encText = await read('META-INF/encryption.xml');
	if(encText){
		const enc = parseXml(encText, 'application/xml');
		const locked = new Set((enc ? byLocalName(enc, 'cipherreference') : []).map((c)=>resolveEpubPath('', c.getAttribute('URI') || '')));
		if(spine.some((m)=>locked.has(resolveEpubPath(baseDir, m.href)))){ throw new Error('epub.encrypted'); }
	}
	const first = (name)=>{ const el = byLocalName(opf, name)[0]; return el ? `${el.textContent || ''}`.replace(/\s+/g, ' ').trim() : ''; };
	const out = [];
	let total = 0;
	let chapters = 0;
	for(const m of spine){
		// eslint-disable-next-line no-await-in-loop
		const text = await read(resolveEpubPath(baseDir, m.href));
		if(!text){ continue; }
		total += text.length;
		if(total > MAX_TOTAL_BYTES){ throw new Error('epub.too_large'); }
		const lines = xhtmlToLines(text);
		if(!lines.length){ continue; }
		chapters += lines.filter((l)=>/^#{1,3} /.test(l)).length ? 1 : 0;
		out.push(lines.join('\n\n'));
	}
	const body = out.join('\n\n').trim();
	if(!body.replace(/[#\s]/g, '')){ throw new Error('epub.empty'); }
	return { title: first('title'), author: first('creator'), text: body, chapters, chars: body.replace(/\s+/g, '').length };
}
