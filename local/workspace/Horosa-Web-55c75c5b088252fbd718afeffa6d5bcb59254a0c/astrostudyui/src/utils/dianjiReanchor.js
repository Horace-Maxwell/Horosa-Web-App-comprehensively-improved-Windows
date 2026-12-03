// 按原文找回段落:段号只在「同一份书库」里稳定(书库重建可能拆段 / 并段 / 重新标点),
// 整段收藏、引文(〔典N〕)、跳到某一段都记着原文,段号对不上时按原文由近及远找回,找不回如实报「找不到」(不乱挂)。
// 与批注的锚点找回(dianjiNotes.resolveAnchor,W3C Web Annotation Text Quote Selector 的做法)同一思路;这里对的是整段。

// 比对用的写法:去掉空白与转录里的加粗记号(引文正文按 classifyParagraph 去过 **)
export function anchorNorm(s){ return `${s == null ? '' : s}`.replace(/\*\*/g, '').replace(/\s+/g, ''); }

const MIN_LEN = 8;   // 短于 8 字的段(篇名、一两句口诀)不拿来按原文认 —— 一卷里同样的短句常有好几处

// 由近及远的段号顺序(先原段)
function nearOrder(at, n){
	const out = [];
	if(at >= 0 && at < n){ out.push(at); }
	for(let d = 1; d < n; d += 1){ if(at - d >= 0 && at - d < n){ out.push(at - d); } if(at + d < n && at + d >= 0){ out.push(at + d); } }
	return out;
}

// 记的是一段的开头(整段收藏记前 240 字):那一段以它开头 = 对得上;一段拆成几段时,新的头一段是记下原文的开头也算
// 回 { para, status }:status = 'exact' · 'moved' · 'lost' · 'unknown'(没记原文,只能信段号)
export function reanchorByHead(texts, para, head){
	const list = Array.isArray(texts) ? texts : [];
	const want = anchorNorm(head);
	if(!want){ return { para, status: 'unknown' }; }
	const fits = (i)=>{
		const t = anchorNorm(list[i]);
		if(!t){ return false; }
		if(t.startsWith(want)){ return true; }
		return t.length >= MIN_LEN && want.startsWith(t);
	};
	if(Number.isInteger(para) && fits(para)){ return { para, status: 'exact' }; }
	if(want.length < MIN_LEN){ return { para, status: 'lost' }; }
	const order = nearOrder(Number.isInteger(para) ? para : 0, list.length);
	for(let k = 0; k < order.length; k += 1){ if(order[k] !== para && fits(order[k])){ return { para: order[k], status: 'moved' }; } }
	return { para, status: 'lost' };
}

// 引文资料的正文部分:去掉开头的【出处】一行、去掉「问 AI」带的【问到的是这几个字】尾巴
export function citeBodyOf(text){
	const s = `${text || ''}`;
	const i = s.indexOf('\n\n');
	let body = /^【出处】/.test(s) && i >= 0 ? s.slice(i + 2) : s;
	const tail = body.indexOf('\n\n【问到的是这几个字】');
	if(tail >= 0){ body = body.slice(0, tail); }
	return body;
}

// 引文正文的头一段开头(打开引文时按它找回那一段)
export function citeHeadOf(text){ return citeBodyOf(text).split('\n\n')[0].slice(0, 240); }

// 引了从 from 到 to 这几段、引文正文是 body:几段原文都还在正文里 = 对得上;否则找正文里含着的那一串连着的段(离 from 最近的)
// 回 { from, to, status }
export function reanchorRange(texts, from, to, body){
	const list = Array.isArray(texts) ? texts : [];
	const b = anchorNorm(citeBodyOf(body));
	if(!b){ return { from, to, status: 'unknown' }; }
	const inBody = (i)=>{ const t = anchorNorm(list[i]); return !!t && b.indexOf(t) >= 0; };
	const span = Math.max(0, to - from);
	let ok = Number.isInteger(from) && from >= 0 && to < list.length;
	for(let p = from; ok && p <= to; p += 1){ if(!inBody(p)){ ok = false; } }
	if(ok){ return { from, to, status: 'exact' }; }
	// 找回:正文里含着、够长(≥ 8 字)的段;从离 from 最近的起往后连着数,连着的段数与原来相同(拆段后可能多一两段,取含着的那一串)
	const order = nearOrder(Number.isInteger(from) ? from : 0, list.length);
	for(let k = 0; k < order.length; k += 1){
		const s = order[k];
		if(anchorNorm(list[s]).length < MIN_LEN || !inBody(s)){ continue; }
		let e = s;
		while(e + 1 < list.length && inBody(e + 1) && e - s < span + 2){ e += 1; }
		let s0 = s;
		while(s0 - 1 >= 0 && inBody(s0 - 1) && e - s0 < span + 2){ s0 -= 1; }
		return { from: s0, to: e, status: 'moved' };
	}
	return { from, to, status: 'lost' };
}

// 同一定位键下,旧引文的正文与现在这几段对不上了(书库重建后段号落到了别的文字上):旧的那条要退役,不能拿来当这一段的引文
export function citeTextDiffers(oldText, newText){
	const a = anchorNorm(citeBodyOf(oldText));
	const b = anchorNorm(citeBodyOf(newText));
	return !!a && !!b && a !== b;
}

// 恢复备份时并进来的一条引文资料(本机已有的同 id 那条照旧保本机,不走这里):
//   · 定位键与本机某条相同:原文也相同 = 同一处引文(不再并进来,编号认本机那条);原文不同 = 并进来的这条退役(键后加「:r编号」)
//   · 编号与本机别的引文撞了:换一个新号(〔典N〕在一台机器上必须一号一条)
// local = 本机现有资料;nextNo() = 取一个没用过的新号。回 { action: 'put' | 'skip', rec, citeNo }:citeNo = 这条引文在本机认的号
export function reconcileRestoredCite(rec, local, nextNo){
	if(!rec || !rec.citeKey){ return { action: 'put', rec, citeNo: rec ? rec.citeNo : undefined }; }
	const list = Array.isArray(local) ? local : [];
	const sameKey = list.find((m)=>m && m.id !== rec.id && m.citeKey === rec.citeKey) || null;
	if(sameKey && !citeTextDiffers(sameKey.extractedText, rec.extractedText)){ return { action: 'skip', rec: null, citeNo: sameKey.citeNo }; }
	let out = rec;
	if(Number.isInteger(out.citeNo) && list.some((m)=>m && m.id !== rec.id && m.citeNo === out.citeNo)){ out = { ...out, citeNo: nextNo() }; }
	if(sameKey){ out = { ...out, citeKey: `${rec.citeKey}:r${Number.isInteger(out.citeNo) ? out.citeNo : 0}` }; }
	return { action: 'put', rec: out, citeNo: out.citeNo };
}
// 对话里的〔典N〕按换过的号改写(只改并进来的那几条消息;map = { 旧号: 新号 })
export function renumberCiteMarks(text, map){
	if(typeof text !== 'string' || !map || !Object.keys(map).length){ return text; }
	return text.replace(/〔典(\d{1,6})〕/g, (all, n)=>(map[n] !== undefined && `${map[n]}` !== n ? `〔典${map[n]}〕` : all));
}
