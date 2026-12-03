// 典籍正文字形显示(阅读设置单列一项;与界面简繁切换无关):原文 / 简体 / 繁体。
// 原文保真:存储、检索、划线批注的字位、引用、出处、发给 AI 一律用原文,这里只换屏上显示的字形。
// 简体:OpenCC 繁 → 简(香港 → 大陆档;台湾档会把「著龜」转成「着龟」)。「乾」在术数古籍里几乎都是乾卦之乾,
//   转换前护住不转(OpenCC 把单用的「乾」转成「干」,「乾為天」成「干为天」;通书数据生成时同样逐处复原)。
// 繁体:与玄学史古籍原文同一档(scriptConvert/hantConverter.toHantClassic:通用词典 + 术数用字逐位校正,「范 / 里」保留原字)。
// 字数不变:整段换出来长度与原文不等时退回逐字换(换出来不是一个字的保留原字)—— 划线、查找高亮、段内字位都按原文数,长度必须一致。
// 两份词典都按需异步加载(繁 → 简约 65 KB;简 → 繁与界面繁体共用一份)。

export const DIANJI_SCRIPT_VIEWS = Object.freeze([
	{ value: 'orig', label: '原文' },
	{ value: 'hans', label: '简体' },
	{ value: 'hant', label: '繁体' },
]);
export function normalizeScriptView(v){ return DIANJI_SCRIPT_VIEWS.some((x)=>x.value === v) ? v : 'orig'; }

const HAN_RE = /[㐀-鿿豈-﫿]/;
// 繁 → 简时护住的字:按这个字把整段切开、逐截换、再原样接回(不用私用区占位 —— 用户自己的书里本就可能有私用区字,占位会把它们变成「乾」)
const KEEP_HANS = ['乾'];

// 整段换,长度不等就逐字换(保证字位不变)
export function lengthSafe(conv){
	return (s)=>{
		if(!s){ return s; }
		const out = conv(s);
		if(out.length === s.length){ return out; }
		let r = '';
		for(let i = 0; i < s.length; i += 1){
			const ch = s[i];
			const c = HAN_RE.test(ch) ? conv(ch) : ch;
			r += c.length === 1 ? c : ch;
		}
		return r;
	};
}

function protectedT2s(raw){
	const conv = (s, k)=>{
		if(k >= KEEP_HANS.length){ return s ? raw(s) : s; }
		const ch = KEEP_HANS[k];
		return s.indexOf(ch) < 0 ? conv(s, k + 1) : s.split(ch).map((part)=>conv(part, k + 1)).join(ch);
	};
	return (s)=>conv(s, 0);
}

const loaded = {};
const caches = { hans: new Map(), hant: new Map() };
const CACHE_LIMIT = 8000;
function cached(view, fn){
	return (s)=>{
		const str = `${s === undefined || s === null ? '' : s}`;
		if(!str || !HAN_RE.test(str)){ return str; }
		const c = caches[view];
		const hit = c.get(str);
		if(hit !== undefined){ return hit; }
		const out = fn(str);
		if(c.size >= CACHE_LIMIT){ c.clear(); }
		c.set(str, out);
		return out;
	};
}

// 取某一档的换字函数(Promise;orig / 加载失败 → null = 显示原文)
export function loadDianjiScriptView(view){
	const v = normalizeScriptView(view);
	if(v === 'orig'){ return Promise.resolve(null); }
	if(!loaded[v]){
		loaded[v] = (v === 'hans'
			? import(/* webpackChunkName: "dianji-t2s" */ 'opencc-js/dist/umd/t2cn.js').then((m)=>{
				const O = (m && m.ConverterFactory) ? m : (m && m.default);
				return cached('hans', lengthSafe(protectedT2s(O.ConverterFactory(...O.Locale.from.hk, ...O.Locale.to.cn))));
			})
			: import(/* webpackChunkName: "script-hant" */ './scriptConvert/hantConverter').then((m)=>cached('hant', lengthSafe(m.toHantClassic))))
			.catch(()=>{ loaded[v] = null; return null; });
	}
	return loaded[v];
}

// 测试用:清缓存与已加载的档
export function __resetDianjiScriptViewForTests(){ Object.keys(loaded).forEach((k)=>{ delete loaded[k]; }); caches.hans.clear(); caches.hant.clear(); }
