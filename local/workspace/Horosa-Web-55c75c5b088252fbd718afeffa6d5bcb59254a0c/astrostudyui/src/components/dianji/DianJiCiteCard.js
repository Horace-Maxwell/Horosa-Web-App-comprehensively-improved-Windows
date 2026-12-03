import React from 'react';
import ReactDOM from 'react-dom';
import { fixedPopupFrame } from '../../utils/zoomDomain';
import { useEscapeClose } from '../../utils/useEscapeClose';

// 出处卡:AI 回答里的引文芯片〔典N〕悬停 / 键盘聚焦时弹出 —— 出处(书 · 卷 · 段)、逐字核对结果、原文摘录。
// 按 WCAG 2.2 SC 1.4.13(悬停或聚焦出现的内容):
//   · 可移上去:指针从芯片挪到卡上不消失(离开芯片后留一小段宽限再收);卡里的原文可以选中复制;
//   · 可收起:Esc 收起、不挪焦点、不挪指针(经全站 Esc 层栈,只关最上面这一层);收起后同一芯片要重新移入 / 聚焦才再出;
//   · 不自己消失:没有定时自动收起,直到指针离开芯片与卡、焦点离开芯片,或芯片不在了(回答重渲染)。
// 卡里没有可操作的控件(WAI-ARIA tooltip 模式:role=tooltip,芯片 aria-describedby 指向它);芯片本身就是打开原文的链接。
// 内容取自芯片上的 data-cite-*(utils/dianjiCiteLinks.linkDianjiCiteChips 写入),本组件只管弹出与定位;整页挂一个就够。
// 卡是 position:fixed、挂到 body(滚动栏里的 fixed 浮层会被 WebKit 合成层裁掉);锚点经 fixedPopupFrame 换到布局域再比(壳缩放下不错位)。

export const CITE_CARD_ID = 'dianji-cite-card';
export const CITE_CHIP_SELECTOR = '.dianji-cite-chip';
const SHOW_DELAY_MS = 300;    // 指针掠过不弹
const HIDE_GRACE_MS = 250;    // 从芯片挪到卡上的宽限
const CARD_W = 340;
const GAP = 6;
const EDGE = 12;

// 芯片上的数据 → 卡的内容
export function citeCardDataOf(el){
	if(!el || typeof el.getAttribute !== 'function'){ return null; }
	const n = el.getAttribute('data-cite-n') || '';
	return {
		n,
		state: el.getAttribute('data-cite-state') || 'plain',
		name: el.getAttribute('data-cite-name') || '',
		note: el.getAttribute('data-cite-note') || '',
		text: el.getAttribute('data-cite-text') || '',
		open: el.getAttribute('data-cite-open') === '1',
	};
}

// 卡的落位(布局域):默认在芯片下方、左缘对齐;下方放不下翻到上方;左右夹在视口内
export function citeCardPlacement(anchor, card, viewport){
	const vw = viewport.width;
	const vh = viewport.height;
	let left = Math.min(anchor.left, vw - card.width - EDGE);
	left = Math.max(EDGE, left);
	const below = anchor.bottom + GAP;
	const above = anchor.top - GAP - card.height;
	let top = below;
	let side = 'below';
	if(below + card.height > vh - EDGE && above >= EDGE){ top = above; side = 'above'; }
	else if(below + card.height > vh - EDGE){ top = Math.max(EDGE, vh - EDGE - card.height); }
	return { left: Math.round(left), top: Math.round(top), side };
}

const chipOf = (target)=>(target && typeof target.closest === 'function' ? target.closest(CITE_CHIP_SELECTOR) : null);

export default function DianJiCiteCard(){
	const [shown, setShown] = React.useState(null);   // { el, data }
	const [pos, setPos] = React.useState(null);
	const [maxW, setMaxW] = React.useState(CARD_W);   // 卡宽封顶按布局视口实量(不按整屏视口宽度的单位:壳缩放下那个单位不准)
	const cardRef = React.useRef(null);
	// 弹出状态(当前芯片、两个计时器、指针 / 焦点在哪)放在 ref 里:事件回调读到的永远是此刻的值,不随渲染换
	// focusEl = 此刻键盘焦点停在哪颗芯片上(不是「有没有芯片有焦点」:指针在别的芯片上晃过再离开,要回到有焦点的那颗)
	const stRef = React.useRef({ el: null, showT: 0, hideT: 0, overChip: false, overCard: false, focusEl: null, suppressed: null });

	const clearTimers = React.useCallback(()=>{
		const st = stRef.current;
		clearTimeout(st.showT); clearTimeout(st.hideT); st.showT = 0; st.hideT = 0;
	}, []);
	const hide = React.useCallback(()=>{
		const st = stRef.current;
		clearTimers();
		if(st.el){ try{ st.el.removeAttribute('aria-describedby'); }catch(e){ /* 已不在 */ } }
		st.el = null;
		setShown(null);
		setPos(null);
	}, [clearTimers]);
	const show = React.useCallback((el)=>{
		const st = stRef.current;
		clearTimers();
		if(!el || !el.isConnected || st.suppressed === el){ return; }
		const data = citeCardDataOf(el);
		if(!data || (!data.name && !data.note)){ return; }
		if(st.el && st.el !== el){ try{ st.el.removeAttribute('aria-describedby'); }catch(e){ /* 已不在 */ } }
		st.el = el;
		el.setAttribute('aria-describedby', CITE_CARD_ID);
		try{ setMaxW(Math.max(200, Math.min(CARD_W, fixedPopupFrame().viewportWidth - 2 * EDGE))); }catch(e){ /* 量不到:照缺省宽 */ }
		setShown({ el, data });
	}, [clearTimers]);
	const maybeHide = React.useCallback(()=>{
		const st = stRef.current;
		clearTimeout(st.hideT);
		st.hideT = setTimeout(()=>{
			if(st.overChip || st.overCard){ return; }
			// 焦点还在某颗芯片上:回到它的卡(指针刚才看的是别的芯片);焦点也不在了才收
			if(st.focusEl && st.focusEl.isConnected){ if(st.el !== st.focusEl){ show(st.focusEl); } return; }
			hide();
		}, HIDE_GRACE_MS);
	}, [hide, show]);

	React.useEffect(()=>{
		if(typeof document === 'undefined'){ return undefined; }
		const st = stRef.current;
		const onOver = (e)=>{
			const el = chipOf(e.target);
			if(!el){ return; }
			if(e.relatedTarget && el.contains(e.relatedTarget)){ return; }
			st.overChip = true;
			clearTimeout(st.hideT);
			if(st.el === el){ return; }
			clearTimeout(st.showT);
			// 已经开着另一张卡:直接换(在芯片间移动不再等);否则等一拍,指针掠过不弹
			if(st.el){ show(el); return; }
			st.showT = setTimeout(()=>show(el), SHOW_DELAY_MS);
		};
		const onOut = (e)=>{
			const el = chipOf(e.target);
			if(!el){ return; }
			if(e.relatedTarget && el.contains(e.relatedTarget)){ return; }
			st.overChip = false;
			if(st.suppressed === el){ st.suppressed = null; }
			clearTimeout(st.showT);
			if(st.el){ maybeHide(); }
		};
		const onFocusIn = (e)=>{
			const el = chipOf(e.target);
			if(!el){ return; }
			st.focusEl = el;
			show(el);
		};
		const onFocusOut = (e)=>{
			const el = chipOf(e.target);
			if(!el){ return; }
			if(st.focusEl === el){ st.focusEl = null; }
			if(st.suppressed === el){ st.suppressed = null; }
			if(st.el === el){ maybeHide(); }
		};
		// 点芯片 = 打开原文(抽屉 / 典籍页):卡先收起,同一芯片移出前不再弹(不挡住打开的原文)
		const onDown = (e)=>{
			const el = chipOf(e.target);
			if(!el){ return; }
			st.suppressed = el;
			hide();
		};
		document.addEventListener('mousedown', onDown);
		document.addEventListener('mouseover', onOver);
		document.addEventListener('mouseout', onOut);
		document.addEventListener('focusin', onFocusIn);
		document.addEventListener('focusout', onFocusOut);
		return ()=>{
			document.removeEventListener('mousedown', onDown);
			document.removeEventListener('mouseover', onOver);
			document.removeEventListener('mouseout', onOut);
			document.removeEventListener('focusin', onFocusIn);
			document.removeEventListener('focusout', onFocusOut);
			clearTimers();
		};
	}, [show, hide, maybeHide, clearTimers]);

	// Esc:收起、不挪焦点;同一芯片在指针移出 / 焦点离开前不再弹
	useEscapeClose(()=>{ const st = stRef.current; st.suppressed = st.el; hide(); }, !!shown);

	// 落位:先按卡的实际宽高放;滚动 / 窗口变了跟着芯片走;芯片不在了(回答重渲染)或滚出视口就收
	const place = React.useCallback(()=>{
		const el = stRef.current.el;
		const node = cardRef.current;
		if(!el || !node){ return; }
		if(!el.isConnected){ hide(); return; }
		const frame = fixedPopupFrame();
		const a = frame.rect(el.getBoundingClientRect());
		if(a.bottom < 0 || a.top > frame.viewportHeight){ hide(); return; }
		const p = citeCardPlacement(a, { width: node.offsetWidth || maxW, height: node.offsetHeight || 0 }, { width: frame.viewportWidth, height: frame.viewportHeight });
		setPos((old)=>(old && old.left === p.left && old.top === p.top && old.side === p.side ? old : p));
	}, [hide, maxW]);
	React.useLayoutEffect(()=>{ if(shown){ place(); } }, [shown, place]);
	React.useEffect(()=>{
		if(!shown || typeof window === 'undefined'){ return undefined; }
		let raf = 0;
		const onMove = ()=>{ if(raf){ return; } raf = (window.requestAnimationFrame || setTimeout)(()=>{ raf = 0; place(); }); };
		window.addEventListener('scroll', onMove, true);
		window.addEventListener('resize', onMove);
		// 回答重渲染会整段换掉芯片(不发任何事件):卡开着时看一眼芯片还在不在,不在就收
		const mo = typeof MutationObserver === 'function' ? new MutationObserver(()=>{ const el = stRef.current.el; if(el && !el.isConnected){ hide(); } }) : null;
		if(mo && document.body){ mo.observe(document.body, { childList: true, subtree: true }); }
		return ()=>{
			if(mo){ mo.disconnect(); }
			window.removeEventListener('scroll', onMove, true);
			window.removeEventListener('resize', onMove);
			if(raf){ (window.cancelAnimationFrame || clearTimeout)(raf); }
		};
	}, [shown, place, hide]);

	if(!shown || typeof document === 'undefined' || !document.body){ return null; }
	const d = shown.data;
	const style = pos ? { left: pos.left, top: pos.top, width: maxW } : { left: -9999, top: 0, visibility: 'hidden', width: maxW };
	return ReactDOM.createPortal(
		<div id={CITE_CARD_ID} ref={cardRef} role="tooltip" className={`dianji-cite-card is-${d.state}${pos ? ` is-${pos.side}` : ''}`} style={style}
			onMouseEnter={()=>{ stRef.current.overCard = true; clearTimeout(stRef.current.hideT); }}
			onMouseLeave={()=>{ stRef.current.overCard = false; maybeHide(); }}>
			<div className="dianji-cite-card-head"><b>典{d.n}</b>{d.name ? <span className="horosa-script-keep">{d.name}</span> : null}</div>
			{d.note ? <div className="dianji-cite-card-note">{d.note}</div> : null}
			{d.text ? <blockquote className="dianji-cite-card-text horosa-script-keep">{d.text}</blockquote> : null}
			<div className="dianji-cite-card-foot">{d.open ? '点芯片打开原文 · Esc 收起' : 'Esc 收起'}</div>
		</div>,
		document.body,
	);
}
