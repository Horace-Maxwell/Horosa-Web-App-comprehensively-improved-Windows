// 典籍出处的写法(单一出处:复制带出处、批注导出、AI 回答的出处卡、导出对话的脚注都用它)。
// 三种:
//   short  简短   《三命通會》卷三〈論羊刃〉,叶55b
//   gbt    GB/T 7714-2015《信息与文献 参考文献著录规则》的专著著录:作者. 书名: 卷次[M]. 版本. 数字文本来源, 许可. 叶码.
//   note   学术脚注(中文论文引古籍的通行写法):〔朝代〕作者:《书名》卷次〈篇名〉,版本,叶码。
// 缺的项就不写(维基文库本没有叶码;自己加的书没有版本),不写「无」也不留空括号。
export const DIANJI_CITE_FORMATS = Object.freeze(['short', 'gbt', 'note']);
export const DIANJI_CITE_FORMAT_LABELS = Object.freeze({ short: '简短', gbt: 'GB/T 7714', note: '学术脚注' });

// 页号「001-55b」→「叶55b」;认不出就原样
export function leafText(page){
	const m = /^(\d+)-(\d+[ab])$/.exec(`${page || ''}`);
	if(m){ return `叶${m[2].replace(/^0+/, '')}`; }
	return page ? `${page}` : '';
}

// 底本说明里去掉来源的内部代号(WYG / HFL 这类)与重复项,留给读者看的版本名
export function editionText(edition){
	const seen = [];
	`${edition || ''}`.split(/\s*·\s*/).forEach((x)=>{
		const t = x.replace(/[【】]/g, '').trim();
		if(!t || /^[A-Za-z0-9_-]+$/.test(t) || /Repository|維基|维基|Wikisource/i.test(t)){ return; }
		if(seen.indexOf(t) < 0){ seen.push(t); }
	});
	return seen.slice(0, 2).join(' · ');
}

// src = { title, author, dynasty, chapterTitle, head(篇名), edition, page, sourceName, license, mine }
export function formatDianjiCitation(src, format = 'short'){
	const s = src || {};
	const title = `${s.title || ''}`.trim();
	const juan = `${s.chapterTitle || ''}`.trim();
	const head = `${s.head || ''}`.trim();
	const leaf = leafText(s.page);
	const ed = s.mine ? '' : editionText(s.edition);
	const author = `${s.author || ''}`.replace(/（舊題）|\(舊題\)/, '').trim();
	const old = /舊題/.test(`${s.author || ''}`);
	if(format === 'gbt'){
		const who = author ? `${old ? '舊題' : ''}${author}. ` : '';
		const tail = [ed, s.sourceName ? `数字文本: ${s.sourceName}${s.license ? `, ${s.license}` : ''}` : '', leaf].filter(Boolean).join('. ');
		return `${who}${title}${juan ? `: ${juan}` : ''}[M]${tail ? `. ${tail}` : ''}.`;
	}
	if(format === 'note'){
		const who = author ? `${s.dynasty ? `〔${`${s.dynasty}`.replace(/[傳传刊輯辑].*$/, '').slice(0, 4)}〕` : ''}${old ? '舊題' : ''}${author}:` : '';
		const body = `《${title}》${juan}${head ? `〈${head}〉` : ''}`;
		return `${who}${body}${[ed, leaf].filter(Boolean).map((x)=>`,${x}`).join('')}。`;
	}
	return `《${title}》${juan}${head ? `〈${head}〉` : ''}${leaf ? `,${leaf}` : ''}`;
}

// 复制带出处:原文 + 换行 + 出处(按所选写法)
export function quoteWithCitation(text, src, format = 'short'){
	const body = `${text || ''}`.trim();
	return `「${body}」\n—— ${formatDianjiCitation(src, format)}`;
}
