// 导出对话(Word / PDF / Markdown / 纯文本)时,回答里的〔典N〕换成上标注号,每条回答末尾附「引文出处」:
// 注号按这条回答里第一次出现的先后编(同一条引文再出现用同一个号),出处按典籍页「Aa」里选的写法(简短 / GB/T 7714 / 学术脚注)。
// 做法同通行的注释体例与文献管理软件插入文档时生成的注释。citeOf(N) → { name, src }(src 是出处字段,可缺)
import { formatDianjiCitation } from './dianjiCiteFormat';

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export function superscript(n){ return `${n}`.split('').map((d)=>SUP[Number(d)] || d).join(''); }

export function footnoteCitations(text, citeOf, format = 'short'){
	const s = `${text || ''}`;
	if(s.indexOf('〔典') < 0){ return s; }
	const order = [];
	const body = s.replace(/〔典(\d{1,6})〕/g, (all, num)=>{
		const n = Number(num);
		let k = order.indexOf(n);
		if(k < 0){ order.push(n); k = order.length - 1; }
		return superscript(k + 1);
	});
	const lines = order.map((n, i)=>{
		const c = typeof citeOf === 'function' ? citeOf(n) : null;
		const where = c ? (c.src ? formatDianjiCitation(c.src, format) : c.name) : '(这条引文已不在资料库里)';
		return `${superscript(i + 1)} ${where}`;
	});
	return `${body}\n\n——\n引文出处:\n${lines.join('\n')}`;
}
