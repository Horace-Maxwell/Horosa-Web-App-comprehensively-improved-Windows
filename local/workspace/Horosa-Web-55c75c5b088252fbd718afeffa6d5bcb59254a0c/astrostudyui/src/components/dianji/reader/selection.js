// 读者在正文里选中的一段字 → 批注锚点(第几段 + 段内起止字位,字位按 blocks.sourceText 数)。
// 换算规则与渲染一一对应:页码标记 / 朱批旁批([data-skip])不算字;外字〓按它在原文里占的字位算([data-src-len]);
// 歌诀块每换一行([data-line])算一个换行符。只认一段之内:选区跨了段,截到起点那一段的末尾。

// 从段落正文容器开头到某个位置,一共是原文的第几个字
export function sourceOffsetIn(body, node, offset){
	if(!body || !node || typeof document === 'undefined' || !body.contains(node)){ return null; }
	const r = document.createRange();
	r.setStart(body, 0);
	try{ r.setEnd(node, offset); }catch(e){ return null; }
	return fragLen(r.cloneContents(), { lines: 0 });
}

function fragLen(root, st){
	let n = 0;
	const kids = root.childNodes || [];
	for(let i = 0; i < kids.length; i += 1){
		const c = kids[i];
		if(c.nodeType === 3){ n += c.nodeValue.length; continue; }
		if(c.nodeType !== 1){ continue; }
		if(c.hasAttribute && c.hasAttribute('data-skip')){ continue; }
		if(c.hasAttribute && c.hasAttribute('data-src-len')){ if(c.textContent){ n += Number(c.getAttribute('data-src-len')) || 1; } continue; }
		if(c.hasAttribute && c.hasAttribute('data-line')){ if(st.lines > 0){ n += 1; } st.lines += 1; }
		n += fragLen(c, st);
	}
	return n;
}

// 当前选区 → { para, start, end } | null(没选、选在正文之外、选了空)
export function selectionAnchor(container){
	if(typeof window === 'undefined' || !window.getSelection){ return null; }
	const sel = window.getSelection();
	if(!sel || sel.rangeCount === 0 || sel.isCollapsed){ return null; }
	const range = sel.getRangeAt(0);
	const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
	const pEl = startEl && startEl.closest ? startEl.closest('[data-p]') : null;
	if(!pEl || (container && !container.contains(pEl))){ return null; }
	const body = pEl.querySelector('.dianji-p-body');
	if(!body || !body.contains(range.startContainer)){ return null; }
	const para = Number(pEl.getAttribute('data-p'));
	const start = sourceOffsetIn(body, range.startContainer, range.startOffset);
	let end;
	if(body.contains(range.endContainer)){ end = sourceOffsetIn(body, range.endContainer, range.endOffset); }
	else{ end = sourceOffsetIn(body, body, body.childNodes.length); }   // 跨段:截到这一段末尾
	if(start === null || end === null || !Number.isInteger(para) || end <= start){ return null; }
	return { para, start, end };
}

// 选区在某一段(el)之内的原文字:页码标记 / 旁批([data-skip])不算;跨段截到这一段末尾(与引文存下的那一段一致,
// 否则带进页码小字或下一段的字,AI 照抄后逐字核对会把真引文判成对不上)
export function selectionPlainWithin(el){
	if(typeof window === 'undefined' || !window.getSelection || !el){ return ''; }
	const sel = window.getSelection();
	if(!sel || sel.rangeCount === 0 || sel.isCollapsed){ return ''; }
	const range = sel.getRangeAt(0).cloneRange();
	if(!el.contains(range.startContainer)){ return ''; }
	if(!el.contains(range.endContainer)){ try{ range.setEnd(el, el.childNodes.length); }catch(e){ return ''; } }
	const frag = range.cloneContents();
	if(frag.querySelectorAll){ frag.querySelectorAll('[data-skip]').forEach((n)=>{ if(n.parentNode){ n.parentNode.removeChild(n); } }); }
	return `${frag.textContent || ''}`;
}

export function clearSelection(){
	try{ const s = window.getSelection && window.getSelection(); if(s){ s.removeAllRanges(); } }catch(e){ /* 无选区 */ }
}
