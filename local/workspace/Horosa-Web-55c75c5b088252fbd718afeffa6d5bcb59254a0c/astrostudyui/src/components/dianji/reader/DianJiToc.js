import React from 'react';
import { XQInput } from '../../xq-ui';
import { charCountText } from '../../../utils/dianjiText';
import { NOTE_OPEN, NOTE_CLOSE } from './blocks';

// 阅读器左栏目录:卷 → 篇 两级(篇名来自原书行款 / 来源章节,卷内最多三级缩进)。
// 当前卷默认展开,读到哪一篇就高亮哪一篇(curPara = 正文里当前所在篇名的段序号);别的卷点小三角展开。
// 篇目多时顶上有「在目录里找」:输入后只留名字里含这几个字的卷与篇(都展开),清空回原样。

const stripNotes = (t)=>`${t || ''}`.replace(new RegExp(`${NOTE_OPEN}[^${NOTE_CLOSE}]*${NOTE_CLOSE}`, 'g'), '');
export const TOC_FILTER_MIN = 12;   // 全书篇目超过这么多才给「在目录里找」

// 过滤后的目录:[{ idx, title, charCount, heads:[…], hitTitle }];空词 = 原样
export function filterToc(chapters, word){
	const w = `${word || ''}`.trim();
	const list = Array.isArray(chapters) ? chapters : [];
	if(!w){ return list.map((c)=>({ ...c, heads: c.heads || [] })); }
	const out = [];
	list.forEach((c)=>{
		const heads = (c.heads || []).filter((h)=>stripNotes(h.t).indexOf(w) >= 0);
		const hitTitle = `${c.title || ''}`.indexOf(w) >= 0;
		if(heads.length || hitTitle){ out.push({ ...c, heads, hitTitle }); }
	});
	return out;
}

export default function DianJiToc({ chapters, current, curPara, onGo, float }){
	const [open, setOpen] = React.useState(()=>({ [current]: true }));
	const [word, setWord] = React.useState('');
	const listRef = React.useRef(null);
	React.useEffect(()=>{ setOpen((m)=>(m[current] ? m : { ...m, [current]: true })); }, [current]);
	const totalHeads = (chapters || []).reduce((n, c)=>n + ((c.heads || []).length), 0);
	const filtering = !!word.trim();
	const shown = React.useMemo(()=>filterToc(chapters, word), [chapters, word]);
	// 当前篇保持在目录可见范围里(只动目录自己的滚动条)
	React.useEffect(()=>{
		const box = listRef.current;
		const el = box ? box.querySelector('[aria-current="location"]') || box.querySelector('[aria-current="true"]') : null;
		if(!box || !el){ return; }
		const top = el.offsetTop - box.offsetTop;
		if(top < box.scrollTop + 8 || top > box.scrollTop + box.clientHeight - 40){ box.scrollTop = Math.max(0, top - box.clientHeight / 3); }
	}, [current, curPara, shown]);
	return (
		<nav className={`dianji-reader-toc${float ? ' is-float' : ''}`} aria-label="目录">
			{totalHeads > TOC_FILTER_MIN ? (
				<div className="dianji-toc-find">
					<XQInput size="small" allowClear value={word} onChange={(e)=>setWord(e.target.value)} placeholder={`在目录里找(${totalHeads} 篇)`} aria-label="在目录里找篇名" />
				</div>
			) : null}
			<div className="dianji-toc-scroll" ref={listRef}>
				{filtering && !shown.length ? <p className="dianji-side-hint">目录里没有含「{word.trim()}」的卷或篇。</p> : null}
				<ol className="dianji-toc horosa-script-keep">
					{shown.map((c)=>{
						const heads = c.heads || [];
						const expanded = filtering || !!open[c.idx];
						const isCur = c.idx === current;
						// 读到的篇在这一卷里且列着:只给那一篇实底,卷名只加粗(父子两条实底挨在一起分不清哪个是「此处」)
						const deeper = isCur && expanded && heads.some((h)=>h.para === curPara);
						return (
							<li key={c.idx} className={isCur ? 'is-cur' : ''}>
								<div className="dianji-toc-ch">
									{heads.length && !filtering ? (
										<button type="button" className="dianji-toc-tw" aria-expanded={expanded} aria-label={`${expanded ? '收起' : '展开'}${c.title}的篇目`} onClick={()=>setOpen((m)=>({ ...m, [c.idx]: !expanded }))}>
											<span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
										</button>
									) : <span className="dianji-toc-tw is-blank" aria-hidden="true" />}
									<button type="button" className={`dianji-toc-go${isCur ? ' is-on' : ''}${deeper ? ' is-parent' : ''}`} aria-current={isCur ? 'true' : undefined} onClick={()=>onGo(c.idx, null)} title={`${c.title} · ${charCountText(c.charCount)}`}>
										<span className="dianji-toc-title">{c.title}</span>
										{heads.length ? <span className="dianji-toc-n">{heads.length} 篇</span> : null}
									</button>
								</div>
								{expanded && heads.length ? (
									<ol className="dianji-toc-heads">
										{heads.map((h)=>{
											const on = isCur && h.para === curPara;
											return (
												<li key={h.para} className={`is-lv${h.lv || 1}`}>
													<button type="button" className={on ? 'is-on' : ''} aria-current={on ? 'location' : undefined} onClick={()=>onGo(c.idx, h.para)} title={stripNotes(h.t)}>{stripNotes(h.t)}</button>
												</li>
											);
										})}
									</ol>
								) : null}
							</li>
						);
					})}
				</ol>
			</div>
		</nav>
	);
}
