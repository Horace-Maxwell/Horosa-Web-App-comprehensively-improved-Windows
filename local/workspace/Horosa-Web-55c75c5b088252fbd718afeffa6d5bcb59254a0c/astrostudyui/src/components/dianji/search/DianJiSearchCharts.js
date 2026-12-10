import React from 'react';
import { XQInput } from '../../xq-ui';
import { DIANJI_ERAS } from '../../../utils/dianjiText';
import { containsNeutral } from '../../../utils/scriptNeutralMatch';
import { rareSafeText } from '../../../utils/rareChars';

// 检索结果的分布(按门类 / 按时代 / 按书各有几段),同时就是筛选:每一条是按钮,点了只看它、再点取消,可多选。
// 每组的数按「另两组的勾选已生效」算(后端分面口径),勾了以后数字仍可信;勾着的项这次没有命中也列出(数为 0),好取消。
export const DIST_SHOW = 8;

// 勾着却不在这次结果里的项补上(数 0)
export function withSelected(items, selected, labelOf){
	const out = (items || []).slice();
	(selected || []).forEach((k)=>{ if(!out.some((x)=>x.key === k)){ out.push({ key: k, label: (labelOf && labelOf(k)) || k, count: 0 }); } });
	return out;
}

// 最早见于哪个时代(年代待考的不算)
export function earliestEra(eraFacet){
	const has = new Set((eraFacet || []).filter((x)=>x.count > 0).map((x)=>x.name));
	return DIANJI_ERAS.find((e)=>e !== '年代待考' && has.has(e)) || '';
}

// all(展开了其余几项)/ word(找书框里的字)可以由检索页记着(进书再回来照旧);没给就自己记
function BarList({ title, hint, unit, items, selected, onToggle, findable, keepScript, labelOf, all: allProp, onAll, word: wordProp, onWord }){
	const [wordOwn, setWordOwn] = React.useState('');
	const [allOwn, setAllOwn] = React.useState(false);
	// 框里正打着字(焦点在框里)时也留着:书少于阈值时把字删光,框不该在手底下消失、焦点丢到页面上
	const [findFocus, setFindFocus] = React.useState(false);
	const word = wordProp !== undefined ? wordProp : wordOwn;
	const all = allProp !== undefined ? allProp : allOwn;
	const setWord = (v)=>{ if(onWord){ onWord(v); } if(wordProp === undefined){ setWordOwn(v); } };
	const setAll = (v)=>{ if(onAll){ onAll(v); } if(allProp === undefined){ setAllOwn(v); } };
	const sel = new Set(selected);
	const merged = withSelected(items, selected, labelOf);
	const w = word.trim();
	const shown = merged.filter((x)=>!w || containsNeutral(x.label, w));
	const list = !all && !w ? shown.slice(0, DIST_SHOW) : shown;
	const max = Math.max(1, ...merged.map((x)=>x.count));
	return (
		<section className="dianji-dist" aria-label={title}>
			<h3><span>{title}</span>{hint ? <i>{hint}</i> : null}</h3>
			{/* 找书框里有字时一直留着(筛选别处使本数降到阈值以下时,框没了字还在筛,就清不掉了) */}
			{findable && (merged.length > DIST_SHOW || w || findFocus) ? <XQInput size="small" allowClear value={word} onChange={(e)=>setWord(e.target.value)} onFocus={()=>setFindFocus(true)} onBlur={()=>setFindFocus(false)} placeholder={`在 ${merged.length} 本里找`} aria-label={`在${title}里找`} /> : null}
			<ul className="dianji-dist-bars">
				{list.map((x)=>(
					<li key={x.key}>
						<button type="button" className={`dianji-dist-bar${sel.has(x.key) ? ' is-on' : ''}`} aria-pressed={sel.has(x.key)} aria-label={`${x.label}:${x.count} ${unit}${sel.has(x.key) ? '(已选,再点取消)' : '(点了只看它)'}`} title={`${x.label}:${x.count} ${unit}${sel.has(x.key) ? '(已选,再点取消)' : '(点了只看它)'}`} onClick={()=>onToggle(x.key)}>
							<span className={`dianji-dist-label${keepScript ? ' horosa-script-keep' : ''}`}>{rareSafeText(x.label)}</span>
							<span className="dianji-dist-track" aria-hidden="true"><span style={{ width: `${Math.max(x.count ? 3 : 0, Math.round((x.count / max) * 100))}%` }} /></span>
							<i>{x.count}</i>
						</button>
					</li>
				))}
			</ul>
			{!w && shown.length > DIST_SHOW ? <button type="button" className="dianji-link" aria-expanded={all} onClick={()=>setAll(!all)}>{all ? '收起' : `其余 ${shown.length - DIST_SHOW} ${findable ? '本' : '类'}`}</button> : null}
			{w && !shown.length ? <p className="dianji-dist-none">没有书名含「{w}」的</p> : null}
		</section>
	);
}

function EraColumns({ items, selected, onToggle }){
	const sel = new Set(selected);
	const byName = new Map(withSelected(items, selected).map((x)=>[x.key, x]));
	const cols = DIANJI_ERAS.filter((e)=>byName.has(e)).map((e)=>byName.get(e));
	const max = Math.max(1, ...cols.map((x)=>x.count));
	const first = earliestEra(items.map((x)=>({ name: x.key, count: x.count })));
	return (
		<section className="dianji-dist" aria-label="按时代">
			<h3><span>按时代</span>{first ? <i>最早见于{first}</i> : null}</h3>
			<ul className="dianji-dist-cols">
				{cols.map((x)=>(
					<li key={x.key}>
						<button type="button" className={`dianji-dist-col${sel.has(x.key) ? ' is-on' : ''}`} aria-pressed={sel.has(x.key)} aria-label={`${x.label}:${x.count} 段${sel.has(x.key) ? '(已选,再点取消)' : '(点了只看这一时代)'}`} title={`${x.label}:${x.count} 段${sel.has(x.key) ? '(已选,再点取消)' : '(点了只看这一时代)'}`} onClick={()=>onToggle(x.key)}>
							<i>{x.count}</i>
							<span className="dianji-dist-colbar" aria-hidden="true"><span style={{ height: `${Math.max(x.count ? 4 : 0, Math.round((x.count / max) * 100))}%` }} /></span>
							<span className="dianji-dist-label">{x.label}</span>
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}

// ui / onUi:检索页记着的「展开了哪组、找书框的字」(进书再回来照旧)
export default function DianJiSearchCharts({ facets, opts, onToggle, bookTitle, ui, onUi }){
	const f = facets || { category: [], era: [], book: [] };
	const u = ui || {};
	const kept = (group)=>(onUi ? { all: !!(u.distAll && u.distAll[group]), onAll: (v)=>onUi({ distAll: { ...(u.distAll || {}), [group]: v } }) } : {});
	const bookWord = onUi ? { word: u.distWord || '', onWord: (v)=>onUi({ distWord: v }) } : {};
	return (
		<div className="dianji-dists" role="group" aria-label="分布与筛选(点一条只看它,可多选)">
			<BarList title="按门类" hint="点一条只看它" unit="段" items={f.category.map((x)=>({ key: x.name, label: x.name, count: x.count }))} selected={opts.categories} onToggle={(k)=>onToggle('categories', k)} {...kept('category')} />
			<EraColumns items={f.era.map((x)=>({ key: x.name, label: x.name, count: x.count }))} selected={opts.eras} onToggle={(k)=>onToggle('eras', k)} />
			<BarList title="按书" unit="段" findable keepScript items={f.book.map((x)=>({ key: x.id, label: x.title, count: x.count }))} selected={opts.books} onToggle={(k)=>onToggle('books', k)} labelOf={bookTitle} {...kept('book')} {...bookWord} />
		</div>
	);
}
