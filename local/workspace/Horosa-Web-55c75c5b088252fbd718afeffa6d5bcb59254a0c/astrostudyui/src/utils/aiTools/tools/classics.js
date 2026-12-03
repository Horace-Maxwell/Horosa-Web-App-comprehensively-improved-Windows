// AI 助手·典籍(玄学古籍书库):书目 / 全文检索 / 分卷正文。只读、零动作;
// 取数单源 services/dianji(与「典籍」页同一接口、同一缓存);正文按段编号、按字数上限分页。
// 每条结果都带出处(书名 / 作者 / 卷 / 段号 / 数字文本来源与许可):引用时照着写,不靠模型自己记。
import { fetchDianjiCatalog, fetchDianjiBook, fetchDianjiChapter, searchDianji, DIANJI_ERRORS } from '../../../services/dianji';
import { GUIDE, pageOf, OFFSET_PROP } from './_shared';
import { ensureNeutralMatcher, containsNeutral } from '../../scriptNeutralMatch';
import { listDianjiMarks } from '../../dianjiState';
import { dianjiReadingStatusText } from '../../dianjiText';

export const CLASSICS_LIST_LIMIT_MAX = 120;
export const CLASSICS_SEARCH_LIMIT_MAX = 100;
export const CLASSICS_SEARCH_PER_BOOK_MAX = 50;
const CLASSICS_SEARCH_CANDIDATES = 200;   // 与检索接口的单次上限一致
const gaiji = (t)=>t.replace(/&KR\d+;/g, '〓');   // 来源用编号(&KR1234;)代替的罕用字:给模型一个统一的占位字,不露编号
export const CLASSICS_READ_CHARS_MAX = 20000;
export const CLASSICS_LAYERS = ['reading', 'base'];
export const CLASSICS_VIEWS = ['books', 'categories', 'marks'];

function backendError(e, what){
	const code = `${(e && e.message) || e || ''}`;
	if(code === 'dianji.book.not_found' || code === 'dianji.chapter.not_found' || code === 'dianji.id.required'){
		return { ok: false, code: 'E_RECORD_NOT_FOUND', message: `${DIANJI_ERRORS[code]}${what ? `:${what}` : ''}`, hint: '书的 id 用 list_classics 查;卷号从 0 起,用 list_classics bookId=… 看卷目' };
	}
	return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: `典籍库没取到(${DIANJI_ERRORS[code] || code || '本机计算服务没有回应'})`, retryable: code !== 'dianji.data.missing' };
}
const bookCard = (b)=>({ id: b.id, title: b.title, author: b.author || '佚名', dynasty: b.dynasty || '', category: b.category, completeness: b.completenessLabel, chars: b.charCount, chapters: b.chapterCount });
const sourceLine = (s)=>(s ? `${s.name}${s.retrieved ? `(${s.retrieved} 取)` : ''} · ${s.license}` : '');

export const listClassicsTool = {
	name: 'list_classics',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	cacheable: true,
	timeoutMs: 30000,
	description: `列出「典籍」书库(内置的公版玄学古籍:有文字的可读可搜;另有一批是原书影印本(正文没有录入)):view=books 书目(可按 category 门类、query 书名或作者筛,繁简都认)· categories 各门类有几种 · marks 用户在典籍页收的摘句。给 bookId = 这一本的来历(底本、完整程度、数字文本来源与许可、注意事项)与卷目(卷号从 0 起)。正文用 read_classic,按词句找原文用 search_classics。${GUIDE}:用户问「有哪些书 / 某书有没有 / 某书有几卷」时调用。`,
	inputSchema: {
		type: 'object', additionalProperties: false,
		properties: {
			view: { type: 'string', enum: CLASSICS_VIEWS, default: 'books' },
			bookId: { type: 'string', minLength: 1, maxLength: 80, description: '给了它就回这一本的详情与卷目(其余筛选不看)' },
			category: { type: 'string', maxLength: 20, description: '门类(如 八字、堪舆、七政四余;可取值用 view=categories 看)' },
			query: { type: 'string', maxLength: 40, description: '书名或作者里含的字(繁简都认)' },
			limit: { type: 'integer', minimum: 1, maximum: CLASSICS_LIST_LIMIT_MAX, default: 60 },
			offset: OFFSET_PROP,
		},
	},
	outputSchema: { type: 'object', required: ['view'], properties: { view: { type: 'string' }, items: { type: 'array', items: { type: 'object' } }, book: { type: 'object' }, total: { type: 'integer' }, offset: { type: 'integer' }, nextOffset: { type: ['integer', 'null'] } } },
	async run(args){
		const limit = args.limit || 60;
		if(args.bookId){
			let d;
			try{ d = await fetchDianjiBook(`${args.bookId}`.trim()); }catch(e){ return backendError(e, `${args.bookId}`.slice(0, 60)); }
			const page = pageOf(d.chapters || [], limit, args.offset);
			return { ok: true, summary: `《${d.title}》${(d.chapters || []).length} 卷`, data: {
				view: 'book',
				book: { ...bookCard(d), edition: d.edition || '', editionNote: d.editionNote || '', caveats: d.caveats || [], source: sourceLine(d.source), sourceUrl: (d.source && d.source.url) || '',
					punctuation: dianjiReadingStatusText(d.readingStatus, true),
					...(d.figureCount ? { figures: `原书图 ${d.figureCount} 幅,本库只留图注` } : {}) },
				items: page.rows.map((c)=>({ chapter: c.idx, title: c.title, chars: c.charCount })), total: page.total, offset: page.offset, nextOffset: page.nextOffset,
			} };
		}
		const view = args.view || 'books';
		if(view === 'marks'){
			// 只给内置书里的摘句:用户自己藏书里摘的是他的私人文档内容,不从这条只读通道出去(只报条数)
			const all = listDianjiMarks();
			const own = all.filter((m)=>m.mine).length;
			const page = pageOf(all.filter((m)=>!m.mine), limit, args.offset);
			return { ok: true, summary: `摘句 ${page.total} 条`, data: { view, items: page.rows.map((m)=>({ bookId: m.book, title: m.title, chapter: m.chapter, chapterTitle: m.chapterTitle || '', paragraph: m.paragraph, text: m.text, at: Number(m.ts) > 0 ? new Date(+m.ts).toISOString() : '' })), total: page.total, offset: page.offset, nextOffset: page.nextOffset,
				...(own ? { ownBookMarks: own, note: `另有 ${own} 条摘自用户自己的藏书,不在这里给` } : {}) } };
		}
		let cat;
		try{ cat = await fetchDianjiCatalog(); }catch(e){ return backendError(e); }
		if(view === 'categories'){
			return { ok: true, summary: `典籍 ${cat.categories.length} 个门类`, data: { view, items: cat.categories.map((c)=>({ category: c.name, books: c.count })), total: cat.categories.length, offset: 0, nextOffset: null, totals: { books: cat.totals.books, chars: cat.totals.chars } } };
		}
		await ensureNeutralMatcher();
		const q = `${args.query || ''}`.trim();
		const wantCat = `${args.category || ''}`.trim();
		if(wantCat && !cat.categories.some((c)=>c.name === wantCat)){
			return { ok: false, code: 'E_ARGS_INVALID', message: `没有「${wantCat}」这个门类`, hint: `可用:${cat.categories.map((c)=>c.name).join('、')}` };
		}
		const rows = cat.books.filter((b)=>(!wantCat || b.category === wantCat) && (!q || containsNeutral(`${b.title} ${b.author || ''}`, q)));
		const page = pageOf(rows, limit, args.offset);
		return { ok: true, summary: `典籍 ${page.total} 种`, data: { view, items: page.rows.map(bookCard), total: page.total, offset: page.offset, nextOffset: page.nextOffset } };
	},
};

export const searchClassicsTool = {
	name: 'search_classics',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	cacheable: true,
	timeoutMs: 30000,
	description: `在「典籍」书库(公版玄学古籍)的正文里找词句:一段一条,回书、卷、段号、所属篇名、原书页码、是否在小注里、这段共几处与前后文;繁简都认(搜「羊刃」也出「陽刃」)。两三个字的词比整句好找。可限定 category 门类 / eras 时代 / bookId 一本书;bodyOnly 只搜正文不搜小注;sort 按相关度(缺省)/ 年代 / 书序。另回各门类、各时代的命中段数(好决定往哪缩小)。命中处的完整上下文用 read_classic(bookId + chapter + paragraph)读。${GUIDE}:用户问「某说法出自哪本书」「古籍里怎么讲某词」,或要给论断找原文依据时调用。`,
	inputSchema: {
		type: 'object', additionalProperties: false, required: ['query'],
		properties: {
			query: { type: 'string', minLength: 1, maxLength: 40, description: '要找的词句(原文里连续出现的字)' },
			category: { type: 'string', maxLength: 20 },
			eras: { type: 'array', maxItems: 7, items: { type: 'string', enum: ['先秦两汉', '魏晋南北朝', '隋唐五代', '宋辽金元', '明', '清', '年代待考'] }, description: '只在这几个时代的书里找' },
			bookId: { type: 'string', maxLength: 80 },
			bodyOnly: { type: 'boolean', default: false, description: '只搜正文,不搜双行小注与注文段' },
			sort: { type: 'string', enum: ['relevance', 'era', 'book'], default: 'relevance' },
			limit: { type: 'integer', minimum: 1, maximum: CLASSICS_SEARCH_LIMIT_MAX, default: 30, description: '总共至多回多少处' },
			perBook: { type: 'integer', minimum: 1, maximum: CLASSICS_SEARCH_PER_BOOK_MAX, default: 3, description: '每本书至多回多少处(该书命中总数另给)' },
		},
	},
	outputSchema: { type: 'object', required: ['query', 'totalHits', 'items'], properties: { query: { type: 'string' }, queries: { type: 'array', items: { type: 'string' } }, totalHits: { type: 'integer' }, bookHits: { type: 'integer' }, truncated: { type: 'boolean' },
		items: { type: 'array', items: { type: 'object', required: ['bookId', 'title', 'chapter', 'paragraph', 'text'] } }, books: { type: 'array', items: { type: 'object' } } } },
	async run(args){
		const q = `${args.query || ''}`.trim();
		if(!q){ return { ok: false, code: 'E_ARGS_INVALID', message: 'query 不能为空' }; }
		let r;
		const limit = args.limit || 30;
		const perBook = args.perBook || 3;
		// 检索接口一段一条、不按书封顶;每本书至多几处在这里截 —— 封顶会截掉时多取一些候选,才凑得满 limit
		const ask = perBook >= limit ? limit : CLASSICS_SEARCH_CANDIDATES;
		try{ r = await searchDianji({ q, category: args.category ? `${args.category}`.trim() : '', book: args.bookId ? `${args.bookId}`.trim() : '', eras: Array.isArray(args.eras) ? args.eras : [], bodyOnly: !!args.bodyOnly, sort: args.sort || 'relevance', limit: ask, perBook }); }
		catch(e){ return backendError(e, args.bookId ? `${args.bookId}`.slice(0, 60) : ''); }
		const tidy = (t)=>gaiji(`${t || ''}`).replace(/[\s　]+/g, ' ');
		// 新接口一段一条(hits);旧接口按书归组(books[].items)—— 两种回包都认
		const perBookSeen = {};
		const capped = Array.isArray(r.hits) ? r.hits.filter((h)=>{ const k = `${h.bookId}`; perBookSeen[k] = (perBookSeen[k] || 0) + 1; return perBookSeen[k] <= perBook; }).slice(0, limit) : null;
		const items = capped ? capped.map((h)=>({ bookId: h.bookId, title: h.bookTitle, category: h.category, era: h.era, chapter: h.chapter, chapterTitle: h.chapterTitle || '', paragraph: h.paragraph,
			...(h.head ? { section: h.head } : {}), ...(h.page ? { page: h.page } : {}), ...(h.inNote ? { inNote: true } : {}), ...(h.count > 1 ? { hitsInParagraph: h.count } : {}),
			text: `…${tidy(h.before)}【${h.match}】${tidy(h.after)}…` })) : [];
		if(!capped){ (r.books || []).forEach((g)=>(g.items || []).forEach((it)=>items.push({ bookId: g.id, title: g.title, category: g.category, chapter: it.chapter, chapterTitle: it.chapterTitle || '', paragraph: it.paragraph, text: `…${tidy(it.before)}【${it.match}】${tidy(it.after)}…` }))); }
		const f = r.facets || {};
		return { ok: true, summary: `典籍检索「${q}」:${r.bookHits} 本书 ${r.totalHits} 处`, data: {
			query: q, queries: r.queries || [q], totalHits: r.totalHits || 0, totalParagraphs: r.totalParas || items.length, bookHits: r.bookHits || 0,
			truncated: !!r.truncated || (capped ? items.length < (r.totalParas || r.hits.length) : false),   // 每本封顶、limit 截掉的也算没列全
			books: (r.books || []).map((g)=>({ bookId: g.id, title: g.title, category: g.category, hits: g.hits })), items,
			...((f.category || []).length ? { byCategory: f.category.map((x)=>({ category: x.name, paragraphs: x.count })) } : {}),
			...((f.era || []).length ? { byEra: f.era.map((x)=>({ era: x.name, paragraphs: x.count })) } : {}),
			...(!r.totalHits ? { hint: '没有命中:换一种写法(异体字、别称),或用更短的词;书名与作者用 list_classics query=… 找' } : {}),
		} };
	},
};

export const readClassicTool = {
	name: 'read_classic',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	cacheable: true,
	timeoutMs: 30000,
	description: `读「典籍」书库里一本书的一卷正文:bookId(用 list_classics 查)+ chapter(卷号,从 0 起)。按段回,每段带段号;paragraph 指定从第几段起(search_classics 命中的段号可直接用),maxChars 封顶,没读完回 nextParagraph。layer=reading 是加了句读分段的阅读层(缺省),base 是底本层(不加句读的原貌;核对用)。回包带 citation(书名 · 作者 · 卷 · 数字文本来源与许可):引用原文时照它写出处。${GUIDE}:需要古籍原文作依据、或用户要看某书某卷时调用。`,
	inputSchema: {
		type: 'object', additionalProperties: false, required: ['bookId'],
		properties: {
			bookId: { type: 'string', minLength: 1, maxLength: 80 },
			chapter: { type: 'integer', minimum: 0, maximum: 5000, default: 0, description: '卷号(从 0 起;卷目用 list_classics bookId=… 看)' },
			paragraph: { type: 'integer', minimum: 0, maximum: 100000, default: 0, description: '从第几段起(从 0 起)' },
			layer: { type: 'string', enum: CLASSICS_LAYERS, default: 'reading' },
			maxChars: { type: 'integer', minimum: 200, maximum: CLASSICS_READ_CHARS_MAX, default: 6000 },
		},
	},
	outputSchema: { type: 'object', required: ['bookId', 'chapter', 'paragraphs', 'citation'], properties: { bookId: { type: 'string' }, title: { type: 'string' }, chapter: { type: 'integer' }, chapterTitle: { type: 'string' }, chapters: { type: 'integer' }, layer: { type: 'string' },
		paragraphs: { type: 'array', items: { type: 'object', required: ['n', 'text'] } }, paragraphCount: { type: 'integer' }, nextParagraph: { type: ['integer', 'null'] }, nextChapter: { type: ['integer', 'null'] }, citation: { type: 'string' } } },
	async run(args){
		const id = `${args.bookId}`.trim();
		const idx = Number.isInteger(args.chapter) ? args.chapter : 0;
		const layer = args.layer === 'base' ? 'base' : 'reading';
		let book; let ch;
		try{ book = await fetchDianjiBook(id); ch = await fetchDianjiChapter(id, idx, layer); }
		catch(e){ return backendError(e, `${id.slice(0, 60)} 第 ${idx} 卷`); }
		if(book.layout === 'scan'){ return { ok: false, code: 'E_ARGS_INVALID', message: `《${book.title}》只有影印本(原书扫描页),正文尚未录入,没有可读的文字`, hint: '请用户在典籍页翻看影印本;或换一本有文字的书' }; }
		const all = (layer === 'base' ? ch.base : ch.reading) || [];
		// 每段落在原书哪一页(阅读层;按原书行款转录的书才有页码)
		const pageOf = [];
		if(layer === 'reading' && Array.isArray(ch.blocks)){ let pg = ch.firstPage || ''; ch.blocks.forEach((b)=>{ const pb = Array.isArray(b.pb) ? b.pb : []; if(pb.length && pb[0][0] === 0){ pg = pb[0][1]; } pageOf.push(pg); if(pb.length){ pg = pb[pb.length - 1][1]; } }); }
		const from = Math.max(0, Number.isInteger(args.paragraph) ? args.paragraph : 0);
		if(from > 0 && from >= all.length){ return { ok: false, code: 'E_ARGS_INVALID', message: `这一卷只有 ${all.length} 段(段号 0 到 ${Math.max(0, all.length - 1)})`, hint: '把 paragraph 调到范围内' }; }
		const max = args.maxChars || 6000;
		const out = []; let used = 0; let cut = false; let rare = false;
		for(let i = from; i < all.length; i += 1){
			const text = gaiji(`${all[i] || ''}`);
			if(/〓/.test(text)){ rare = true; }
			if(out.length && used + text.length > max){ break; }
			if(!out.length && text.length > max){ out.push({ n: i, text: `${text.slice(0, max)}…`, truncated: true }); used = max; cut = true; break; }   // 单段就超上限:截断并标出,不整段不给
			out.push({ n: i, text, ...(pageOf[i] ? { page: pageOf[i] } : {}) }); used += text.length;
		}
		const last = out.length ? out[out.length - 1].n : from - 1;
		const total = (book.chapters || []).length;
		const citation = `《${book.title}》${book.author ? ` ${[book.dynasty, book.author].filter(Boolean).join(' · ')}` : ''} · ${ch.title || `第 ${idx + 1} 卷`} · 数字文本:${sourceLine(book.source)}`;
		return { ok: true, summary: `《${book.title}》${ch.title || ''} 第 ${from}–${last} 段`, data: {
			bookId: id, title: book.title, chapter: idx, chapterTitle: ch.title || '', chapters: total, layer, paragraphs: out, paragraphCount: all.length,
			...(Array.isArray(ch.outline) && ch.outline.length ? { sections: ch.outline.slice(0, 200).map((h)=>({ title: h.t, paragraph: h.para, level: h.lv })) } : {}),
			nextParagraph: last + 1 < all.length ? last + 1 : null, nextChapter: idx + 1 < total ? idx + 1 : null, citation,
			...(rare ? { rareChars: '〓 = 来源用编号代替、显示不出的罕用字(原书有字,不是缺文)' } : {}),
			...(cut ? { note: `第 ${from} 段超过 ${max} 字,已截断;调大 maxChars(上限 ${CLASSICS_READ_CHARS_MAX})读全` } : {}),
			...(layer === 'reading' && book.readingStatus === 'machine-punctuated-initial' ? { punctuation: '这本书的句读由机器初步添加,未经逐字人工校对;逐字引用请用 layer=base 对照' } : {}),
		} };
	},
};
