import React from 'react';
import { XQDropdown } from '../../xq-ui';
import XQIcon from '../../xq-icons';

// 正文段旁:平时只有状态小记号(收藏 / 在 AI 参考里 / 断语验证结论 / 被引次数),停到这一段(或键盘走到这一段)才出一个「⋯」,
// 点开是这一段的全部操作。做法同主流文档编辑器的块手柄 + 块菜单、古籍阅读站的段落小圆点、主流阅读器的段落焦点:
// 成熟阅读器都不在每段常驻按钮(一卷几百段,常驻按钮是一道竖向噪声,还会把短段撑高)。
// 键盘:整卷正文只有当前段的「⋯」在 Tab 序列里(游走 tabindex,W3C APG);↑↓ / Home / End 换段,回车 / 空格开菜单,
// 在「⋯」上直接按 H 划线批注、Q 引进 AI 参考、B 收藏、C 复制(只在它有焦点时生效,WCAG 2.2 SC 2.1.4 豁免)。
// 悬停出现的「⋯」:指针移上去不消失、Esc 收起菜单(SC 1.4.13);24×24(SC 2.5.8)。
// 记号不只靠颜色(SC 1.4.1):收藏 = 书签形、AI 参考 = 「引」字、验证 = ✓ / ✗ / ? 形状、被引 = 上标数字;全都 aria-hidden,
// 同样的信息由「⋯」的 aria-describedby 一次读出。

// 未跑完(试跑 / 中途停下 / 没跑全)= 「…」,与断语库同一记号(不与「还没跑」的 ○ 混)
const VERIFY_SHAPE = { holds: '✓', refuted: '✗', not_supported: '–', insufficient: '?', partial: '…', none: '○' };
const VERIFY_TONE = { holds: 'ok', refuted: 'bad', not_supported: 'muted', insufficient: 'warn', partial: 'muted', none: 'muted' };
// 结论的说法按问法给(claimTextOf:「都如此吗」的支持只说「未见反例」),与验证页同一口径

// hint = 读者还没用过段旁「⋯」:读着的那一段常显它(其余段仍是停留才出),用过一次就收(识别而非回忆,可用性启发式第 6 条)
// 段里的标注(划线 / 人名书名 / 原书页码)不各占 Tab 停顿,键盘从这里进:hls = [{ id, text, note }]、ents = [{ key, label, kind }]、pages = [{ id, label }]
export default function DianJiParaActs({ no, cited, marked, cites = [], aiNotes = [], claims = [], claimVerdictOf, claimTextOf, tabbable, hint = false, onUsed, onSelect, onCite, onMark, onCopy, onOpenAiNote, onOpenClaim, onNav, onFocusPara, hls = [], ents = [], pages = [], onOpenNote, onOpenEntity, onOpenPage }){
	const [open, setOpen] = React.useState(false);
	const btnRef = React.useRef(null);
	const v0 = claims.length ? claimVerdictOf(claims[0]) : null;
	const textOf = (c)=>(claimTextOf ? claimTextOf(c) : claimVerdictOf(c));
	const citeCount = cites.length + aiNotes.length;
	const statusId = `dianji-pst-${no}`;
	const status = [marked ? '已整段收藏' : '', cited ? '在 AI 分析的参考里' : '', citeCount ? `被引 ${citeCount} 次` : '', claims.length ? `断语验证 ${claims.length} 条,最近:${textOf(claims[0])}` : ''].filter(Boolean).join(';');
	// 做完一件留在本页的事(引用 / 收藏 / 复制),焦点回到这一段的「⋯」:菜单收起后焦点不落到页面上(方向键也就不会被当成翻卷)
	const backFocus = ()=>setTimeout(()=>{ if(btnRef.current){ btnRef.current.focus(); } }, 0);
	const run = (fn, refocus = true)=>{ setOpen(false); if(onUsed){ onUsed(); } if(fn){ fn(); } if(refocus){ backFocus(); } };
	const items = [
		{ key: 'select', label: <span className="dianji-pm-row"><span>选中整段(划线 · 批注 · 问 AI · 验证)</span><kbd>H</kbd></span> },
		{ key: 'cite', label: <span className="dianji-pm-row"><span>{cited ? '✓ 在 AI 分析的参考里 · 移出' : '加入 AI 分析的参考'}</span><kbd>Q</kbd></span> },
		{ key: 'mark', label: <span className="dianji-pm-row"><span>{marked ? '✓ 已整段收藏 · 移出' : '整段收藏'}</span><kbd>B</kbd></span> },
		{ key: 'copy', label: <span className="dianji-pm-row"><span>复制本段(带出处)</span><kbd>C</kbd></span> },
	];
	const cut = (s, n)=>{ const a = Array.from(`${s || ''}`); return a.length > n ? `${a.slice(0, n).join('')}…` : a.join(''); };
	const inline = [];
	if(hls.length && onOpenNote){ inline.push({ key: 'hls', label: `本段划线 ${hls.length} 处`, popupClassName: 'dianji-para-menu-sub', children: hls.map((h)=>({ key: `h:${h.id}`, label: <span className="horosa-script-keep">「{cut(h.text, 16)}」{h.note ? ` · 批注:${cut(h.note, 12)}` : ''}</span> })) }); }
	if(ents.length && onOpenEntity){ inline.push({ key: 'ents', label: `本段人名书名 ${ents.length} 处`, popupClassName: 'dianji-para-menu-sub', children: ents.map((x)=>({ key: `e:${x.key}`, label: <span className="horosa-script-keep">{x.label}{x.kindLabel ? ` · ${x.kindLabel}` : ''}</span> })) }); }
	if(pages.length && onOpenPage){ inline.push(pages.length === 1 ? { key: `p:${pages[0].id}`, label: `看底本这一页(${pages[0].label})` } : { key: 'pgs', label: `看底本(本段跨 ${pages.length} 页)`, popupClassName: 'dianji-para-menu-sub', children: pages.map((pg)=>({ key: `p:${pg.id}`, label: pg.label })) }); }
	if(inline.length){ items.push({ type: 'divider' }); inline.forEach((x)=>items.push(x)); }
	if(citeCount){
		items.push({ type: 'divider' });
		items.push({ key: 'cites', label: `被引 ${citeCount} 次`, popupClassName: 'dianji-para-menu-sub', children: cites.map((c)=>({ key: `c:${c.materialId}`, disabled: true, label: <span className="horosa-script-keep">{c.citeNo ? `〔典${c.citeNo}〕` : ''}{c.name}{c.active ? ' · 现在在参考里' : ''}</span> }))
			.concat(aiNotes.map((n)=>({ key: `n:${n.id}`, label: `存回的 AI 解释:${(n.ai.question || n.ai.excerpt || '').slice(0, 24)}` }))) });
	}
	if(claims.length){
		if(!citeCount){ items.push({ type: 'divider' }); }
		items.push({ key: 'claims', label: `断语验证 ${claims.length} 条 · ${textOf(claims[0])}`, popupClassName: 'dianji-para-menu-sub', children: claims.map((c)=>{ const v = claimVerdictOf(c); return { key: `v:${c.id}`, label: <span><i className={`dianji-mk-verify is-${VERIFY_TONE[v] || 'muted'}`} aria-hidden="true">{VERIFY_SHAPE[v] || '○'}</i> {textOf(c)} · <span className="horosa-script-keep">{`${c.title}`.slice(0, 24)}</span></span> }; }) });
	}
	const onMenuClick = ({ key })=>{
		// 选中整段:焦点交给选中工具条(收起时由阅读器还回来);打开批注 / 断语会离开这里,不抢焦点
		if(key === 'select'){ run(onSelect, false); }
		else if(key === 'cite'){ run(onCite); }
		else if(key === 'mark'){ run(onMark); }
		else if(key === 'copy'){ run(onCopy); }
		else if(key.indexOf('n:') === 0){ const n = aiNotes.find((x)=>`n:${x.id}` === key); run(()=>onOpenAiNote(n), false); }
		else if(key.indexOf('v:') === 0){ run(()=>onOpenClaim(key.slice(2)), false); }
		else if(key.indexOf('h:') === 0){ run(()=>onOpenNote(key.slice(2)), false); }
		else if(key.indexOf('e:') === 0){ run(()=>onOpenEntity(key.slice(2)), false); }
		else if(key.indexOf('p:') === 0){ run(()=>onOpenPage(key.slice(2)), false); }
	};
	const onKey = (e)=>{
		if(e.metaKey || e.ctrlKey || e.altKey){ return; }
		const k = e.key;
		if(k === 'ArrowDown' || k === 'ArrowUp' || k === 'Home' || k === 'End'){ e.preventDefault(); e.stopPropagation(); setOpen(false); onNav(k); return; }
		const lower = `${k}`.toLowerCase();
		if(lower === 'h'){ e.preventDefault(); run(onSelect, false); }
		else if(lower === 'q'){ e.preventDefault(); run(onCite); }
		else if(lower === 'b'){ e.preventDefault(); run(onMark); }
		else if(lower === 'c'){ e.preventDefault(); run(onCopy); }
	};
	return (
		<div className={`dianji-p-acts${open ? ' is-open' : ''}${hint ? ' is-hint' : ''}`}>
			<span className="dianji-p-marks" aria-hidden="true">
				{marked ? <XQIcon name="bookmark" className="dianji-mk-bookmark" /> : null}
				{cited ? <i className="dianji-mk-cite">引</i> : null}
				{claims.length ? <i className={`dianji-mk-verify is-${VERIFY_TONE[v0] || 'muted'}`}>{VERIFY_SHAPE[v0] || '○'}</i> : null}
				{citeCount ? <sup className="dianji-mk-count">{citeCount}</sup> : null}
			</span>
			<XQDropdown trigger={['click']} open={open} onOpenChange={(v)=>{ setOpen(v); if(v && onUsed){ onUsed(); } }} placement="bottomRight" autoFocus overlayClassName="dianji-para-menu"
				menu={{ items, onClick: onMenuClick, defaultActiveFirst: true }}>
				<button type="button" ref={btnRef} className="dianji-handle" tabIndex={tabbable ? 0 : -1} aria-haspopup="menu" aria-expanded={open}
					aria-label={`第 ${no} 段的操作`} aria-describedby={status ? statusId : undefined} onKeyDown={onKey} onFocus={onFocusPara} title="这一段的操作(H 选中整段:划线 · 批注 · 问 AI · 验证 · Q 加入 AI 分析的参考 · B 整段收藏 · C 复制本段)">
					<XQIcon name="more" />
				</button>
			</XQDropdown>
			{status ? <span id={statusId} className="dianji-sr-only">{status}</span> : null}
		</div>
	);
}
