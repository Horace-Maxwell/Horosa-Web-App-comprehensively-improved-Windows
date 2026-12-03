// AI 回答里引的古籍原文,逐字核对:「原文」〔典N〕 → 引号里的字在第 N 条引文(用户从典籍引来的原文)里是否真有。
// 引文必须是来源里真实存在的片段。比对前去掉标点空白、外字编号统一成〓;
// 引号里用「…」省略的,拆成几截按先后各自找;繁简写法不同的(来源繁体、回答简体)再按繁体专用字折回简体比一次。
const STRIP = /[\s　，。、；：？！「」『』“”‘’（）()〔〕【】《》〈〉⦅⦆·,.;:?!'"—–-]/g;

export function normQuote(s){ return `${s || ''}`.replace(/&KR\d+;/g, '〓').replace(STRIP, ''); }

// 回 { ok: true | false | null, missing: [对不上的片段] };ok = null 表示引号里没有可核的字(太短)
export function checkQuote(quote, source, fold){
	const f = typeof fold === 'function' ? fold : (x)=>x;
	const frags = `${quote || ''}`.split(/…+|\.{3,}|⋯+/).map(normQuote).filter((x)=>x.length >= 2);
	if(!frags.length){ return { ok: null, missing: [] }; }
	// 两边都折回简体后在同一份文字里按先后找(只用一个位置指针:省略分开的几截必须照原文的先后出现)
	const srcF = f(normQuote(source));
	let pos = 0;
	const missing = [];
	frags.forEach((frag)=>{
		const ff = f(frag);
		const i = srcF.indexOf(ff, pos);
		if(i >= 0){ pos = i + ff.length; return; }
		missing.push(frag);
	});
	return { ok: missing.length === 0, missing };
}

// 回答原文里每一处〔典N〕(按出现先后),连同紧挨在它前面的「…」引文(没有就是 null)
export function citeMarksIn(text){
	const out = [];
	const re = /〔典(\d{1,6})〕/g;
	const s = `${text || ''}`;
	let m;
	while((m = re.exec(s))){
		const before = s.slice(Math.max(0, m.index - 600), m.index).replace(/[\s　*_]+$/, '');
		const q = /「([^「」]{1,500})」$/.exec(before);
		out.push({ n: Number(m[1]), quote: q ? q[1] : null });
	}
	return out;
}
