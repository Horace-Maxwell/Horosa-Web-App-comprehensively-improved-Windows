import React from 'react';
import { message } from 'antd';
import { XQButton, XQSegmented, XQState, XQInput, XQSwitch, XQModal, XQPopover } from '../xq-ui';
import XQIcon from '../xq-icons';
import { fetchDianjiBook, fetchDianjiChapter, dianjiErrorText } from '../../services/dianji';
import { AI_ANALYSIS_STORES, getStoreRecord } from '../../utils/aiAnalysisStore';
import { DIANJI_MARK_TEXT_MAX, touchDianjiRecent, setDianjiMark, relocateDianjiMarks, recentPositionOf } from '../../utils/dianjiState';
import { normalizeTypography, typographyStyle } from '../../utils/dianjiTypography';
import { loadDianjiScriptView } from '../../utils/dianjiScriptView';
import { offsetAlong, sizeAlong, scrollPosOf, setScrollPos, viewLenOf, scrollLenOf, isVerticalBox } from './reader/readAxis';
import DianJiTypePanel from './reader/DianJiTypePanel';
import { classifyParagraph, splitUserBook, splitParagraphs, buildCitationText, citationName } from '../../utils/dianjiText';
import { citeToAiAnalysis, unciteFromAiAnalysis, listActiveCites, listChapterCiteRecs, citeKeyOf, sendNotesToAiAnalysis, citeErrorText, DIANJI_CITE_MAX_CHARS } from '../../utils/dianjiCite';
import { reanchorByHead } from '../../utils/dianjiReanchor';
import { ensureScriptConverter, scriptQueryVariants } from '../../utils/scriptMode';
import { BlockView, PageMark, inlineBounds, blockHitCount, blockLabel, blockPlain, blocksFromParagraphs, displayNumbers, blockPages, pageLabel, pageAtOffset, pageIdOf, uniquePageKeys } from './reader/blocks';
import DianJiToc from './reader/DianJiToc';
import DianJiFolios, { Folio } from './reader/DianJiFolio';
import { locateInFolios, locateInParagraphs, unitsIntoPage, paraByRatio, contentKeys } from './reader/folioMark';
import DianJiMeipi, { meiBandPx, meiPerCol, meiTextRoom, MEI_MIN_CHARS, MEI_TEXT_MIN } from './reader/DianJiMeipi';
import { revealInScroller } from '../../utils/revealInScroller';
import DianJiSide from './reader/DianJiSide';
import DianJiStatusBar from './reader/DianJiStatusBar';
import { chapterEntityList } from './reader/DianJiEntityPanel';
import { chapterCitationList } from './reader/DianJiCitePanel';
import { readingLayoutOf } from './reader/readingLayout';
import DianJiScan from './reader/DianJiScan';
import DianJiSelectBar from './reader/DianJiSelectBar';
import DianJiParaActs from './reader/DianJiParaActs';
import DianJiEntityCard, { UserTermList } from './reader/DianJiEntityCard';
import useEntityIndex from './reader/useEntityIndex';
import { chapterEntities, saveUserTerm, DIANJI_ENTITY_KIND_LABELS } from '../../utils/dianjiEntities';
import useChapterNotes from './reader/useChapterNotes';
import useNoteStudy from './reader/useNoteStudy';
import { selectionAnchor, clearSelection } from './reader/selection';
import { makeAnchor, notesToMarkdown, resolveAnchor, DIANJI_NOTE_EXACT_MAX } from '../../utils/dianjiNotes';
import { listClaims, subscribeClaims } from '../../utils/verify/verifyStore';
import { claimVerdict, claimVerdictText } from '../../utils/verify/claimDraft';
import { requestOpenClaim } from '../../utils/verify/verifyNav';
import { quoteWithCitation } from '../../utils/dianjiCiteFormat';
import { copyTextSmart } from '../../utils/clipboardText';
import { requestDianjiAsk, DIANJI_ASK_QUESTIONS } from '../../utils/dianjiAsk';
import { getWorkspaceUi } from '../../utils/aiTools/workspaceBridge';
import { downloadTextFile, describeSaveResult } from '../../utils/fileSave';
import { pointerLocalRatio } from '../../utils/zoomDomain';
import { createDeferredResizeObserver } from '../../utils/deferredResizeObserver';
import { pushDianjiUndo } from '../../utils/dianjiUndo';

// 典籍阅读器 = 工作台(版式参照通行的古籍阅读平台与文献工具:左目录 / 中正文 / 右资料三栏常驻,底边状态栏;底本与整理文可对照):
// - 左栏目录:卷 → 篇两级,读到哪一篇高亮哪一篇,篇目多时可在目录里找;
// - 正文:篇名分级、双行小注排成小字夹注、注文段低格小字、歌诀按行;页边是段号与原书页码(点页码看底本那一页);
// - 底本层:按原书行款竖排复原(一行 = 原书一列,小注两小列);来源按段落转录的书给原段落;
// - 对照:左整理文,右边跟着读到的位置翻原书那一页(或来源原段落);
// - 右栏五页:实体(本卷标出的人名 / 书名 / 术语)· 笔记(划线、批注、整段收藏)· 引用(整卷引用、本卷被引、出处写法)· 书内检索 · 本书;
//   缺省开着(窗口放不下才收成顶栏按钮、点开浮在正文上);
// - 底边状态栏:读到哪(卷 · 篇 · 段 · 原书页)、句读是谁加的、来源与许可,右头本书笔记 / 本卷被引(点了右栏切到那一页);
// - 选中正文出工具条:四色划线 · 批注 · 问 AI · 验证这句 · 复制带出处 · ⋯。每段在鼠标移上或键盘聚焦时露出「⋯」(引用 / 收藏 / 复制),已引 / 已藏的段旁常显标记。
// 正文区加 horosa-script-keep:界面切繁体时不改古籍原文。

const LAYER_OPTIONS = [{ value: 'reading', label: '阅读层' }, { value: 'base', label: '底本层' }, { value: 'both', label: '对照' }];
const CITE_ERRORS = { 'dianji.cite.too_long': `这一卷太长(超过 ${DIANJI_CITE_MAX_CHARS / 10000} 万字),请按段引用`, 'dianji.cite.empty': '没有可引用的文字' };

// 只动某个滚动区自己的滚动条(scrollIntoView 会连带滚动外层 —— 窗口窄、缩放大时把整页横向带偏)。
// 横排 / 竖排同一套:离起点多远、滚到哪,都经 reader/readAxis 按轴取
const offsetTopWithin = offsetAlong;
// 滚到某一段:段里有命中的字就对准那几个字,否则段首靠上;屏外段落按估计高度占位,隔一拍再对两次才落得准。返回清理函数。
// plain:回到上次读到的那一段 —— 段顶对齐,不去找段里的检索命中(居中会让「读到哪」往前漂一段);
// frac(0–1,可缺):上次读到这一段里的哪儿(一段常有好几屏),落到那个位置(与「读到哪」的量法同一条基线:可见区顶 + 32)
// 导出笔记的文件名与标题:写明导出哪些(本卷写卷名 / 本书 / 筛出的)。
// 卷名按卷目取正在导出的这一卷(idx);loadedTitle = 已载入正文的卷名,只在它就是这一卷时作后备(换卷途中那是上一卷的,不用)
export function notesExportNaming(book, idx, loadedTitle, scope){
	const ch = book && Array.isArray(book.chapters) ? book.chapters[idx] : null;
	const part = scope === 'chapter' ? `${(ch && ch.title) || loadedTitle || ''}`.trim() : '';
	const tail = scope === 'filtered' ? '(筛出的)' : '';
	const name = `${`${book ? book.title : '典籍'}${part ? `-${part}` : ''}`.replace(/[\\/:*?"<>|]/g, '')}-笔记${tail}.md`;
	return { name, title: `《${book ? book.title : ''}》${part ? `${part} ` : ''}笔记${tail}` };
}

export function scrollToParagraph(el, box, prefer, plain, frac){
	if(!el || !box){ return undefined; }
	const aim = ()=>{
		const hit = plain ? null : (prefer || el.querySelector('mark'));
		const target = hit || el;
		const y = offsetTopWithin(target, box);
		if(y === null){ return; }
		// 落到那一档的正中(只记十分之一一档,落在档边上再量一次会因取整退一档)
		if(plain && frac > 0.02){
			const size = sizeAlong(el, box);
			let pos = y - 32 + Math.min(0.95, frac + 0.05) * size;
			// 停在整行(竖排 = 整列)的边上:可见区顶边不切半行字。只在挪动后仍落在同一档里时才挪(否则下次再记位置会差一档、来回漂)
			const first = (el.querySelector('.dianji-p-body') || el).firstElementChild;
			const start = first ? offsetTopWithin(first, box) : null;
			const step = first && typeof window !== 'undefined' && window.getComputedStyle ? parseFloat(window.getComputedStyle(first).lineHeight) : NaN;
			if(start !== null && step > 4 && size > 0){
				const bucket = (p)=>Math.floor(((p + 32 - y) / size) * 10 + 1e-6);
				const want = bucket(pos);
				const k = Math.floor((pos - start) / step);
				const snapped = [start + k * step - 2, start + (k + 1) * step - 2].find((c)=>c >= 0 && bucket(c) === want);
				if(snapped !== undefined){ pos = snapped; }
			}
			setScrollPos(box, pos);
			return;
		}
		const view = viewLenOf(box);
		const tall = !hit && sizeAlong(el, box) > view * 0.6;
		let pos = hit ? y - (view - sizeAlong(target, box)) / 2 : (tall ? y - 12 : y - 24);
		// 段首上方留的那一小截不露上一段的半行字:最多退到上一段的末尾为止
		const prev = !hit && el.previousElementSibling;
		const prevAt = prev ? offsetTopWithin(prev, box) : null;
		if(prevAt !== null && prevAt !== undefined){ pos = Math.max(pos, prevAt + sizeAlong(prev, box) - 2); }
		setScrollPos(box, pos);
	};
	aim();
	const timers = [setTimeout(aim, 60), setTimeout(aim, 240)];
	return ()=>timers.forEach(clearTimeout);
}

// (兼容旧调用)一段文字里会标几处
export function paragraphHitCount(text, queries){
	const c = classifyParagraph(text);   // 篇名 / 图注 / 表不数(与旧的标法同一口径)
	if(c.kind !== 'text' && c.kind !== 'verse'){ return 0; }
	return blockHitCount({ k: 'p', t: c.text }, queries);
}

// 三栏并排与否看正文还剩多宽:目录栏并排要正文放得下 24 个字,资料栏再并排要放得下 28 个字;
// 对照时右边多一栏原书页(COMPARE_W),先让资料栏浮起、再让目录栏浮起。放不下的栏收成顶栏按钮,点开浮在正文上面。
const TOC_W = 248;
const SIDE_W = 340;   // 五个页签(实体 · 笔记 · 引用 · 书内检索 · 本书)带条数一行放得下
const COMPARE_W = 360;
const COMPARE_MIN_W = 260;   // 对照栏最窄(再窄原书页一列字都放不下)
const TEXT_CHROME = 120;   // 正文区左右留白 + 段号列 + 段旁记号列(28px)
export function readerDocking(width, fontPx, compare){
	const w = width > 0 ? width : 1e6;
	const extra = compare ? COMPARE_W : 0;
	const toc = w >= TOC_W + extra + TEXT_CHROME + 24 * fontPx;
	return { toc, side: toc && w >= TOC_W + SIDE_W + extra + TEXT_CHROME + 28 * fontPx };
}
// 对照栏放得下吗(目录、资料都浮起之后,正文还要放得下 16 个字);放不下就提示改用底本层
// 焦点落点:逗号分开的是先后次序——逐个试,头一个找到的就用。一条逗号选择器交给 querySelector 是按文档顺序返回的,
// 浮着的侧栏打开时会先拿到排在前面的「实体」页签,而不是选中的那个。
export function pickFirst(root, sel){
	if(!root || !sel){ return null; }
	return sel.split(/,\s*/).reduce((hit, one)=>hit || root.querySelector(one), null);
}

export function compareFits(width, fontPx){
	const w = width > 0 ? width : 1e6;
	return w >= COMPARE_MIN_W + TEXT_CHROME + 16 * fontPx;
}

// 金线落在哪几页:主页(左边选区起头那一页)+ 跨页时别的页那几截,按页序
export const goldPages = (gold)=>(gold ? [gold, ...(gold.parts || [])].sort((a, b)=>a.index - b.index) : []);
// 正显示的这一页上要描哪几个字(不在这几页上 = null)
export const goldRangesOn = (gold, viewId)=>{ const p = goldPages(gold).find((x)=>x.page === viewId); return p ? p.ranges : null; };

// 对照栏顶上的金线说明:金线在正显示的这一页(或跨页的别的一截在这一页)照说;读者翻到了别的页,写明金线在哪一页、给「回到那一页」
export function GoldNote({ gold, viewId, onBack }){
	if(!gold){ return <p className="dianji-compare-note" role="status">底本这几页里没对上这一句(用字或分页与整理文不同),没画金线</p>; }
	const seq = goldPages(gold);
	const pos = seq.findIndex((x)=>x.page === viewId);
	if(pos >= 0){
		const tail = seq.length > 1 ? `(这一句跨页,${pos > 0 ? `起头在${pageLabel(seq[0].page).long}` : `接着在${pageLabel(seq[1].page).long}`},这一页只描这一截)` : gold.partial ? '(这一句跨页,这一页只描到页边)' : '';
		return <p className="dianji-compare-note" role="status">金线 = 左边选中的这句在底本里的位置{tail}</p>;
	}
	return (
		<p className="dianji-compare-note is-away" role="status">
			<span>左边选中的这句在底本{pageLabel(gold.page).long},不在这一页</span>
			<button type="button" className="dianji-link" onClick={()=>onBack(gold.page)}>回到那一页</button>
		</p>
	);
}

// 顶上「在哪」:书名 › 卷名 › 当前篇名
function Where({ title, chapterTitle, head, idx, total, unit = '卷' }){
	return (
		<div className="dianji-reader-where horosa-script-keep">
			<b title={title}>{title}</b>
			{chapterTitle ? <span title={chapterTitle}>{chapterTitle}</span> : null}
			{head ? <span className="is-head" title={head}>{head}</span> : null}
			{total ? <i>第 {idx + 1} / {total} {unit}</i> : null}
			{/* 读屏只在换卷时念一次「卷名 · 第几卷」(篇名随滚动变,每过一篇就念会刷屏);区域常驻,只换文字 */}
			<span className="dianji-sr-only" aria-live="polite">{chapterTitle ? `${chapterTitle},第 ${idx + 1} / ${total} ${unit}` : ''}</span>
		</div>
	);
}

const NONE = Object.freeze([]);   // 空数组只用这一个(引用不变,记住的段落组件才不会白画)
// 引用不变、调用时用最新那一版的回调(给记住的子组件;回调里读的状态总是当前的)
function useStableFn(fn){
	const ref = React.useRef(fn);
	ref.current = fn;
	return React.useCallback((...a)=>(ref.current ? ref.current(...a) : undefined), []);
}
const BlockViewMemo = React.memo(BlockView);
const VERTICAL_HINTED = { shown: false };   // 本次打开软件里说过竖排键位了

export default function DianJiReader({ bookId, mine, chapter, highlight, width, layer, typo: typoIn, showParaNo = true, showPages = true, sideTab, zhupi = false, meipi = true, citeFormat = 'short', entities = true, catalogBook, onPrefs, onBack, backLabel = '书库', onChapter, onRecent, marks, onMarks, onSearchAll, onOpenBook, sidePanel = false, paraActs = 'hover', paraHint = false }){
	const [book, setBook] = React.useState(null);
	const [localChapters, setLocalChapters] = React.useState(null);
	const [data, setData] = React.useState(null);        // { idx, title, blocks, reading, base?, basePages?, outline, firstPage, layout }
	const [err, setErr] = React.useState('');
	const [busy, setBusy] = React.useState(false);
	const [tocOpen, setTocOpen] = React.useState(false);
	// 右栏开着与否:工作台缺省开着(三栏常驻),工具条「侧栏」开关切换并记住;窄窗口下开着就浮在正文上
	const [sideOpen, setSideOpen] = React.useState(!!sidePanel);
	// 进书时焦点给正文(键盘接着就能 ↑↓ / 空格读;不掉到页面顶层);窗口窄、侧栏只能浮在正文上时,不按记住的「侧栏开着」一进来就盖住正文
	const mountedRef = React.useRef(false);
	const toggleSide = ()=>{ setTocOpen(false); const next = !sideOpen; setSideOpen(next); onPrefs({ sidePanel: next }); };
	// 横 / 竖排切换:头一回切到竖排时说一次键位(之后看按钮的提示)
	const toggleVertical = ()=>{
		const toV = typo.writing !== 'v';
		onPrefs({ writing: toV ? 'v' : 'h' });
		if(toV && !VERTICAL_HINTED.shown){ VERTICAL_HINTED.shown = true; message.info('已换竖排:自右向左读,← / 空格往下读(键位见「竖排」按钮的提示)', 5); }
	};
	// 别处要把侧栏打开到某一页(看存回的 AI 解释):与点开关一样记住
	const openSideAt = (tab)=>{ setTocOpen(false); setSideOpen(true); onPrefs({ sidePanel: true, ...(tab ? { sideTab: tab } : {}) }); };
	const [claimsFocus, setClaimsFocus] = React.useState(0);   // 状态栏「本书断语」点了:笔记页换到本书、清掉筛选、滚到断语那一节(笔记页用完清零)
	const [findOpen, setFindOpen] = React.useState(false);
	const [findText, setFindText] = React.useState('');
	const [findQueries, setFindQueries] = React.useState([]);
	const [findIdx, setFindIdx] = React.useState(0);
	const [curBlock, setCurBlock] = React.useState(0);   // 读到第几块(正文区顶部那一块)
	// 从检索 / 笔记跳进来指定的那一段:它还在可见范围里时,面包屑与目录高亮按它所在的篇算(跳转把它摆在屏幕中部,
	// 正文区顶部还是上一篇,此前面包屑 / 目录停在上一篇);读者把它滚出视野后回到按顶部算
	const [jumpPin, setJumpPin] = React.useState(null);
	const jumpPinRef = React.useRef(null);
	jumpPinRef.current = jumpPin;
	const curFracRef = React.useRef(0);                   // 读到那一块里的哪儿(0–0.9,十分之一一档;只记不重画 —— 长卷里每过十分之一段整卷重画一次太费)
	const curExactRef = React.useRef(0);                  // 同上不取整(改排版重排后落回原处用)
	const [midBlock, setMidBlock] = React.useState(0);   // 可见区四成高处那一块(专注模式只亮它)
	const [pinPage, setPinPage] = React.useState('');     // 点了页边页码 = 对照右边先停在那一页(读的位置再变就跟着走)
	const [readPage, setReadPage] = React.useState('');   // 正文区顶边落在原书哪一页(按段内换页处算,不只看段首)
	const placedRef = React.useRef('');                   // 上一次「换卷归位」是哪本书哪一卷:只换层 / 重取同一卷时不再归位
	const curBlockRef = React.useRef(0);
	const keepPinRef = React.useRef(false);              // 程序自己滚的(换层后回到读的那段):这一次滚动不清掉钉住的页
	const [cited, setCited] = React.useState({});
	const [hlLocal, setHlLocal] = React.useState(null);
	const [scanPage, setScanPage] = React.useState(1);   // 影印本翻到第几页
	const [scanVol, setScanVol] = React.useState(0);     // 对校影印本看哪一册
	const [baseSrc, setBaseSrc] = React.useState('text');   // 底本层看转录版式(text)还是影印本(scan)   // 本卷内跳到某段并标检索词(书内检索点到本卷时)
	const findInputRef = React.useRef(null);
	const textRef = React.useRef(null);
	const compareRef = React.useRef(null);
	const folioRefs = React.useRef({});
	const chapterSeq = React.useRef(0);
	const bookSeq = React.useRef(0);
	const wantLayer = mine ? 'reading' : layer;
	const typo = React.useMemo(()=>normalizeTypography(typoIn || {}), [typoIn]);
	// 竖排(阅读层;底本层本就按原书竖排):自右向左一列列读,滚轮的上下滚换成左右走;切横竖时留在读到的那一段
	// 只有影印本的书是页图,不竖排
	const vertical = typo.writing === 'v' && wantLayer !== 'base' && !(book && book.layout === 'scan');
	React.useEffect(()=>{
		const box = textRef.current;
		if(!box || !vertical){ return undefined; }
		const onWheel = (e)=>{
			if(e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)){ return; }
			// 读到头 / 退到开头还往那边滚:不拦(外层页面照常滚,放大档下也滚得动)
			const pos = scrollPosOf(box);
			const max = Math.max(0, scrollLenOf(box) - viewLenOf(box));
			if((e.deltaY > 0 && pos >= max - 1) || (e.deltaY < 0 && pos <= 1)){ return; }
			setScrollPos(box, pos + e.deltaY);
			e.preventDefault();
		};
		box.addEventListener('wheel', onWheel, { passive: false });
		return ()=>box.removeEventListener('wheel', onWheel);
	}, [vertical]);
	React.useEffect(()=>{
		const box = textRef.current;
		const el = box && box.querySelector(`[data-p="${curBlockRef.current}"]`);
		if(!el){ return undefined; }
		keepPinRef.current = true;
		return scrollToParagraph(el, box);
	}, [vertical]);   // eslint-disable-line react-hooks/exhaustive-deps
	// 竖排正文一列能排多高(天头眉批留多高按它定):滚动区高去掉上下内边距,再按版心上限(不含天头)封顶;走全站统一入口,下一帧再量
	const [boxH, setBoxH] = React.useState(0);
	React.useEffect(()=>{
		const box = textRef.current;
		if(!box || !vertical){ return undefined; }
		const measure = ()=>{
			const px = (v)=>parseFloat(v) || 0;
			const cs = window.getComputedStyle ? window.getComputedStyle(box) : null;
			let h = box.clientHeight - (cs ? px(cs.paddingTop) + px(cs.paddingBottom) : 0);
			const inner = box.querySelector('.dianji-text');
			const ics = inner && window.getComputedStyle ? window.getComputedStyle(inner) : null;
			const cap = ics ? px(ics.maxHeight) - px(box.style.getPropertyValue('--dj-mei-h')) : 0;
			if(cap > 0){ h = Math.min(h, cap); }
			setBoxH(Math.max(0, Math.round(h)));
		};
		measure();
		const ro = createDeferredResizeObserver(measure);
		if(!ro){ return undefined; }
		ro.observe(box);
		const inner = box.querySelector('.dianji-text');
		if(inner){ ro.observe(inner); }
		return ()=>ro.disconnect();
	}, [vertical, data]);
	// 正文字形(原文 / 简体 / 繁体):换字函数按需加载,到了再重画;只换显示,字位、检索、引用照原文
	const [scriptConv, setScriptConv] = React.useState(null);
	React.useEffect(()=>{
		let superseded = false;   // 换了档 / 卸载:这一次加载回来的不写
		if(typo.scriptView === 'orig'){ setScriptConv(null); return ()=>{ superseded = true; }; }
		loadDianjiScriptView(typo.scriptView).then((fn)=>{ if(!superseded){ setScriptConv(()=>fn); } });
		return ()=>{ superseded = true; };
	}, [typo.scriptView]);
	const fontPx = typo.fontPx;
	const [focus, setFocus] = React.useState(false);       // 专注模式:收起目录、资料栏与阅读器工具栏,只剩版心
	// 「Aa」排版面板:非模态浮层,走统一件 XQPopover(tabOut):打开 → 焦点进面板(先给顶上选中的那个分页,面板滚回顶);
	// Esc 关、焦点回「Aa」;Tab 走到面板头尾接回工具条(面板挂在页尾,不接的话 Tab 会跳出阅读器);切到别的页签时这层不吞别页的 Esc
	const [typeOpen, setTypeOpen] = React.useState(false);
	const [termsOpen, setTermsOpen] = React.useState(false);   // 「我的词表」管理窗(从「Aa」或人名卡进)
	const aaRef = React.useRef(null);
	const typeInitialFocus = React.useCallback((pop)=>{
		const scroller = pop.querySelector('.dianji-type-panel');
		if(scroller){ scroller.scrollTop = 0; }
		return pop.querySelector('[role="tab"][aria-selected="true"]');
	}, []);
	const [focusDim, setFocusDim] = React.useState(true);  // 专注时读着的那一段亮、其余淡一档
	const getTextRoot = React.useCallback(()=>textRef.current, []);
	const dock = readerDocking(width, fontPx, wantLayer === 'both');
	// 宽度要等量到(头一帧可能还是 0,按「够宽」算会停靠)才判:进书那一刻侧栏只能浮着,就先收起
	React.useEffect(()=>{
		if(mountedRef.current || !(width > 0)){ return; }
		mountedRef.current = true;
		if(!dock.side){ setSideOpen(false); }
	}, [width]);   // eslint-disable-line react-hooks/exhaustive-deps
	// 读着读着侧栏从停靠变成只能浮着(换到「对照」多出一栏、窗口拉窄、字号放大):先收起,不盖住正文与对照栏(记住的「开着」不动);
	// 又放得下停靠了:照记住的开合恢复
	const dockSideRef = React.useRef(dock.side);
	React.useEffect(()=>{
		const was = dockSideRef.current;
		dockSideRef.current = dock.side;
		if(!mountedRef.current || was === dock.side){ return; }
		setSideOpen(dock.side ? !!sidePanel : false);
	}, [dock.side]);   // eslint-disable-line react-hooks/exhaustive-deps

	// 书目信息(内置:向后端取;自己的:读资料库那条并在本机分卷)
	const loadBook = React.useCallback(()=>{
		const mySeq = (bookSeq.current += 1);
		setErr(''); setBook(null); setLocalChapters(null);
		if(mine){
			getStoreRecord(AI_ANALYSIS_STORES.materials, bookId).then((m)=>{
				if(mySeq !== bookSeq.current){ return; }
				if(!m){ setErr('这本藏书已经不在资料库里了'); return; }
				const chs = splitUserBook(m.extractedText || '');
				// 没有文字分两种:备份时没带正文(重新添加同一个文件即补回);文件本身就读不出字(多半是扫描图片)
				if(!chs.length){ setErr(m.bodyOmitted ? '这本书的正文没随备份带来:到「我的藏书」点「添加书籍」重新选这本书的文件,即可补回(划线与批注照旧)' : '这本藏书没有可读的文字(可能是扫描图片,没有识别出文字)'); return; }
				setLocalChapters(chs);
				setBook({ id: m.id, title: m.name || m.fileName || '未命名', author: '', dynasty: '', chapters: chs.map((c, i)=>({ idx: i, title: c.title, charCount: c.text.replace(/\s+/g, '').length, heads: [] })), mine: true });
			}).catch(()=>{ if(mySeq !== bookSeq.current){ return; } setErr('资料库读不到这本藏书'); });
			return;
		}
		fetchDianjiBook(bookId).then((b)=>{ if(mySeq !== bookSeq.current){ return; } setBook(b); }).catch((e)=>{ if(mySeq !== bookSeq.current){ return; } setErr(dianjiErrorText(e)); });
	}, [bookId, mine]);
	React.useEffect(()=>{ loadBook(); }, [loadBook]);
	React.useEffect(()=>{
		let dead = false;
		listActiveCites().then((m)=>{ if(dead){ return; } setCited(m || {}); }).catch(()=>{});
		return ()=>{ dead = true; };
	}, [bookId, mine]);

	const total = book ? book.chapters.length : 0;
	const idx = Math.max(0, Math.min(Math.max(0, total - 1), chapter || 0));
	const bookScans = React.useMemo(()=>((book && Array.isArray(book.scans)) ? book.scans : []), [book]);
	const collation = React.useMemo(()=>bookScans.filter((x)=>x.role === 'collation'), [bookScans]);
	const scanBook = !!(book && book.layout === 'scan');
	const unit = scanBook ? '册' : '卷';   // 只有影印本的书按册翻
	const viewingScan = scanBook || (wantLayer === 'base' && baseSrc === 'scan' && collation.length > 0);
	// 影印本:回到这一册上次看到的那一页(没记过从第 1 页)
	React.useEffect(()=>{
		if(!scanBook){ return; }
		const rp = book ? recentPositionOf(book.id, mine, idx) : null;
		setScanPage(rp && rp.scanPage ? rp.scanPage : 1);
	}, [scanBook, idx]);   // eslint-disable-line react-hooks/exhaustive-deps

	// 这一卷的正文(对照 / 底本层要底本:按 both 取)
	const loadChapter = React.useCallback(()=>{
		if(!book){ return; }
		const mySeq = (chapterSeq.current += 1);
		setErr('');
		if(mine){
			const c = (localChapters || [])[idx];
			const paras = c ? splitParagraphs(c.text) : [];
			setData(c ? { idx, title: c.title, blocks: blocksFromParagraphs(paras), reading: paras, outline: [] } : null);
			return;
		}
		setBusy(true);
		fetchDianjiChapter(book.id, idx, wantLayer === 'reading' ? 'reading' : 'both').then((d)=>{ if(mySeq !== chapterSeq.current){ return; } setData(uniquePageKeys(d)); setBusy(false); })
			.catch((e)=>{ if(mySeq !== chapterSeq.current){ return; } setData(null); setErr(dianjiErrorText(e)); setBusy(false); });
	}, [book, idx, mine, localChapters, wantLayer]);
	React.useEffect(()=>{ loadChapter(); }, [loadChapter]);

	const blocks = React.useMemo(()=>(data && Array.isArray(data.blocks) ? data.blocks : []), [data]);
	const plainTexts = React.useMemo(()=>blocks.map(blockPlain), [blocks]);   // 按原文找回段落用(整段收藏 / 引文 / 跳到某一段)
	const plainTextsRef = React.useRef(plainTexts);
	plainTextsRef.current = plainTexts;
	// 要落到的那一段:带着原文的(从笔记本、AI 引文跳来),段号对不上时按原文找回(书库重建后段号会变)
	const paraByText = (para, text)=>(text && Number.isInteger(para) ? (()=>{ const r = reanchorByHead(plainTexts, para, text); return r.status === 'moved' ? r.para : para; })() : para);
	const nums = React.useMemo(()=>displayNumbers(blocks), [blocks]);
	const pagesOf = React.useMemo(()=>blockPages(blocks, data && data.firstPage), [blocks, data]);
	const headIdx = React.useMemo(()=>blocks.map((b, i)=>(b.k === 'h' ? i : -1)).filter((i)=>i >= 0), [blocks]);
	// 读者的划线与批注:这本书的全部 + 这一卷按段挂好的划线;sel = 当前选中(或点开的那条划线)
	const notesApi = useChapterNotes({ bookId: book ? book.id : bookId, mine: !!mine, chapter: idx, blocks });
	const [sel, setSel] = React.useState(null);   // { para, start, end, text, noteId }
	const selRef = React.useRef(null);
	selRef.current = sel;
	// 人名 / 书名 / 术语标注:每段认出的实体(每一节只标第一次);ent = 点开的那一处
	const entIndex = useEntityIndex(entities);
	const entsByPara = React.useMemo(()=>(entIndex.matcher ? chapterEntities(notesApi.texts, blocks.map((b)=>b.k === 'h'), entIndex.matcher, entIndex.books, blocks.map(inlineBounds)) : []), [entIndex, notesApi.texts, blocks]);
	const [ent, setEnt] = React.useState(null);
	const openEntity = (key)=>{ const [p] = `${key}`.split(':'); const hit = (entsByPara[Number(p)] || []).find((x)=>`${p}:${x.start}` === key); if(hit){ setSel(null); clearSelection(); setEnt({ ...hit, key }); } };
	// 右栏「实体」页:本卷标出的词一览(一词一行)
	const entityRows = React.useMemo(()=>chapterEntityList(entsByPara), [entsByPara]);
	// 反向链接:这一卷每段被引进 AI 分析几次(引文资料)+ 存回的 AI 解释(批注里带 ai 的)
	const [citeRecs, setCiteRecs] = React.useState({});
	const [citeMoved, setCiteMoved] = React.useState({});   // 书库重建后按原文找回到别处的引文定位键
	const citeSeq = React.useRef(0);
	const reloadCiteRecs = React.useCallback(()=>{
		if(!book){ return; }
		const mySeq = (citeSeq.current += 1);
		listChapterCiteRecs({ book: book.id, mine: !!mine, chapter: idx, texts: plainTexts }).then((r)=>{ if(mySeq === citeSeq.current){ setCiteRecs((r && r.byPara) || {}); setCiteMoved((r && r.movedKeys) || {}); } }).catch(()=>{});
	}, [book, mine, idx, plainTexts]);
	React.useEffect(()=>{ setCiteRecs({}); setCiteMoved({}); }, [book, mine, idx]);
	React.useEffect(()=>{ reloadCiteRecs(); }, [reloadCiteRecs, cited]);
	// 断语验证:从这一卷哪几段起过验证(锚点按原文找回位置),段旁标出最近一次的结论
	const [verifyClaims, setVerifyClaims] = React.useState(()=>listClaims());
	React.useEffect(()=>subscribeClaims(()=>setVerifyClaims(listClaims())), []);
	const verifyByPara = React.useMemo(()=>{
		const m = {};
		if(!book){ return m; }
		verifyClaims.forEach((c)=>{
			const src = c.source;
			if(!src || src.book !== book.id || src.mine !== !!mine || src.chapter !== idx || !src.anchor){ return; }
			const at = resolveAnchor(src.anchor, notesApi.texts);
			if(at.status === 'lost'){ return; }
			(m[at.para] = m[at.para] || []).push(c);
		});
		return m;
	}, [verifyClaims, book, mine, idx, notesApi.texts]);
	// 这本书起过的断语(右栏「笔记」里列出、底边状态栏写条数):按卷、卷内按原句锚点的先后
	const bookClaims = React.useMemo(()=>(book ? verifyClaims.filter((c)=>c && c.source && c.source.book === book.id && !!c.source.mine === !!mine)
		.sort((a, b)=>((a.source.chapter || 0) - (b.source.chapter || 0)) || (((a.source.anchor && a.source.anchor.para) || 0) - ((b.source.anchor && b.source.anchor.para) || 0))) : []), [verifyClaims, book, mine]);
	React.useEffect(()=>{ setSel(null); setEnt(null); }, [bookId, idx, wantLayer]);
	React.useEffect(()=>{ if(sel){ setEnt(null); } }, [sel]);
	const headRefBlock = jumpPin !== null ? jumpPin : curBlock;
	const curHeadPara = React.useMemo(()=>{ let h = -1; headIdx.forEach((i)=>{ if(i <= headRefBlock){ h = i; } }); return h; }, [headIdx, headRefBlock]);
	const curHeadText = curHeadPara >= 0 ? blockPlain(blocks[curHeadPara]) : '';
	const viewPage = pinPage || readPage || pagesOf[curBlock] || (data && data.firstPage) || '';
	curBlockRef.current = curBlock;

	// 读到哪记到哪;换卷回到顶端,带定位的滚到那一段
	const chapterTitle = data ? data.title : '';
	React.useEffect(()=>{
		if(!book || !data || data.idx !== idx){ return undefined; }
		const box = textRef.current;
		const key = `${mine ? 'm' : 'b'}:${book.id}:${idx}`;
		if(placedRef.current === key){
			// 同一卷只是换了阅读层 / 重取:不归位,保持读到的那一段
			const el = box ? box.querySelector(`[data-p="${curBlockRef.current}"]`) : null;
			const y = el ? offsetTopWithin(el, box) : null;
			if(y !== null){ keepPinRef.current = true; setScrollPos(box, y - 8); }
			return undefined;
		}
		const firstPlace = !placedRef.current;
		placedRef.current = key;
		if(firstPlace && box && (!document.activeElement || document.activeElement === document.body)){ try{ box.focus({ preventScroll: true }); }catch(e){ /* 旧内核不认参数 */ } }
		// 上次在这一卷读到哪(先读再记:记的时候同一卷原来的段号会留着)
		const remembered = recentPositionOf(book.id, mine, idx);
		touchDianjiRecent({ book: book.id, mine: !!mine, title: book.title, chapter: idx, chapterTitle: data.title });
		if(onRecent){ onRecent(); }
		setPinPage('');
		setReadPage('');
		setHlLocal(null);
		if(!box){ return undefined; }
		// 从笔记点进来(带批注 id):按锚点找回的那一段;否则按段号
		const notePara = highlight && highlight.noteId ? notesApi.paraOf(highlight.noteId) : null;
		const asked = notePara !== null && notePara !== undefined ? notePara : (highlight && Number.isInteger(highlight.paragraph) ? paraByText(highlight.paragraph, highlight.text) : null);
		// 没指定落到哪一段:回到上次读到的那一段(主流电子书阅读器重开即回原处);第 0 段就是卷首,不必滚
		const rememberedPara = remembered && Number.isInteger(remembered.paragraph) ? paraByText(remembered.paragraph, remembered.head) : null;
		const para = asked !== null ? asked : (rememberedPara !== null && (rememberedPara > 0 || remembered.frac > 0) ? rememberedPara : null);
		const target = para !== null ? box.querySelector(`[data-p="${para}"]`) : null;
		if(!target){ setScrollPos(box, 0); setCurBlock(0); setJumpPin(null); return undefined; }
		setCurBlock(para);
		setJumpPin(asked !== null ? para : null);
		if(notePara !== null && notePara !== undefined){ setTimeout(()=>openNoteAt(highlight.noteId), 0); }
		return scrollToParagraph(target, box, notePara !== null && notePara !== undefined ? box.querySelector(`[data-ann="${highlight.noteId}"]`) : undefined, asked === null, asked === null && remembered ? remembered.frac : 0);
	}, [book, data, idx]);   // eslint-disable-line react-hooks/exhaustive-deps

	// 读到哪一段 / 哪一页:停下 1.5 秒记一次,离开这一卷(换卷 / 关书)、退出软件时补记 —— 下次「接着读」落回这里
	const posRef = React.useRef(null);
	const onRecentRef = React.useRef(onRecent);
	onRecentRef.current = onRecent;
	const posInfoRef = React.useRef(null);   // 现在这一卷的书目信息(换卷 / 还没归位时为空:不记)
	const posTimer = React.useRef(0);
	const writePosSoon = React.useCallback(()=>{
		const info = posInfoRef.current;
		if(!info){ return; }
		const pos = { ...info.base, ...(info.scan ? { scanPage: info.scanPage } : { paragraph: curBlockRef.current, frac: curFracRef.current, head: `${plainTextsRef.current[curBlockRef.current] || ''}`.replace(/\s+/g, '').slice(0, 60) }) };
		posRef.current = pos;
		clearTimeout(posTimer.current);
		posTimer.current = setTimeout(()=>{ touchDianjiRecent(pos); posRef.current = null; if(onRecentRef.current){ onRecentRef.current(); } }, 1500);
	}, []);
	React.useEffect(()=>{
		if(!book || !data || data.idx !== idx || placedRef.current !== `${mine ? 'm' : 'b'}:${book.id}:${idx}`){ posInfoRef.current = null; clearTimeout(posTimer.current); return; }
		posInfoRef.current = { base: { book: book.id, mine: !!mine, title: book.title, chapter: idx, chapterTitle: data.title }, scan: scanBook, scanPage };
		writePosSoon();
	}, [book, data, idx, curBlock, scanPage, scanBook, mine]);   // eslint-disable-line react-hooks/exhaustive-deps
	React.useEffect(()=>()=>clearTimeout(posTimer.current), []);
	React.useEffect(()=>()=>{
		const pending = posRef.current;
		posRef.current = null;
		if(pending){ touchDianjiRecent(pending); if(onRecentRef.current){ onRecentRef.current(); } }
	}, [book, idx, mine]);
	// 退出软件 / 关窗 / 刷新 / 切到后台(窗口隐藏,之后可能被系统直接结束)时还没到那 1.5 秒:当场补记
	// (与全站延迟落盘同一做法:pagehide + beforeunload + 页面转为隐藏),卸载时摘掉监听
	React.useEffect(()=>{
		const flushPos = ()=>{
			const pending = posRef.current;
			if(!pending){ return; }
			posRef.current = null;
			clearTimeout(posTimer.current);
			touchDianjiRecent(pending);
			if(onRecentRef.current){ onRecentRef.current(); }
		};
		const onHidden = ()=>{ if(document.visibilityState === 'hidden'){ flushPos(); } };
		window.addEventListener('pagehide', flushPos);
		window.addEventListener('beforeunload', flushPos);
		document.addEventListener('visibilitychange', onHidden);
		return ()=>{ window.removeEventListener('pagehide', flushPos); window.removeEventListener('beforeunload', flushPos); document.removeEventListener('visibilitychange', onHidden); };
	}, []);

	// 从别处(AI 引文、检索结果)跳到已经打开着的同一卷某一段:阅读器不重挂,这里补滚过去
	React.useEffect(()=>{
		if(!highlight || !book || !data || data.idx !== idx){ return undefined; }
		if(placedRef.current !== `${mine ? 'm' : 'b'}:${book.id}:${idx}`){ return undefined; }   // 刚换卷:归位那一步已经处理
		const notePara = highlight.noteId ? notesApi.paraOf(highlight.noteId) : null;
		const para = notePara !== null && notePara !== undefined ? notePara : (Number.isInteger(highlight.paragraph) ? paraByText(highlight.paragraph, highlight.text) : null);
		if(para === null){ return undefined; }
		const box = textRef.current;
		const target = box && box.querySelector(`[data-p="${para}"]`);
		setHlLocal(null);
		// 面包屑与目录高亮钉在跳到的这一段(与换卷跳段同一做法):不钉的话按正文区顶部那一块算,仍停在上一篇
		if(target){ setCurBlock(para); setJumpPin(para); }
		if(notePara !== null && notePara !== undefined){ openNoteAt(highlight.noteId); }
		return scrollToParagraph(target, box);
	}, [highlight]);   // eslint-disable-line react-hooks/exhaustive-deps

	// 读的位置:正文区顶部是第几块(二分找;一帧最多算一次)
	React.useEffect(()=>{
		const box = textRef.current;
		if(!box || wantLayer === 'base'){ return undefined; }
		let raf = 0;
		const measure = ()=>{
			raf = 0;
			const els = box.querySelectorAll('[data-p]');
			if(!els.length){ return; }
			const y = scrollPosOf(box) + 32;
			let lo = 0; let hi = els.length - 1; let ans = 0;
			while(lo <= hi){
				const mid = (lo + hi) >> 1;
				const top = offsetTopWithin(els[mid], box);
				if(top !== null && top <= y){ ans = mid; lo = mid + 1; }else{ hi = mid - 1; }
			}
			const p = Number(els[ans].getAttribute('data-p'));
			setCurBlock((v)=>(v === p ? v : p));
			// 跳转指定的那一段滚出了视野:面包屑 / 目录回到按顶部那一块算
			if(jumpPinRef.current !== null){
				const pinEl = box.querySelector(`[data-p="${jumpPinRef.current}"]`);
				const pinTop = pinEl ? offsetTopWithin(pinEl, box) : null;
				const pos = scrollPosOf(box);
				if(pinTop === null || pinTop + sizeAlong(pinEl, box) < pos || pinTop > pos + viewLenOf(box)){ setJumpPin(null); }
			}
			// 读到这一段里的哪儿(只记十分之一一档:长段里停在中间,重开回到那里;档位变了才重画)
			const top0 = offsetTopWithin(els[ans], box);
			const sz = sizeAlong(els[ans], box);
			curExactRef.current = top0 !== null && sz > 0 ? Math.max(0, (y - top0) / sz) : 0;
			const fr = top0 !== null && sz > 0 ? Math.max(0, Math.min(0.9, Math.floor(((y - top0) / sz) * 10 + 1e-6) / 10)) : 0;
			if(fr !== curFracRef.current){ curFracRef.current = fr; writePosSoon(); }
			const y2 = scrollPosOf(box) + viewLenOf(box) * 0.4;
			let mid = ans;
			for(let k = ans; k < els.length; k += 1){ const top = offsetTopWithin(els[k], box); if(top === null || top > y2){ break; } mid = k; }
			const mp = Number(els[mid].getAttribute('data-p'));
			setMidBlock((v)=>(v === mp ? v : mp));
			// 这一段里顶边以上最后一个换页处 = 正读着的那一页(一段常跨好几叶)
			let pg = '';
			els[ans].querySelectorAll('[data-pb]').forEach((a)=>{ const t = offsetTopWithin(a, box); if(t !== null && t <= y){ pg = a.getAttribute('data-pb') || pg; } });
			setReadPage((v)=>(v === pg ? v : pg));
			if(keepPinRef.current){ keepPinRef.current = false; }else{ setPinPage(''); }
		};
		const onScroll = ()=>{ if(!raf){ raf = requestAnimationFrame(measure); } };
		box.addEventListener('scroll', onScroll, { passive: true });
		return ()=>{ box.removeEventListener('scroll', onScroll); if(raf){ cancelAnimationFrame(raf); } };
	}, [data, wantLayer, writePosSoon]);

	// 对照(按段落转录的书):右边原段落跟着左边按比例滚
	React.useEffect(()=>{
		const box = textRef.current;
		const cmp = compareRef.current;
		if(wantLayer !== 'both' || !box || !cmp || (data && Array.isArray(data.basePages))){ return undefined; }
		const sync = ()=>{ const r = scrollPosOf(box) / Math.max(1, scrollLenOf(box) - viewLenOf(box)); cmp.scrollTop = r * Math.max(0, cmp.scrollHeight - cmp.clientHeight); };
		box.addEventListener('scroll', sync, { passive: true });
		return ()=>box.removeEventListener('scroll', sync);
	}, [data, wantLayer]);
	// 底本层:点页码 / 换页 → 滚到那一页
	React.useEffect(()=>{
		if(wantLayer !== 'base' || !pinPage){ return; }
		const el = folioRefs.current[pinPage];
		const box = textRef.current;
		const y = el && box ? offsetTopWithin(el, box) : null;
		if(y !== null){ setScrollPos(box, y - 16); }
	}, [wantLayer, pinPage, data]);

	const go = React.useCallback((n, para)=>{
		if(n < 0 || n >= total){ return; }
		setTocOpen(false);
		if(n === idx){
			const box = textRef.current;
			if(Number.isInteger(para)){ scrollToParagraph(box && box.querySelector(`[data-p="${para}"]`), box); }
			else if(box){ setScrollPos(box, 0); }
			return;
		}
		onChapter(n, Number.isInteger(para) ? para : null);
	}, [total, idx, onChapter]);
	const onPage = React.useCallback((id)=>{
		if(mine){ return; }
		setPinPage(id);
		if(wantLayer === 'reading'){ onPrefs({ layer: 'both' }); }
	}, [mine, wantLayer, onPrefs]);

	// 查找词 → 要标的写法(原词 + 简繁另一种写法);转换器按需加载,没加载到就只按原词
	const findWord = findOpen ? findText.trim() : '';
	React.useEffect(()=>{
		let dead = false;
		if(!findWord){ setFindQueries([]); setFindIdx(0); return undefined; }
		Promise.resolve().then(()=>ensureScriptConverter()).catch(()=>false).then(()=>{
			if(dead){ return; }
			let alts = [];
			try{ alts = scriptQueryVariants(findWord, { anyScript: true }) || []; }catch(e){ alts = []; }
			setFindQueries([findWord].concat(alts.filter((x)=>x && x !== findWord)));
			setFindIdx(0);
		});
		return ()=>{ dead = true; };
	}, [findWord]);
	const openFind = React.useCallback(()=>{ setFindOpen(true); setTimeout(()=>{ const el = findInputRef.current; const input = el && (el.input || (el.querySelector ? el.querySelector('input') : null) || el); if(input && input.focus){ input.focus(); if(input.select){ input.select(); } } }, 0); }, []);
	const closeFind = React.useCallback(()=>{ setFindOpen(false); const box = textRef.current; if(box && box.focus){ box.focus(); } }, []);
	// ← → 翻卷,⌘F 查找,Esc 依次关查找 / 浮栏 / 返回(不在输入框里、没按修饰键时)。
	// 竖排(自右向左读):← / PageDown / 空格往下读一屏、↓ 一小步,→ / PageUp / Shift+空格往回;读到本卷末尾再按 ← 进下一卷、在开头按 → 回上一卷
	// (竖排时 ← 是「往下读」的方向,不能再拿它翻回上一卷)。空格只在焦点不在按钮等控件上时接管。
	React.useEffect(()=>{
		const onKey = (e)=>{
			const t = e.target;
			const box = textRef.current;
			if(!box || box.offsetParent === null){ return; }
			// 控件自己已经处理了的键(工具条里的左右键、段旁「⋯」的上下键……)不再当阅读快捷键
			if(e.defaultPrevented){ return; }
			if((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && `${e.key}`.toLowerCase() === 'f'){ e.preventDefault(); openFind(); return; }
			// ⌘[ = 返回(macOS 通行的「后退」);在输入框里不接
			if((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key === '[' && !(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))){ e.preventDefault(); onBack(); return; }
			// 浮出的目录 / 侧栏里的输入框(在目录里找、书内检索)按 Esc:收起这块浮层、焦点回到它的开关(输入法组字中的 Esc 不算)
			if(e.key === 'Escape' && !e.isComposing && e.keyCode !== 229 && t && t.tagName === 'INPUT' && t.closest && ((tocOpen && !dock.toc && t.closest('.dianji-reader-toc')) || (sideOpen && !dock.side && t.closest('.dianji-reader-side')))){
				e.preventDefault(); setTocOpen(false); setSideOpen(false); return;
			}
			if(e.metaKey || e.ctrlKey || e.altKey || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))){ return; }
			// 弹出的菜单 / 浮层开着时(段旁「⋯」菜单、排版面板、问 AI 下拉…):按键归它们 —— Esc 只关它,不连带返回书库
			if(t && t.closest && t.closest('.ant-dropdown, .ant-popover, .ant-modal, .ant-drawer')){ return; }
			if(e.key === 'Escape' && document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden), .ant-popover:not(.ant-popover-hidden)')){ return; }
			// 方向键只在焦点就在正文本身(或页面上没有焦点、或在段旁「⋯」上)时翻卷 / 往下读:
			// 正文里的按钮(选中工具条、人名卡、页码、划线)按方向键是在它们之间走,不换卷
			const arrowsHere = !t || t === document.body || t === box || !!(t.classList && t.classList.contains('dianji-handle') && box.contains(t));
			if(vertical && arrowsHere && !e.metaKey){
				const plain = !t || t === document.body || t === box;
				const page = Math.max(40, Math.round(viewLenOf(box) * 0.9));
				const step = Math.max(24, Math.round((Number(typo.fontPx) || 18) * (Number(typo.lineHeight) || 1.8) * 2));
				const space = e.key === ' ' && plain;
				const fwd = (e.key === 'ArrowLeft' || e.key === 'PageDown' || (space && !e.shiftKey)) ? page : (e.key === 'ArrowDown' ? step : 0);
				const back = (e.key === 'ArrowRight' || e.key === 'PageUp' || (space && e.shiftKey)) ? page : (e.key === 'ArrowUp' ? step : 0);
				if(fwd || back){
					e.preventDefault();
					const pos = scrollPosOf(box);
					const max = Math.max(0, scrollLenOf(box) - viewLenOf(box));
					if(fwd){ if(pos >= max - 1){ if(e.key === 'ArrowLeft'){ go(idx + 1); } return; } setScrollPos(box, pos + fwd); return; }
					if(pos <= 1){ if(e.key === 'ArrowRight'){ go(idx - 1); } return; }
					setScrollPos(box, pos - back);
					return;
				}
			}
			if((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (!arrowsHere || (wantLayer === 'base' && !viewingScan))){ return; }
			if(e.key === 'ArrowLeft'){ if(viewingScan){ setScanPage((x)=>Math.max(1, x - 1)); }else{ go(idx - 1); } }
			else if(e.key === 'ArrowRight'){ if(viewingScan){ const sc = scanBook ? bookScans[idx] : collation[scanVol]; const n = Math.max(1, Number(sc && sc.pages) || 1); setScanPage((x)=>Math.min(n, x + 1)); }else{ go(idx + 1); } }
			// Esc 后开先关:选中工具条 → 人名书名小卡 → 查找条 → 浮出的目录 / 侧栏 → 专注模式;都收了只收起顶上的提示条。
			// Esc 不离开这本书(macOS 惯例:Esc 是取消 / 关掉弹出物;后退是 ⌘[ 与「返回」按钮)
			else if(e.key === 'Escape'){ if(sel){ closeSel(); }else if(ent){ setEnt(null); }else if(findOpen){ closeFind(); }else if(!focus && ((tocOpen && !dock.toc) || (sideOpen && !dock.side))){ setTocOpen(false); setSideOpen(false); }else if(focus){ setFocus(false); }else{ message.destroy(); } }
		};
		window.addEventListener('keydown', onKey);
		return ()=>window.removeEventListener('keydown', onKey);
	}, [go, idx, onBack, tocOpen, sideOpen, dock.toc, dock.side, openFind, findOpen, closeFind, viewingScan, scanBook, bookScans, collation, scanVol, wantLayer, sel, ent, focus, vertical, typo.fontPx, typo.lineHeight]);

	// 焦点跟着开合走(WCAG 2.4.3 / 2.4.11):进专注 → 焦点给正文、退出 → 回「专注阅读」;
	// 浮出的目录 / 侧栏打开 → 焦点进去,收起 → 回到它的开关(并排停靠时不抢焦点)
	const focusPrev = React.useRef({ focus, toc: tocOpen, side: sideOpen });
	React.useEffect(()=>{
		const was = focusPrev.current;
		focusPrev.current = { focus, toc: tocOpen, side: sideOpen };
		const root = textRef.current && textRef.current.closest ? textRef.current.closest('.dianji-reader') : null;
		if(!root){ return undefined; }
		const pick = (sel)=>pickFirst(root, sel);
		const go = (el)=>{ if(el && el.focus){ try{ el.focus({ preventScroll: true }); }catch(e){ el.focus(); } } };
		const id = setTimeout(()=>{
			if(focus && !was.focus){ go(textRef.current); return; }
			if(!focus && was.focus){ go(pick('.dianji-reader-bar button[aria-label="专注阅读"]')); return; }
			if(tocOpen && !was.toc && !dock.toc){ go(pick('.dianji-reader-toc input, .dianji-reader-toc button')); return; }
			if(!tocOpen && was.toc && !dock.toc && root.contains(document.activeElement) === false){ go(pick('.dianji-reader-bar button[aria-label="目录"]')); return; }
			if(sideOpen && !was.side && !dock.side){ go(pick('.dianji-reader-side [role="tab"][aria-selected="true"], .dianji-reader-side button')); return; }
			if(!sideOpen && was.side && !dock.side && root.contains(document.activeElement) === false){ go(pick('.dianji-reader-bar button[aria-label^="侧栏"]')); }
		}, 0);
		return ()=>clearTimeout(id);
	}, [focus, tocOpen, sideOpen]);   // eslint-disable-line react-hooks/exhaustive-deps
	// 竖排时人名小卡浮在正文那一栏的底部正中(不压到并排的目录 / 侧栏上):按正文盒在阅读区里的位置摆
	const entDockStyle = ()=>{ const b = textRef.current; if(!b){ return undefined; } return { left: b.offsetLeft + b.offsetWidth / 2, width: Math.min(560, Math.max(240, b.offsetWidth - 32)) }; };
	const finding = findOpen && findQueries.length > 0;
	const entCard = ent && !sel && wantLayer !== 'base' ? <DianJiEntityCard hit={ent} onClose={()=>setEnt(null)} onSearchAll={(q)=>{ setEnt(null); if(onSearchAll){ onSearchAll(q); } }} onOpenBook={onOpenBook ? (id)=>{ setEnt(null); onOpenBook(id); } : null} /> : null;
	// 换卷:新的一卷还没到时,旧正文淡下去并写明正在打开第几卷(不让人以为卷号变了正文没变)
	const switching = !err && busy && !!data && data.idx !== idx;
	const hitCounts = React.useMemo(()=>(finding ? blocks.map((b)=>blockHitCount(b, findQueries)) : []), [finding, blocks, findQueries]);
	const findTotal = hitCounts.reduce((n, x)=>n + x, 0);
	const findAt = findTotal ? ((findIdx % findTotal) + findTotal) % findTotal : 0;
	const hitBefore = React.useMemo(()=>{ const out = []; let s = 0; hitCounts.forEach((c, k)=>{ out[k] = s; s += c; }); return out; }, [hitCounts]);
	const currentHitOf = (i)=>{ if(!findTotal){ return -1; } const local = findAt - (hitBefore[i] || 0); return local >= 0 && local < hitCounts[i] ? local : -1; };
	const stepFind = (d)=>{ if(findTotal){ setFindIdx(findAt + d); } };
	React.useEffect(()=>{
		if(!finding || !findTotal){ return undefined; }
		const box = textRef.current;
		const el = box ? box.querySelector('mark.is-current') : null;
		const host = el ? el.closest('.dianji-p') : null;
		return host ? scrollToParagraph(host, box, el) : undefined;
	}, [finding, findTotal, findAt, data]);

	const sourceName = book && book.source ? book.source.name : '';
	const citeBase = { title: book ? book.title : '', author: book ? book.author : '', dynasty: book ? book.dynasty : '', chapterTitle, sourceName, mine: !!mine };
	const citeKey = (from, to)=>citeKeyOf({ book: book ? book.id : bookId, mine, chapter: idx, ...(from === undefined ? {} : { from, to }) });
	// 这一段现在挂在参考里的那条引文的定位键:按引文原文找回到这一段的为准(书库重建后键里的段号可能落在别的文字上);
	// 刚点了「引」、清单还没重读完时先按键认(那条被找回到了别处的不认)
	const citedKeyAt = (i)=>{
		// 退役的旧引文按原文找回到这一段、仍挂在参考里的也认(否则移不出,再点「引」还会造一条同原文的)
		const r = (citeRecs[i] || []).find((x)=>x.single && x.active && !x.retired) || (citeRecs[i] || []).find((x)=>x.single && x.active);
		if(r){ return r.key; }
		const k = citeKey(i, i);
		return cited[k] && !citeMoved[k] ? k : '';
	};
	// 同一段的「引」连点两下:第二下等第一下办完(不然两次都查不到已有记录,会建出两条同号引文)
	const citeBusy = React.useRef({});
	const cite = async (from, to)=>{
		const key = citeKey(from, to);
		if(citeBusy.current[key]){ return; }
		citeBusy.current[key] = true;
		try{ await citeOnce(from, to, key); }finally{ delete citeBusy.current[key]; }
	};
	const citeOnce = async (from, to, key)=>{
		const whole = from === undefined;
		const list = (whole ? blocks : blocks.slice(from, to + 1)).map(blockPlain).filter(Boolean);
		const activeKey = !whole && from === to ? citedKeyAt(from) : (cited[key] ? key : '');
		if(activeKey){
			try{
				const r = await unciteFromAiAnalysis(activeKey);
				setCited((m)=>({ ...m, [activeKey]: '' }));
				message.success(`已从 AI 分析的参考里移出(现在共 ${r.total} 项)`);
			}catch(e){ message.error('没能移出:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); }
			return;
		}
		const no = whole ? 0 : (nums[from] || from + 1);
		try{
			const r = await citeToAiAnalysis({
				key,
				name: citationName({ title: book.title, chapterTitle: whole ? chapterTitle : `${chapterTitle} 第 ${no} 段` }),
				text: buildCitationText({ ...citeBase, paragraphs: list, ...(whole ? {} : { from: no - 1 }) }),
				citeSrc: whole ? { ...citeBase, edition: book.edition, license: book.source ? book.source.license : '' } : citeSrc(from, 0),
			});
			setCited((m)=>({ ...m, [key]: r.materialId }));
			message.success(`已加入 AI 分析的参考(现在共 ${r.total} 项);到「AI分析」提问时会带上。再点一次可移出`);
		}catch(e){ message.error(CITE_ERRORS[e && e.message] || '没能加入参考:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); }
	};
	// 被引:这一段进过 AI 分析几次(引文)+ 存回了几条 AI 解释;点开列出来,解释可跳到笔记里那一条
	// 每段存回的 AI 解释:预先按段分好(此前每段每次重画都把全书批注过一遍,段数 × 批注数)
	const { bookNotes: allBookNotes, paraOf: noteParaOf } = notesApi;
	const aiNotesByPara = React.useMemo(()=>{
		const m = {};
		allBookNotes.forEach((n)=>{ if(n.ai && n.chapter === idx){ const p0 = noteParaOf(n.id); if(p0 !== null && p0 !== undefined){ (m[p0] = m[p0] || []).push(n); } } });
		return m;
	}, [allBookNotes, noteParaOf, idx]);
	const aiNotesAt = (i)=>aiNotesByPara[i] || NONE;
	const openClaim = (id)=>{ const ui = getWorkspaceUi() || {}; requestOpenClaim(id, typeof ui.navigate === 'function' ? (k)=>ui.navigate(k) : null); };
	// 验证这句:用选中的原句起一条断语(带出处与锚点),切到「验证」页补判据;同一处原文已有断语就打开那条(与笔记卡「拿去验证」同一条路)
	const verifySel = ()=>{
		if(!sel || !book){ return; }
		const s0 = sel;
		const source = { book: book.id, mine: !!mine, chapter: idx, title: book.title, chapterTitle, page: pageOf(s0.para, s0.start), anchor: makeAnchor(notesApi.texts[s0.para], s0.para, s0.start, s0.end) };
		if(study.startClaim(source, s0.text, '', true, null, notesApi.texts).ok){ setSel(null); clearSelection(); }
	};
	// 选中的几个字加进读者词表(以后全书库读到都标)
	const addTerm = ({ word, kind, note })=>{
		const r = saveUserTerm({ word, kind, note });
		if(r.full){ message.warning('词表已满:先在「Aa」里的「我的词表」删掉一些'); return; }
		if(!r.ok){ message.error('没能加:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); return; }
		closeSel();
		message.success(entities ? `已加进词表:「${word}」` : `已加进词表:「${word}」(「Aa」里打开「标出人名 / 书名 / 术语」才看得到标注)`);
	};
	// 键盘逐段走:整卷只有一段的「⋯」在 Tab 序列里(游走 tabindex);缺省是读着的那一段
	const [kbPara, setKbPara] = React.useState(-1);
	const actableIdx = React.useMemo(()=>blocks.map((b, i)=>(b.k !== 'h' && b.k !== 'by' && b.k !== 'f' ? i : -1)).filter((i)=>i >= 0), [blocks]);
	const kbAt = actableIdx.indexOf(kbPara) >= 0 ? kbPara : (actableIdx.find((i)=>i >= midBlock) !== undefined ? actableIdx.find((i)=>i >= midBlock) : actableIdx[0]);
	React.useEffect(()=>{ setKbPara(-1); }, [bookId, idx]);
	// 记住的那一段已经滚出可见区(人接着往下读了)、焦点也不在它上面:改回「读着的那一段」—— 再按 Tab 落在读到的地方,不把位置拉回去
	React.useEffect(()=>{
		if(kbPara < 0){ return; }
		const box = textRef.current;
		const el = box ? box.querySelector(`[data-p="${kbPara}"]`) : null;
		if(!el || el.contains(document.activeElement)){ return; }
		const top = offsetTopWithin(el, box);
		const pos = scrollPosOf(box);
		if(top === null || top + sizeAlong(el, box) < pos || top > pos + viewLenOf(box)){ setKbPara(-1); }
	}, [midBlock]);   // eslint-disable-line react-hooks/exhaustive-deps
	const navPara = (from, key)=>{
		const at = actableIdx.indexOf(from);
		if(at < 0 || !actableIdx.length){ return; }
		const to = key === 'Home' ? 0 : (key === 'End' ? actableIdx.length - 1 : Math.max(0, Math.min(actableIdx.length - 1, at + (key === 'ArrowDown' ? 1 : -1))));
		const j = actableIdx[to];
		setKbPara(j);
		setTimeout(()=>{
			const box = textRef.current;
			const el = box && box.querySelector(`[data-p="${j}"]`);
			const btn = el && el.querySelector('.dianji-handle');
			if(!el || !btn){ return; }
			// 只动正文区自己的滚动条:段落落到可见区外才挪,挪到离顶边四分之一处(不用 scrollIntoView,免得带偏外层)
			const top = offsetTopWithin(el, box);
			const at = scrollPosOf(box); const view = viewLenOf(box);
			if(top < at + 24 || top + sizeAlong(el, box) > at + view - 24){ setScrollPos(box, top - view / 4); }
			btn.focus();
		}, 0);
	};
	const copyPara = async (i)=>{
		const ok = await copyTextSmart(quoteWithCitation(blockPlain(blocks[i]), citeSrc(i, 0), citeFormat));
		if(ok){ message.success('已复制这一段(带出处)'); }else{ message.error('没能复制'); }
	};
	// 整段收藏:记的段号按记下的原文开头找回(书库重建后段号会变);找不回的不标在任何一段上(笔记里照样列着)
	const markMoves = React.useRef([]);
	const markAt = React.useMemo(()=>{
		const m = {};
		const moves = [];
		if(!book || !plainTexts.length){ markMoves.current = moves; return m; }
		marks.forEach((x)=>{
			if(x.book !== book.id || x.mine !== !!mine || x.chapter !== idx){ return; }
			const r = reanchorByHead(plainTexts, x.paragraph, x.text);
			if(r.status !== 'lost' && !m[r.para]){ m[r.para] = x; if(r.status === 'moved'){ moves.push({ from: x, to: r.para }); } }
		});
		markMoves.current = moves;
		return m;
	}, [marks, book, mine, idx, plainTexts]);
	// 找回到别段的收藏:把记的段号就地改成现在的(书库重建是永久的;不改的话,同一段号上新收的一条会与它撞身份,点「收藏」反而删了那条)
	React.useEffect(()=>{
		if(!markMoves.current.length){ return; }
		const next = relocateDianjiMarks(markMoves.current);
		if(next !== marks){ onMarks(next); }
	}, [markAt]);   // eslint-disable-line react-hooks/exhaustive-deps
	const isMarked = (i)=>!!markAt[i];
	const mark = (i)=>{
		const had = markAt[i];
		// 已收的那一段:移出原来那条;没收:按现在的段号与原文收(明确的收 / 移出,不靠切换猜)
		const r = had ? setDianjiMark(had, false) : setDianjiMark({ book: book.id, mine: !!mine, chapter: idx, paragraph: i, title: book.title, chapterTitle, text: blockPlain(blocks[i]).replace(/\s+/g, ' ').slice(0, DIANJI_MARK_TEXT_MAX) }, true);
		if(r.full){ message.warning('整段收藏已满 500 条:先到「笔记」里移出一些'); return; }
		if(r.ok === false){ message.error('没能记下:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); return; }
		onMarks(r.list);
		if(r.marked){ message.success('已收进整段收藏'); return; }
		// 移出:可撤回(⌘Z 或提示里的「撤销」)—— 放回原来那条(原段号与原文);已经又收回来了就不动,满了如实报
		const was = had;
		const undo = pushDianjiUndo({ label: '移出的整段收藏', undo: ()=>{ const u = setDianjiMark(was, true); if(u.ok !== false){ onMarks(u.list); } return u.full ? { ok: false } : u; } });
		const key = `dianji-unmark-${i}`;
		message.open({ key, type: 'success', duration: 8, content: <span>已移出整段收藏 <XQButton size="small" type="link" onClick={()=>{ undo(); message.destroy(key); }}>撤销(⌘Z)</XQButton></span> });
	};
	const bookMarks = marks.filter((m)=>book && m.book === book.id && m.mine === !!mine);
	// 侧栏收着时,开关上的小数字 = 这本书的批注 + 整段收藏(侧栏里有东西,外面看得见:系统状态可见,可用性启发式第 1 条)
	const noteCount = notesApi.bookNotes.length + bookMarks.length;
	// ── 划线 / 批注 ──
	const headOf = (para)=>{ let h = -1; headIdx.forEach((i)=>{ if(i <= para){ h = i; } }); return h >= 0 ? blockPlain(blocks[h]) : ''; };
	const pageKeyOf = (para, at)=>(mine ? '' : pageAtOffset(blocks[para], pagesOf[para], at));
	const pageOf = (para, at)=>pageIdOf(pageKeyOf(para, at));
	// 对照的「金线」:左边选中的那句在底本里的位置 —— 底本翻到那一页(按行款转录的书)或滚到那一段(来源原段落),描金;对不上就不画、照实说
	// 对照栏没摆出来(专注 / 窗口窄)时不算:不然右边看不见的底本也会翻页,底边状态栏的「原书第几叶」跟着变
	const compareShown = !focus && wantLayer === 'both' && compareFits(width, fontPx);
	const goldText = compareShown && sel && sel.text && data && data.idx === idx && !scanBook ? sel.text : '';
	const goldSel = goldText ? `${sel.seq || 0}:${sel.para}:${sel.start}:${sel.end}` : '';
	const gold = React.useMemo(()=>{
		if(!goldText || !data){ return null; }
		if(Array.isArray(data.basePages)){
			return locateInFolios(data.basePages, pageKeyOf(sel.para, sel.start), goldText, unitsIntoPage(blocks, sel.para, sel.start));
		}
		// 同一句底本几段都有时按前后文挑:把左边这一段里选区前后的原文一起交过去
		const src = `${notesApi.texts[sel.para] || ''}`;
		const around = { before: src.slice(0, sel.start), after: src.slice(sel.end) };
		return locateInParagraphs(data.base, paraByRatio(notesApi.texts, sel.para, sel.start, data.base), goldText, contentKeys(around.before).length, around);
	}, [goldSel, data]);   // eslint-disable-line react-hooks/exhaustive-deps
	React.useEffect(()=>{ if(gold && gold.page){ setPinPage(gold.page); } }, [gold]);
	React.useEffect(()=>{
		const cmp = compareRef.current;
		const m = gold && cmp ? cmp.querySelector('.dianji-folio-mark') : null;
		// 底本页里先横向滚到那一列,再把对照栏竖向滚到看得见(窗口矮、金线在列的下半截时)
		if(m){ revealInScroller(m, cmp.parentElement, { chain: true }); }
	}, [gold, pinPage]);
	const citeSrc = (para, at)=>({ ...citeBase, head: headOf(para), edition: book ? book.edition : '', page: pageOf(para, at), license: book && book.source ? book.source.license : '' });
	const study = useNoteStudy({ book, mine, idx, ready: !!data && data.idx === idx, chapterTitle, notesApi, blocks, nums, plainTexts, localChapters, verifyClaims, citeBase, citeSrc, citeFormat, openClaim });
	const selNote = sel ? (sel.noteId ? notesApi.bookNotes.find((n)=>n.id === sel.noteId) : null) || null : null;
	// 选中工具条摆在哪:选区(或那条划线 / 那一段)在正文滚动区里的位置。量的是屏幕坐标(缩放后的视觉 px),
	// 经全站单一出口 pointerLocalRatio 折回布局 px,再加上滚动区自己的滚动量 —— 工具条挂在滚动区里,跟着正文一起滚
	// below = 跨行的选区:工具条贴在选区末端(松开鼠标处)的下方,不压住选中的字(离指针近,费茨定律;主流标注工具同一做法)
	const anchorFrom = (m)=>{
		const box = textRef.current;
		const rect = m && m.rect;
		if(!box || !rect || (!rect.width && !rect.height)){ return null; }
		const br = box.getBoundingClientRect();
		const { kx, ky } = pointerLocalRatio(box, br);
		const cx = m.endX !== undefined ? m.endX : (rect.left + rect.right) / 2;
		// 竖排:内容向左溢出,挂在滚动区里的工具条横坐标要加上(为负的)scrollLeft 才跟着正文
		const sx = isVerticalBox(box) ? (box.scrollLeft || 0) : 0;
		return { top: (rect.top - br.top) * ky + box.scrollTop, bottom: (rect.bottom - br.top) * ky + box.scrollTop, cx: (cx - br.left) * kx + sx, shiftX: sx, hostW: box.clientWidth, viewTop: box.scrollTop + 4, viewBottom: box.scrollTop + box.clientHeight - 4, below: !!m.below };
	};
	const rectOfEl = (sel0)=>{ const box = textRef.current; const el = box && box.querySelector(sel0); return el ? { rect: el.getBoundingClientRect() } : null; };
	// 量选区:一行内 = 整个选区的框;跨行 = 最后一行那一截(末端)
	const measureRange = (range)=>{
		try{
			const rects = Array.from(range.getClientRects()).filter((r)=>r.width || r.height);
			if(!rects.length){ return { rect: range.getBoundingClientRect() }; }
			const first = rects[0]; const last = rects[rects.length - 1];
			if(last.top - first.top < Math.max(4, first.height / 2)){ return { rect: range.getBoundingClientRect() }; }
			return { rect: last, endX: last.right, below: true };
		}catch(e){ return null; }
	};
	// 工具条的量法记下来:侧栏开合、改字号、窗口变宽窄后正文重排,按同一量法再量一次(不停在旧坐标上)
	const anchorSrcRef = React.useRef(null);
	const selSeqRef = React.useRef(0);
	const placeSel = (next, measure)=>{ anchorSrcRef.current = measure || null; setSel(next ? { ...next, seq: (selSeqRef.current += 1), anchor: measure ? anchorFrom(measure()) : null } : null); };
	React.useEffect(()=>{
		const box = textRef.current;
		// 走全站统一入口(回调挪到下一帧、同帧多次通知合并):工具条重定位不与这一帧的排版回环
		const ro = box ? createDeferredResizeObserver(()=>{ const m = anchorSrcRef.current; if(m && selRef.current){ setSel((s0)=>(s0 ? { ...s0, anchor: anchorFrom(m()) } : s0)); } }) : null;
		if(!ro){ return undefined; }
		ro.observe(box);
		const inner = box.querySelector('.dianji-text');
		if(inner){ ro.observe(inner); }
		return ()=>ro.disconnect();
	}, [data, sideOpen]);
	// 收起工具条;键盘开的(段旁「⋯ → 选中整段」/ H)把焦点还给那一段的「⋯」
	const closeSel = ()=>{
		const s0 = selRef.current;
		anchorSrcRef.current = null;
		setSel(null);
		clearSelection();
		if(s0 && s0.viaKey){ setTimeout(()=>{ const b = textRef.current && textRef.current.querySelector(`[data-p="${s0.para}"] .dianji-handle`); if(b){ b.focus(); } }, 0); }
	};
	const onTextMouseUp = ()=>{
		setTimeout(()=>{
			const a0 = selectionAnchor(textRef.current);
			if(!a0){ return; }
			// 划线 / 批注最多记 DIANJI_NOTE_EXACT_MAX 字(与锚点同一上限):选得更长按上限收短,并在工具条上说明;
			// 「这几个字是不是已经划过」按收短后的起止比(否则再划一次会出一条一模一样的)
			const clipped = a0.end - a0.start > DIANJI_NOTE_EXACT_MAX;
			const a = clipped ? { ...a0, end: a0.start + DIANJI_NOTE_EXACT_MAX } : a0;
			const t = (notesApi.texts[a.para] || '').slice(a.start, a.end);
			if(!t.trim()){ return; }
			const same = (notesApi.byPara[a.para] || []).find((h)=>h.start === a.start && h.end === a.end);
			let range = null;
			try{ const s = window.getSelection(); range = s && s.rangeCount ? s.getRangeAt(0).cloneRange() : null; }catch(e){ range = null; }
			placeSel({ ...a, text: t, noteId: same ? same.id : '', clipped }, range ? ()=>measureRange(range) : null);
		}, 0);
	};
	// 键盘也能开工具条:段旁「⋯ → 划线 · 批注 · 问 AI」(或 H 键)= 选中整段(正文不可编辑,键盘本身选不出字);同一段已有整段的批注就打开它
	const selectWhole = (i)=>{
		const full = notesApi.texts[i] || '';
		if(!full.trim()){ return; }
		const clipped = full.length > DIANJI_NOTE_EXACT_MAX;
		const end = clipped ? DIANJI_NOTE_EXACT_MAX : full.length;
		const t = full.slice(0, end);
		const same = (notesApi.byPara[i] || []).find((h)=>h.start === 0 && h.end === end);
		clearSelection();
		placeSel({ para: i, start: 0, end, text: t, noteId: same ? same.id : '', viaKey: true, clipped }, ()=>rectOfEl(`[data-p="${i}"] .dianji-p-body`));
	};
	const openNoteAt = (id)=>{
		const para = notesApi.paraOf(id);
		const h = para === null ? null : (notesApi.byPara[para] || []).find((x)=>x.id === id);
		if(h){ placeSel({ para, start: h.start, end: h.end, text: (notesApi.texts[para] || '').slice(h.start, h.end), noteId: id }, ()=>rectOfEl(`[data-ann="${id}"]`)); }
	};
	const upsertSel = (patch)=>{
		if(!sel || !book){ return; }
		const base = selNote || { book: book.id, mine: !!mine, chapter: idx, title: book.title, chapterTitle, page: pageOf(sel.para, sel.start), anchor: makeAnchor(notesApi.texts[sel.para], sel.para, sel.start, sel.end), paraNo: nums[sel.para] || 0, color: 'yellow' };
		const r = notesApi.save({ ...base, ...patch });
		if(r.full){ message.warning('批注已满 3000 条:先到「笔记」里删掉一些'); return r; }
		if(!r.ok){ message.error('没能保存:本机存储写不进(多半是磁盘空间不足;打的字还在,腾出空间后再试)'); return r; }
		closeSel();
		return r;
	};
	const removeNote = (n)=>{
		const r = notesApi.remove(n.id);
		if(!r.ok){ message.error('没能删除:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); return; }
		closeSel();
		const key = `dianji-undo-${n.id}`;
		const undo = pushDianjiUndo({ label: '删掉的批注', undo: ()=>notesApi.save(n) });
		message.open({ key, type: 'success', duration: 8, content: <span>已删掉这条批注 <XQButton size="small" type="link" onClick={()=>{ undo(); message.destroy(key); }}>撤销(⌘Z)</XQButton></span> });
	};
	const copySel = async ()=>{
		if(!sel){ return; }
		const ok = await copyTextSmart(quoteWithCitation(sel.text, citeSrc(sel.para, sel.start), citeFormat));
		if(ok){ message.success('已复制(带出处)'); }else{ message.error('没能复制'); }
	};
	// 问 AI:先把选中的这几个字(连所在整段作上下文)存成引文挂进 AI 分析的参考,带上书上这一处的锚点
	// (AI 的解释可一键存回这里的批注),再把问题预填进 AI 分析的输入框、切过去(不替用户发出)
	const askAi = async (qkey)=>{
		if(!sel || !book){ return; }
		const s0 = sel;
		const anchor = makeAnchor(notesApi.texts[s0.para], s0.para, s0.start, s0.end);
		const no = nums[s0.para] || 0;   // 篇名 / 题署不编号:写「篇名」「题署」,不拿块序冒充段号
		const lab = blockLabel(blocks[s0.para], no);
		const noteAnchor = { book: book.id, mine: !!mine, chapter: idx, title: book.title, chapterTitle, page: pageOf(s0.para, s0.start), anchor, paraNo: no };
		try{
			const r = await citeToAiAnalysis({
				key: citeKeyOf({ book: book.id, mine, chapter: idx, from: s0.para, to: s0.para, span: [s0.start, s0.end] }),
				name: citationName({ title: book.title, chapterTitle: `${chapterTitle} ${lab}` }),
				text: `${buildCitationText({ ...citeBase, paragraphs: [blockPlain(blocks[s0.para])], ...(no > 0 ? { from: no - 1 } : {}) })}\n\n【问到的是这几个字】「${s0.text}」`,
				noteAnchor,
				citeSrc: citeSrc(s0.para, s0.start),
			});
			const quote = `「${s0.text}」〔典${r.citeNo}〕(《${book.title}》${chapterTitle} ${lab})`;
			const q = DIANJI_ASK_QUESTIONS.find((x)=>x.key === qkey);
			const ui = getWorkspaceUi() || {};
			// 存引文那一下里读者又选了别处:不收掉新的选区
			// 比的是选区本身(工具条重新量位置会换一个对象,不算换了选区)
			const stale = ()=>{ const c = selRef.current; return !c || c.para !== s0.para || c.start !== s0.start || c.end !== s0.end; };
			if(!stale()){ setSel(null); clearSelection(); }
			requestDianjiAsk(q ? q.text(quote) : `关于这段原文:${quote}\n`, typeof ui.navigate === 'function' ? (k)=>ui.navigate(k) : null);
		}catch(e){ message.error(CITE_ERRORS[e && e.message] || '没能带到 AI 分析:本机存储写不进(多半是磁盘空间不足,腾出空间后再试)'); }
	};
	const jumpToNote = (n)=>{
		setSideOpen(dock.side ? sideOpen : false);
		// 跳到别的卷:带上批注 id,到了按原文找回位置再打开(分段变了也不会落到别的段)
		if(n.chapter !== idx){ onChapter(n.chapter, n.anchor ? n.anchor.para : null, [], n.id); return; }
		const para = notesApi.paraOf(n.id);
		if(para === null){ return; }
		const box = textRef.current;
		openNoteAt(n.id);
		setTimeout(()=>scrollToParagraph(box && box.querySelector(`[data-p="${para}"]`), box, box && box.querySelector(`[data-ann="${n.id}"]`)), 0);
	};
	// 批注现在在页边第几段:本卷的按原文找回的位置现算;别的卷用记下时的段号
	const paraNoOf = (n)=>{ if(n.chapter === idx){ const p = notesApi.paraOf(n.id); if(p !== null && p !== undefined && nums[p]){ return nums[p]; } } return n.paraNo || 0; };
	// 右栏「实体」点了一个词 / 「引用」点了一段:跳到那里(词还要打开它的小卡 —— 与在正文里点那个词是同一张卡)。
	// 侧栏浮在正文上时先收起;底本层没有整理文:先换回阅读层,画出来以后再跳
	const [pendingJump, setPendingJump] = React.useState(null);   // { ent } 或 { para }
	const jumpInText = (j)=>{
		if(switching){ return; }
		setSideOpen(dock.side ? sideOpen : false);
		if(wantLayer === 'base'){ setPendingJump({ ...j, after: data }); onPrefs({ layer: 'reading' }); return; }
		const box = textRef.current;
		if(j.ent){
			const p = Number(`${j.ent}`.split(':')[0]);
			openEntity(j.ent);
			setTimeout(()=>scrollToParagraph(box && box.querySelector(`[data-p="${p}"]`), box, box && box.querySelector(`[data-ent="${j.ent}"]`)), 0);
			return;
		}
		setHlLocal({ paragraph: j.para, queries: [] });
		setTimeout(()=>scrollToParagraph(box && box.querySelector(`[data-p="${j.para}"]`), box), 0);
	};
	const jumpInTextLatest = useStableFn(jumpInText);
	React.useEffect(()=>{
		if(!pendingJump || wantLayer === 'base' || !data || busy || data === pendingJump.after || data.idx !== idx){ return; }
		const j = pendingJump;
		setPendingJump(null);
		jumpInTextLatest(j);
	}, [pendingJump, wantLayer, data, busy, idx, jumpInTextLatest]);
	const citations = React.useMemo(()=>chapterCitationList(citeRecs, nums), [citeRecs, nums]);
	// 读着的那一段(正文区顶上那一块;篇名、署名不算 —— 往后找第一段正文):状态栏写它的段号,「引用」页按它写出处样子
	const readPara = (()=>{ for(let i = Math.max(0, curBlock); i < blocks.length; i += 1){ const b = blocks[i]; if(b.k !== 'h' && b.k !== 'by' && b.k !== 'f' && nums[i]){ return i; } } return -1; })();
	const citePreview = sideOpen && sideTab === 'cite' && book && readPara >= 0 ? (()=>{
		const t = Array.from(blockPlain(blocks[readPara]));
		return quoteWithCitation(t.length > 24 ? `${t.slice(0, 24).join('')}…` : t.join(''), citeSrc(readPara, 0), citeFormat);
	})() : '';
	// 导出哪些写在文件名与标题里:本卷(卷名)/ 本书 / 筛出的 —— 不悄悄只导出一卷却叫「某书-笔记」
	const exportNotes = async (list, mk, meta)=>{
		const rows = (list || []).map((n)=>({ ...n, paraNo: paraNoOf(n) }));
		const { name, title: docTitle } = notesExportNaming(book, idx, data && data.idx === idx ? chapterTitle : '', meta && meta.scope);
		const r = await downloadTextFile(name, notesToMarkdown(rows, { title: docTitle, marks: mk }), 'text/markdown;charset=utf-8');
		const d = describeSaveResult(r, `已导出 ${rows.length} 条批注${mk && mk.length ? `、${mk.length} 段收藏` : ''}`);
		message[d.type](d.text);
	};
	const hl = hlLocal || highlight;
	const hq = hl && Array.isArray(hl.queries) && hl.queries.length ? hl.queries : NONE;
	// 每段的划线 / 标注:按段算好、引用不变(段落正文用记住的组件画,滚动时读到哪变了不必整卷重画)
	const activeNoteId = sel ? sel.noteId : '';
	// 键盘「选中整段」时系统选区已清掉(正文不可编辑):给这一段铺一层选区底色,工具条开着时看得出选的是哪段(鼠标划选的照常用系统选区)
	const selWholePara = sel && sel.viaKey && !sel.noteId ? sel.para : -1;
	const [meiHot, setMeiHot] = React.useState('');   // 停在哪条眉批上:被批的字加框
	const hlByPara = React.useMemo(()=>{
		const m = {};
		Object.keys(notesApi.byPara).forEach((k)=>{
			const list = notesApi.byPara[k];
			const touched = list.some((h)=>(activeNoteId && h.id === activeNoteId) || (meiHot && h.id === meiHot));
			m[k] = touched ? list.map((h)=>((activeNoteId && activeNoteId === h.id) || (meiHot && meiHot === h.id) ? { ...h, ...(activeNoteId === h.id ? { active: true } : {}), ...(meiHot === h.id ? { hot: true } : {}) } : h)) : list;
		});
		return m;
	}, [notesApi.byPara, activeNoteId, meiHot]);
	// 竖排眉批:这一卷写了批注的划线(按正文先后);天头写得下几个字才画(否则照旧:划线 + 笔记页 + 开了朱批的写在字旁)
	const meiItems = React.useMemo(()=>{
		const out = [];
		Object.keys(notesApi.byPara).map(Number).sort((a, b)=>a - b).forEach((k)=>{
			notesApi.byPara[k].filter((h)=>`${h.note || ''}`.trim()).sort((a, b)=>a.start - b.start).forEach((h)=>out.push({ id: h.id, note: `${h.note}`.trim(), text: `${notesApi.texts[k] || ''}`.slice(h.start, h.end) }));
		});
		return out;
	}, [notesApi.byPara, notesApi.texts]);
	const meiBand = meiBandPx(fontPx, boxH);
	const meiOn = vertical && meipi && wantLayer !== 'base' && meiItems.length > 0 && meiPerCol(fontPx, meiBand) >= MEI_MIN_CHARS && meiTextRoom(fontPx, boxH, meiBand) >= MEI_TEXT_MIN;
	// 改排版(字号 / 行距 / 字体…)、天头眉批出来或收起(写下第一条批注 / 删掉最后一条 / 窗口变高变矮)、页码段号开合:正文重排后落回读到的那一处。
	// 竖排的滚动量从右头量、是个绝对值,重排后不重落就停在别的段上;WebKit 也不做滚动锚定。横竖切换另有一处落回(落到段首),这里不管。
	// 落一次后过一会儿再补两次(字体晚到又排一遍);期间读者自己滚了就不再补
	const reflowSig = `${JSON.stringify({ ...typo, writing: '' })}|${meiOn ? meiBand : 0}|${showPages}|${showParaNo}|${entities}|${zhupi}`;
	const reflowSigRef = React.useRef('');
	React.useLayoutEffect(()=>{
		const prev = reflowSigRef.current;
		reflowSigRef.current = reflowSig;
		const box = textRef.current;
		if(!prev || prev === reflowSig || !box || !data || wantLayer === 'base' || scanBook){ return undefined; }
		const para = curBlockRef.current;
		const at = curExactRef.current;
		let set = null;
		let live = true;
		const aim = ()=>{
			if(!live){ return; }
			if(set !== null && Math.abs(scrollPosOf(box) - set) > 2){ live = false; return; }
			const el = box.querySelector(`[data-p="${para}"]`);
			const top = el ? offsetTopWithin(el, box) : null;
			if(top === null){ return; }
			keepPinRef.current = true;
			setScrollPos(box, top + at * sizeAlong(el, box) - 32);
			set = scrollPosOf(box);
		};
		aim();
		const timers = [setTimeout(aim, 60), setTimeout(aim, 240)];
		if(typeof document !== 'undefined' && document.fonts && document.fonts.ready){ document.fonts.ready.then(aim); }
		return ()=>{ live = false; timers.forEach(clearTimeout); };
	}, [reflowSig]);   // eslint-disable-line react-hooks/exhaustive-deps
	const entPropsByPara = React.useMemo(()=>entsByPara.map((list, i)=>(list || []).map((x)=>({ start: x.start, end: x.end, kind: x.ent.kind, key: `${i}:${x.start}`, label: x.ent.label }))), [entsByPara]);
	const onNoteStable = useStableFn(openNoteAt);
	const onEntityStable = useStableFn(openEntity);
	// 「目标段」底色画在实际落到的那一段:带批注 id 的按锚点找回,带原文的按原文找回(书库重建后段号会变),否则按段号
	const hp = (()=>{
		if(!hl){ return -1; }
		if(hl.noteId){ const p0 = notesApi.paraOf(hl.noteId); if(p0 !== null && p0 !== undefined){ return p0; } }
		return Number.isInteger(hl.paragraph) ? paraByText(hl.paragraph, hl.text) : -1;
	})();
	const title = book ? book.title : (catalogBook ? catalogBook.title : '');
	const hasPages = !!(data && Array.isArray(data.basePages));
	const scanOnly = !!(book && book.layout === 'scan');

	const toc = book ? <DianJiToc chapters={book.chapters} current={idx} curPara={curHeadPara} onGo={go} float={!dock.toc} /> : null;
	const text = data ? (
		<div className={`dianji-text${showParaNo ? ' has-pno' : ''}${paraActs === 'always' ? ' is-acts-always' : ''}`} onMouseUp={onTextMouseUp} onKeyUp={(e)=>{ if(e.shiftKey){ onTextMouseUp(); } }}>
			{/* 跳转链接(WCAG 技术 G123):只在键盘聚焦时出现;钉在正文可见区顶上(竖排时钉在右边),聚焦它不会把读的位置拉回卷首 */}
			<div className="dianji-skip" role="group" aria-label="跳转">
				<button type="button" onClick={()=>{ const h = textRef.current && textRef.current.querySelector('.dianji-handle[tabindex="0"]'); if(h && h.focus){ h.focus({ preventScroll: true }); } }}>到读着的那一段(「⋯」)</button>
				<button type="button" onClick={()=>{ const f = textRef.current && textRef.current.querySelector('.dianji-chapter-foot'); if(f && f.focus){ f.focus(); } }}>到卷末(上一卷 / 下一卷)</button>
			</div>
			<h1 className="dianji-chapter-title">{data.title}</h1>
			{blocks.map((b, i)=>{
				const pb0 = Array.isArray(b.pb) && b.pb.length && b.pb[0][0] === 0 ? b.pb[0][1] : '';
				const actable = b.k !== 'h' && b.k !== 'by' && b.k !== 'f';
				return (
					<div key={i} data-p={i} className={`dianji-p is-${b.k}${i === hp ? ' is-target' : ''}${isMarked(i) ? ' is-marked' : ''}${i === midBlock ? ' is-reading' : ''}${selWholePara === i ? ' is-selected' : ''}`}>
						<div className="dianji-p-gut" aria-hidden={!pb0}>
							{showParaNo && nums[i] ? <span className="dianji-pno" aria-hidden="true">{nums[i]}</span> : null}
							{pb0 && !mine ? <PageMark id={pb0} onPage={onPage} hidden={!showPages} gutter /> : null}
						</div>
						<div className="dianji-p-body"><BlockViewMemo block={b} queries={finding ? findQueries : hq} current={finding ? currentHitOf(i) : -1} onPage={!mine ? onPage : null} showPages={showPages && !mine} highlights={hlByPara[i] || NONE} zhupi={zhupi && !meiOn} onNote={onNoteStable}
							entities={entPropsByPara[i] || NONE} onEntity={onEntityStable} view={scriptConv} figureBook={!mine ? bookId : undefined} /></div>
						{actable ? (
							<DianJiParaActs no={nums[i]} cited={!!citedKeyAt(i)} marked={isMarked(i)} cites={citeRecs[i] || []} aiNotes={aiNotesAt(i)} claims={verifyByPara[i] || []} claimVerdictOf={claimVerdict} claimTextOf={claimVerdictText}
								tabbable={i === kbAt} hint={paraHint && paraActs !== 'always' && i === kbAt} onUsed={paraHint ? ()=>onPrefs({ paraHint: false }) : null} onFocusPara={()=>setKbPara(i)} onNav={(k)=>navPara(i, k)}
								onSelect={()=>selectWhole(i)} onCite={()=>cite(i, i)} onMark={()=>mark(i)} onCopy={()=>copyPara(i)}
								onOpenAiNote={(n)=>{ if(n){ openSideAt('marks'); openNoteAt(n.id); } }} onOpenClaim={openClaim}
								hls={(notesApi.byPara[i] || []).map((h)=>({ id: h.id, text: (notesApi.texts[i] || '').slice(h.start, h.end), note: h.note }))} onOpenNote={openNoteAt}
								ents={(entsByPara[i] || []).map((x)=>({ key: `${i}:${x.start}`, label: x.ent.label, kindLabel: DIANJI_ENTITY_KIND_LABELS[x.ent.kind] || '' }))} onOpenEntity={openEntity}
								pages={!mine && Array.isArray(b.pb) ? b.pb.map((x)=>({ id: x[1], label: pageLabel(x[1]).long })) : []} onOpenPage={!mine ? onPage : null} />
						) : <div className="dianji-p-acts" aria-hidden="true" />}
					</div>
				);
			})}
			{!blocks.length ? <div className="dianji-inline-note">{scanOnly ? '这本书只有影印本,正文还没录入。' : '这一卷来源里没有文字。'}</div> : null}
			<footer className="dianji-chapter-foot" tabIndex={-1}>
				<XQButton disabled={idx <= 0} onClick={()=>go(idx - 1)}>← 上一卷</XQButton>
				<span>{idx + 1} / {total}</span>
				<XQButton type="primary" disabled={idx >= total - 1} onClick={()=>go(idx + 1)}>下一卷 →</XQButton>
			</footer>
		</div>
	) : null;
	const viewFolio = hasPages ? (data.basePages.find((p)=>p.id === viewPage) || data.basePages[0]) : null;
	const folioIdx = viewFolio ? data.basePages.indexOf(viewFolio) : -1;

	return (
		<div className={`dianji-reader${dock.toc ? '' : ' is-narrow'}${focus ? ' is-focus' : ''} is-theme-${typo.readTheme}`}>
			{focus ? null : <header className="dianji-reader-bar">
				{/* 工具条三组:返回 · 在哪 │ 层次切换 │ 目录 / 查找 / 排版 / 专注 / 侧栏 │ 翻卷;按钮平时无框,悬停才出淡底(桌面应用工具栏的通行做法:按频率取舍、分组) */}
				<XQButton className="dianji-tb is-back" onClick={onBack} aria-label={`返回${backLabel}`} title={`返回${backLabel}(⌘[)`}><XQIcon name="back" />{backLabel}</XQButton>
				<Where title={title} chapterTitle={chapterTitle} head={wantLayer === 'base' ? '' : curHeadText} idx={idx} total={total} unit={unit} />
				<div className="dianji-reader-tools">
					{!mine && !scanBook ? <XQSegmented name="dianji-layer" aria-label="看哪一层:阅读层 / 底本层 / 对照" value={layer} options={LAYER_OPTIONS} onChange={(e)=>{ setPinPage(''); onPrefs({ layer: e.target.value }); }} /> : null}
					<span className="dianji-tb-group" role="group" aria-label="阅读工具">
						{dock.toc ? null : <XQButton className={`dianji-tb${tocOpen ? ' is-on' : ''}`} onClick={()=>{ setSideOpen(false); setTocOpen((v)=>!v); }} aria-expanded={tocOpen} aria-label="目录" title="目录"><XQIcon name="list" /></XQButton>}
						{scanBook ? null : <XQButton className={`dianji-tb${findOpen ? ' is-on' : ''}`} onClick={()=>(findOpen ? closeFind() : openFind())} aria-expanded={findOpen} aria-label="在这一卷里查找" title="在这一卷里查找(⌘F)"><XQIcon name="search" /></XQButton>}
						{scanBook ? null : (
							<XQPopover open={typeOpen} onOpenChange={setTypeOpen} ariaLabel="排版与显示" tabOut initialFocus={typeInitialFocus} placement="bottomRight" overlayClassName="dianji-display-pop" content={(
								<DianJiTypePanel typo={typo} onPrefs={onPrefs} getRoot={getTextRoot} mine={mine} readingLayer={wantLayer !== 'base' && !scanBook} showParaNo={showParaNo} showPages={showPages} zhupi={zhupi} meipi={meipi} citeFormat={citeFormat} entities={entities} userTerms={entIndex.user} paraActs={paraActs} onManageTerms={()=>{ setTypeOpen(false); setTermsOpen(true); }} />
							)}>
								<XQButton ref={aaRef} className={`dianji-tb is-text${typeOpen ? ' is-on' : ''}`} aria-label="Aa 排版与显示" title="排版与显示:字体、字号、底色、字形、行距与版心、看清度,以及段号页码、朱批、人名标注、出处写法">Aa</XQButton>
							</XQPopover>
						)}
						{/* 横 / 竖排放在工具条上:它改变方向键与滚轮的意思,状态要一眼看得见(可用性启发式第 1 条);底本层 / 影印本照原书,不给 */}
						{/* 底本层里竖排不起作用:按钮照样占位、置灰说明(卸掉的话右对齐的工具条整体右跳,刚点的按钮不在鼠标下了) */}
						{scanBook ? null : wantLayer === 'base' ? <XQButton className="dianji-tb is-text" disabled aria-pressed={false} title="底本层照原书版式(本就竖排);竖排开关只在阅读层与对照里用">竖排</XQButton> : <XQButton className={`dianji-tb is-text${vertical ? ' is-on' : ''}`} aria-pressed={vertical} onClick={toggleVertical} title={vertical ?'竖排(自右向左一列列读):点一下换回横排。键盘 ← / PageDown / 空格往下读,→ / PageUp 往回,读到卷末再按 ← 进下一卷' : '竖排:按古籍原样自右向左一列列读'}>竖排</XQButton>}
						{scanBook ? null : <XQButton className="dianji-tb" onClick={()=>{ setFocus(true); setTocOpen(false); if(!dock.side){ setSideOpen(false); } }} aria-label="专注阅读" title="专注阅读:收起目录与侧栏,只留正文(Esc 退出)"><XQIcon name="focus" /></XQButton>}
						<XQButton className={`dianji-tb${sideOpen ? ' is-on' : ''}`} onClick={toggleSide} aria-expanded={sideOpen} aria-label={`侧栏${noteCount ? `(这本书有 ${noteCount} 条笔记)` : ''}`} title={sideOpen ? '收起侧栏' : '打开侧栏:实体 · 笔记 · 引用 · 书内检索 · 本书'}><XQIcon name="sidebar" />{!sideOpen && noteCount ? <span className="dianji-tb-badge" aria-hidden="true">{noteCount > 99 ? '99+' : noteCount}</span> : null}</XQButton>
					</span>
					<span className="dianji-tb-group" role="group" aria-label="翻卷">
						<XQButton className="dianji-tb" disabled={idx <= 0} onClick={()=>go(idx - 1)} aria-label={`上一${unit}`} title={vertical ? `上一${unit}(在卷首按 →)` : `上一${unit}(←)`}><XQIcon name="prev" /></XQButton>
						<XQButton className="dianji-tb" disabled={idx >= total - 1} onClick={()=>go(idx + 1)} aria-label={`下一${unit}`} title={vertical ? `下一${unit}(读到卷末再按 ←)` : `下一${unit}(→)`}><XQIcon name="next" /></XQButton>
					</span>
				</div>
			</header>}
			<div className="dianji-reader-body">
				{!focus && (dock.toc || tocOpen) && toc ? toc : null}
				{/* 正文一列:查找条只盖在正文上方(不横跨目录、对照栏、资料栏) */}
				<div className="dianji-reader-col">
					{findOpen ? (
						<div className="dianji-findbar" role="search" aria-label="在这一卷里查找">
							<XQInput ref={findInputRef} size="small" allowClear value={findText} placeholder="在这一卷里找" title="回车找下一处,Shift + 回车找上一处;Esc 关闭" aria-label="查找的词" className="dianji-findbar-input"
								onChange={(e)=>setFindText(e.target.value)}
								onKeyDown={(e)=>{ if((e.nativeEvent && e.nativeEvent.isComposing) || e.keyCode === 229){ return; } if(e.key === 'Enter'){ e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); }else if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); closeFind(); } }} />
							{/* 上一处 / 下一处 / 关闭:图标按钮(同主流浏览器 / 阅读器的查找条),读屏名照旧 */}
							<span className="dianji-findbar-acts">
								<XQButton size="small" className="dianji-findbar-btn" disabled={!findTotal} onClick={()=>stepFind(-1)} aria-label="上一处" title="上一处(Shift + 回车)"><XQIcon name="up" /></XQButton>
								<XQButton size="small" className="dianji-findbar-btn" disabled={!findTotal} onClick={()=>stepFind(1)} aria-label="下一处" title="下一处(回车)"><XQIcon name="down" /></XQButton>
							</span>
							<span className="dianji-findbar-n" role="status">{!findWord ? '' : (findTotal ? `第 ${findAt + 1} / ${findTotal} 处` : (findQueries.length ? `这一卷没有「${findWord}」` : ''))}</span>
							<XQButton size="small" className="dianji-findbar-btn is-close" onClick={closeFind} aria-label="关闭查找" title="关闭(Esc)"><XQIcon name="close" /></XQButton>
						</div>
					) : null}
				<article className={`dianji-reader-text horosa-script-keep${wantLayer === 'base' ? ' is-base' : ''}${vertical ? ' is-vertical' : ''}${typo.justify ? '' : ' no-justify'}${typo.noteBoost ? ' note-boost' : ''}${focus && focusDim ? ' is-focus-dim' : ''}${switching ? ' is-switching' : ''}${meiOn ? ' has-mei' : ''}`} ref={textRef} tabIndex={0} aria-label={`${title} ${chapterTitle}`} aria-busy={switching || undefined} style={meiOn ? { ...typographyStyle(typo), '--dj-mei-h': `${meiBand}px` } : typographyStyle(typo)}>
					{err ? <XQState status="error" title="这一卷没取到" error={err} onRetry={book ? loadChapter : loadBook} /> : null}
					{!err && (!book || (busy && !data)) ? <XQState status="loading" title="正在取正文…" /> : null}
					{switching ? <div className="dianji-switching" role="status">正在打开第 {idx + 1} {unit}…</div> : null}
					{!err && scanBook && book ? (
						<div className="dianji-text is-scan">
							<h1 className="dianji-chapter-title">{chapterTitle || '影印本'}<small>影印本 · 原书扫描页(正文尚未录入)</small></h1>
							<DianJiScan scans={bookScans} vol={idx} onVol={(x)=>go(x)} page={scanPage} onPage={setScanPage} title={title} />
						</div>
					) : null}
					{!err && data && !scanBook && wantLayer === 'base' ? (
						<div className="dianji-text">
							<h1 className="dianji-chapter-title">{data.title}<small>底本层 · {baseSrc === 'scan' && collation.length ? '对校影印本(原书扫描页,版本可能与转录所据不同)' : (hasPages ? '按原书行款竖排(转录文字,不是影印图)' : '来源原貌')}</small></h1>
							{collation.length ? <div className="dianji-basesrc"><XQSegmented name="dianji-basesrc" aria-label="底本看哪一种" value={baseSrc} options={[{ value: 'text', label: '转录版式' }, { value: 'scan', label: `影印本 · ${collation.length} 册` }]} onChange={(e)=>setBaseSrc(e.target.value)} /></div> : null}
							{baseSrc === 'scan' && collation.length ? <DianJiScan scans={collation} vol={scanVol} onVol={setScanVol} page={scanPage} onPage={setScanPage} title={title} /> : <DianJiFolios data={data} activePage={pinPage} onRef={(id, el)=>{ folioRefs.current[id] = el; }} figureBook={!mine ? bookId : undefined} />}
						</div>
					) : null}
					{!err && data && !scanBook && wantLayer === 'both' && !compareFits(width, fontPx) ? (
						<div className="dianji-inline-note" role="status">窗口太窄,放不下左右对照。<XQButton size="small" onClick={()=>onPrefs({ layer: 'base' })}>改看底本层</XQButton></div>
					) : null}
					{!err && data && !scanBook && wantLayer !== 'base' ? text : null}
					{meiOn && !err && data && !scanBook ? <DianJiMeipi boxRef={textRef} items={meiItems} fs={fontPx} bandPx={meiBand} onOpen={onNoteStable} onHot={setMeiHot} relayout={`${data.idx}|${blocks.length}|${JSON.stringify(typo)}|${showPages}|${showParaNo}|${entities}|${sideOpen}|${focus}`} /> : null}
					{sel && book && wantLayer !== 'base' ? (
						<DianJiSelectBar text={sel.text} draftKey={sel.noteId ? `n:${sel.noteId}` : `${mine ? 'm' : 'b'}:${book ? book.id : bookId}:${idx}:${sel.para}:${sel.start}-${sel.end}`} clipped={!!sel.clipped && !selNote} existing={selNote} anchor={sel.anchor || null} onColor={(c)=>upsertSel({ color: c })} onSaveNote={(x)=>upsertSel(x)} onCopy={copySel} onAsk={askAi} onVerify={verifySel} onAddTerm={addTerm} autoFocus={!!sel.viaKey}
							onDelete={selNote ? ()=>removeNote(selNote) : null} onClose={closeSel} />
					) : null}
					{entCard && !vertical ? entCard : null}
				</article>
				</div>
				{/* 竖排时正文区横向滚动:小卡「钉在底边」会落到本卷最左端看不见 —— 放到正文区外、浮在可见区底部 */}
				{entCard && vertical ? <div className="dianji-entcard-dock" style={entDockStyle()}>{entCard}</div> : null}
				<XQModal open={termsOpen} title={`我的词表(${entIndex.user.length} 条)`} footer={null} onCancel={()=>{ setTermsOpen(false); setTimeout(()=>{ if(aaRef.current){ aaRef.current.focus(); } }, 0); }} width={560} destroyOnClose>
					<p className="dianji-draft-hint">自己加的人名 / 书名 / 术语,以及「不要标」的词;全书库读到都按这里标。加词:选中几个字点「⋯ → 加进词表」,或点正文里的标注。</p>
					<UserTermList terms={entIndex.user} />
				</XQModal>
				{focus ? (
					<div className="dianji-focus-chip" role="status">
						<span className="horosa-script-keep">{title} · {chapterTitle}</span>
						<span>本卷读到 {blocks.length ? Math.min(100, Math.round(((curBlock + 1) / blocks.length) * 100)) : 0}%</span>
						<label><XQSwitch size="small" checked={focusDim} onChange={(v)=>setFocusDim(!!v)} aria-label="只亮读着的那一段" />只亮读着的段</label>
						<XQButton size="small" onClick={()=>setFocus(false)}>退出专注(Esc)</XQButton>
					</div>
				) : null}
				{!focus && !err && data && !scanBook && wantLayer === 'both' && compareFits(width, fontPx) ? (
					<section className="dianji-compare" aria-label="底本对照">
						{hasPages && viewFolio ? (
							<React.Fragment>
								<div className="dianji-compare-bar">
									<XQButton size="small" disabled={folioIdx <= 0} onClick={()=>setPinPage(data.basePages[folioIdx - 1].id)} aria-label="底本前一页">‹</XQButton>
									<span role="status">底本 · {pageLabel(viewFolio.id).long}</span>
									<XQButton size="small" disabled={folioIdx >= data.basePages.length - 1} onClick={()=>setPinPage(data.basePages[folioIdx + 1].id)} aria-label="底本后一页">›</XQButton>
								</div>
								{goldText ? <GoldNote gold={gold} viewId={viewFolio.id} onBack={(id)=>setPinPage(id)} /> : null}
								<div className="dianji-compare-scroll" ref={compareRef}><Folio page={viewFolio} chapterTitle={data.title} active mark={goldRangesOn(gold, viewFolio.id)} /></div>
							</React.Fragment>
						) : (
							<React.Fragment>
								<div className="dianji-compare-bar"><span>底本 · 来源原貌(随左边滚动)</span></div>
								{goldText ? <p className="dianji-compare-note" role="status">{gold ? `金线 = 左边选中的这句在来源原段落里的位置${gold.parts && gold.parts.length ? '(来源里这句跨段,各段各描一截)' : ''}` : '来源原段落里没对上这一整句(用字或分段与整理文不同),没画金线'}</p> : null}
								<div className="dianji-compare-scroll" ref={compareRef}><DianJiFolios data={data} mark={gold && !Array.isArray(data.basePages) ? gold : null} figureBook={!mine ? bookId : undefined} /></div>
							</React.Fragment>
						)}
					</section>
				) : null}
				{focus || !sideOpen || !book ? null : (
					<DianJiSide book={book} mine={mine} tab={sideTab} onTab={(t)=>onPrefs({ sideTab: t })} float={!dock.side} bookMarks={bookMarks}
						entityPanel={{ rows: entityRows, enabled: !!entities, ready: !!entIndex.ready, activeKey: ent && !sel ? ent.key : '', onOpen: (key)=>jumpInText({ ent: key }), onEnable: ()=>onPrefs({ entities: true }) }}
						citePanel={{ whole: !scanOnly, wholeCited: !!cited[citeKey()], onCiteWhole: ()=>cite(), citeDisabled: !blocks.length, citations, onOpenPara: (p)=>jumpInText({ para: p }),
							citeFormat, onCiteFormat: (v)=>onPrefs({ citeFormat: v }), preview: citePreview }}
						notesPanel={{ notes: notesApi.bookNotes, chapter: idx, lost: notesApi.lost, moved: notesApi.moved, paraNoOf, activeId: sel ? sel.noteId : '', onOpen: jumpToNote, onSave: (n)=>{ const r = notesApi.save(n); if(!r.ok){ message.error('没能保存:本机存储写不进(多半是磁盘空间不足;打的字还在编辑框里)'); } return r; }, onRemove: removeNote, onExport: exportNotes, study, claims: bookClaims, focusClaims: claimsFocus, onClaimsFocused: ()=>setClaimsFocus(0), onOpenPara: (p)=>jumpInText({ para: p }), onSendToAi: async (list, mk)=>{ try{ const r = await sendNotesToAiAnalysis(list, { title: `《${book.title}》笔记`, marks: mk || [] }); message.success(`已加入 AI 分析的参考(现在共 ${r.total} 项)`); }catch(e){ message.error(citeErrorText(e)); } } }}
						onOpenMark={(m)=>{ setSideOpen(dock.side ? sideOpen : false); if(m.chapter !== idx){ onChapter(m.chapter, m.paragraph, m.queries, undefined, m.text); return; } const p = paraByText(m.paragraph, m.text); setHlLocal({ paragraph: p, queries: m.queries || [] }); const box = textRef.current; setTimeout(()=>scrollToParagraph(box && box.querySelector(`[data-p="${p}"]`), box), 0); }} />
				)}
			</div>
			{focus || !book ? null : (
				<DianJiStatusBar
					where={[chapterTitle, wantLayer === 'base' ? '' : curHeadText, wantLayer !== 'base' && readPara >= 0 ? `第 ${nums[readPara]} 段` : ''].filter((x, i, a)=>x && a.indexOf(x) === i).join(' · ')}
					page={scanBook ? `影印本第 ${scanPage} 页` : (!mine && wantLayer !== 'base' && viewPage ? `原书${pageLabel(viewPage).long}` : '')}
					punct={scanBook ? null : readingLayoutOf(book, mine)}
					source={book.source ? [book.source.name, book.source.license].filter(Boolean).join(' · ') : ''}
					notes={noteCount} claims={bookClaims.length} cites={citations.length}
					onNotes={()=>openSideAt('marks')} onClaims={()=>{ openSideAt('marks'); setClaimsFocus((x)=>x + 1); }} onCites={()=>openSideAt('cite')} />
			)}
		</div>
	);
}
