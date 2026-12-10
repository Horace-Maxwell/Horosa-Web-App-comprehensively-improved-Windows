import React from 'react';
import { XQSelect, XQInput } from '../xq-ui';
import XQIcon from '../xq-icons';
import { claimVerdict, claimVerdictText, claimFilterKey, rateNeedsReview, runConclusive, VERDICT_TONE } from '../../utils/verify/claimDraft';
import { matchesUserQuery } from '../../utils/scriptMode';

// 「验证」页左栏:断语库。
//   · 次序稳定:缺省按新建的先后(改名、运行都不让条目跳位 —— 正在看的那条不会从手底下溜走);另可按最近运行 / 按名字排;
//   · 搜:按名字、原句、出处书名找;按结论分四组 —— 显著支持 · 未见反例 · 未支持(有反例 / 看不出关系)· 未判(还判不了 /
//     未跑完 / 还没跑),组头写条数;上面一排同名的筛选钮(按下 = 只看这一组)。「显著支持」与「未见反例」**不并组**:
//     前者是比较两组 / 占几成的统计检验过了门槛,后者是「是否全都」没找到反例 —— 两种问法的支持不是一回事;
//   · 可收起成一条窄边(只留展开与新建),给命题与结果让出地方;
//   · 底部写库级的多重比较提醒(跑过几次完整检验 —— 旧版里跑出过结论的也算 —— 几次显著支持、全都无效时也预计有几次碰巧显著);
//   · 键盘:整张列表只占一个 Tab 停顿,↑ ↓ / Home / End 在条目间走(macOS 邮件、备忘录的侧栏同款);
//   · 每条前面一个结论记号(✓ ✗ – ? ○ …,与结果页、典籍段旁同一套),「有改动没存」「问法待复核」「导入」(从导出的整条断语文件导入的)写在第二行,不被省略号截掉。
const SORTS = [{ value: 'created', label: '新建的在前' }, { value: 'run', label: '最近运行的在前' }, { value: 'title', label: '按名字' }];
// 按结论分的四组(组的次序 = 显示次序);每条断语落在哪一组只看最近一次运行的结论键
export const CLAIM_GROUPS = Object.freeze([
	{ key: 'holds', label: '显著支持', mark: '✓', tone: 'ok', has: ['holds'] },
	{ key: 'unrefuted', label: '未见反例', mark: '✓', tone: 'muted', has: ['unrefuted'] },
	{ key: 'fail', label: '未支持', mark: '–', tone: 'muted', has: ['refuted', 'not_supported'] },
	{ key: 'open', label: '未判', mark: '○', tone: 'muted', has: ['insufficient', 'partial', 'none'] },
]);
export function claimGroup(c){ const k = claimFilterKey(c); return (CLAIM_GROUPS.find((g)=>g.has.indexOf(k) >= 0) || CLAIM_GROUPS[CLAIM_GROUPS.length - 1]).key; }

export function sortClaims(list, how){
	const out = list.slice();
	if(how === 'run'){ return out.sort((a, b)=>((b.lastRun && b.lastRun.at) || 0) - ((a.lastRun && a.lastRun.at) || 0) || b.createdAt - a.createdAt); }
	if(how === 'title'){ return out.sort((a, b)=>`${a.title}`.localeCompare(`${b.title}`, 'zh-Hans-CN') || b.createdAt - a.createdAt); }
	return out.sort((a, b)=>b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
}
// 检索词按界面简繁同一套比(繁体界面里照屏幕输入繁体也找得到简体存的名字)
export function matchClaim(c, query){
	const t = `${query || ''}`.trim();
	if(!t){ return true; }
	return [c.title, c.quote, c.source && c.source.title, c.source && c.source.chapterTitle].some((x)=>matchesUserQuery(`${x || ''}`, t));
}
// 库级多重比较:每次完整检验按自己的门槛判,全库里纯属偶然也预计有 Σ门槛 次显著(多重比较的错误发现问题讲的就是这件事)。
//   数的是带检验的每一条命题(一条断语里写了几条就算几次;门槛用这一条实际用的、多条时校正过的那个);只数能下结论的那次
//   (试跑 / 中途停下 / 没跑全 / 盘没起出来的都不算);旧版里跑出过结论的也算 —— 看了结果再改出新版,每一版都是一次检验
//   (「分叉路径」、研究者自由度);
//   回收站里的也算:删掉没过的检验不会让做过的检验变少(「抽屉问题」)
export function libraryStats(claims, trash){
	let tested = 0; let holds = 0; let expected = 0; let fromVersions = 0; let fromTrash = 0;
	const count = (run, isVersion, isTrash)=>{
		if(!run || !runConclusive(run)){ return; }
		(run.statements || []).forEach((st)=>{
			if(!st || st.kind === 'implication' || st.verdict === 'insufficient'){ return; }
			tested += 1; if(isVersion){ fromVersions += 1; } if(isTrash){ fromTrash += 1; }
			if(st.verdict === 'holds'){ holds += 1; }
			const th = Number(st.threshold); const a = Number(st.params && st.params.alpha);
			expected += Number.isFinite(th) && th > 0 ? th : (Number.isFinite(a) ? a : 0.01);
		});
	};
	const each = (c, isTrash)=>{ count(c.lastRun, false, isTrash); (c.versions || []).forEach((v)=>count(v.lastRun, true, isTrash)); };
	claims.forEach((c)=>each(c, false));
	(trash || []).forEach((t)=>each(t.entry || t, true));
	return { tested, holds, expected, fromVersions, fromTrash };
}
const VERDICT_MARK = { holds: '✓', unrefuted: '✓', refuted: '✗', not_supported: '–', insufficient: '?', partial: '…', none: '○' };

export const fmtBytes = (n)=>(n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export default function VerifyList({ claims, trash, curId, onPick, onCreate, collapsed, onToggle, runningId, draftIds, clearToken = 0, trashCount = 0, onOpenTrash, storageBytes = 0, storageWarn = false }){
	const [query, setQuery] = React.useState('');
	const [sort, setSort] = React.useState('created');
	const [filter, setFilter] = React.useState('');
	// 新建 / 打开某一条时清掉搜索与筛选(新建的那条不在筛出的结果里,就像没建成)
	React.useEffect(()=>{ if(clearToken){ setQuery(''); setFilter(''); } }, [clearToken]);
	const sorted = React.useMemo(()=>sortClaims(claims, sort), [claims, sort]);
	// 按组排好(组内照选的排序):键盘 ↑ ↓ 的次序与屏幕上一致
	const shown = CLAIM_GROUPS.reduce((acc, g)=>acc.concat(sorted.filter((c)=>claimGroup(c) === g.key && (!filter || filter === g.key) && matchClaim(c, query))), []);
	const shownCounts = {}; shown.forEach((c)=>{ const k = claimGroup(c); shownCounts[k] = (shownCounts[k] || 0) + 1; });
	const lib = React.useMemo(()=>libraryStats(claims, trash), [claims, trash]);
	const libNotes = [lib.fromVersions ? `其中 ${lib.fromVersions} 次是改出新版前的旧版` : '', lib.fromTrash ? `含回收站 ${lib.fromTrash} 次` : ''].filter(Boolean);
	const counts = React.useMemo(()=>{ const o = {}; claims.forEach((c)=>{ const k = claimGroup(c); o[k] = (o[k] || 0) + 1; }); return o; }, [claims]);
	const listRef = React.useRef(null);
	// 正在看的那条换了组(跑完结论变了)或从别处打开:滚到看得见(不抢焦点)
	const curGroup = (()=>{ const c = claims.find((x)=>x.id === curId); return c ? claimGroup(c) : ''; })();
	React.useEffect(()=>{ const b = listRef.current && listRef.current.querySelector(`[data-claim-id="${curId}"]`); if(b && typeof b.scrollIntoView === 'function'){ b.scrollIntoView({ block: 'nearest' }); } }, [curId, curGroup, collapsed]);
	// ↑ ↓ / Home / End:在条目间走并打开那一条(只有当前那条在 Tab 序列里)
	const onListKey = (e)=>{
		if(!shown.length || e.metaKey || e.ctrlKey || e.altKey){ return; }
		const i = Math.max(0, shown.findIndex((c)=>c.id === curId));
		let j = -1;
		if(e.key === 'ArrowDown'){ j = Math.min(shown.length - 1, i + 1); }
		else if(e.key === 'ArrowUp'){ j = Math.max(0, i - 1); }
		else if(e.key === 'Home'){ j = 0; }
		else if(e.key === 'End'){ j = shown.length - 1; }
		if(j < 0){ return; }
		e.preventDefault();
		onPick(shown[j].id);
		setTimeout(()=>{ const b = listRef.current && listRef.current.querySelector(`[data-claim-id="${shown[j].id}"]`); if(b){ b.focus(); b.scrollIntoView({ block: 'nearest' }); } }, 0);
	};
	const tabId = shown.some((c)=>c.id === curId) ? curId : (shown[0] || {}).id;
	const showTools = claims.length > 1 || !!query || !!filter;
	if(collapsed){
		return (
			<aside className="verify-list is-collapsed" aria-label="断语库(已收起)">
				<button type="button" className="verify-icon-btn" onClick={onToggle} aria-expanded="false" aria-label={`展开断语库(${claims.length} 条)`} title="展开断语库"><XQIcon name="sidebar" /></button>
				<button type="button" className="verify-icon-btn" onClick={onCreate} aria-label="新建断语" title="新建断语"><XQIcon name="plus" /></button>
			</aside>
		);
	}
	return (
		<aside className="verify-list" aria-label="断语库">
			<div className="verify-list-head">
				<h2 className="verify-list-h">断语库</h2><span>{claims.length}</span>
				<button type="button" className="verify-icon-btn" onClick={onCreate} aria-label="新建断语" title="新建断语"><XQIcon name="plus" /></button>
				<button type="button" className="verify-icon-btn" onClick={onToggle} aria-expanded="true" aria-label="收起断语库" title="收起断语库"><XQIcon name="sidebar" /></button>
			</div>
			{showTools ? (
				<div className="verify-list-tools">
					<XQInput size="small" allowClear value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="搜名字、原句、书名" aria-label="搜断语(名字、原句、书名)" prefix={<XQIcon name="search" />} />
					<div className="verify-chips" role="group" aria-label="按结论筛">
						<button type="button" aria-pressed={!filter} onClick={()=>setFilter('')}>全部 {claims.length}</button>
						{CLAIM_GROUPS.map((g)=><button key={g.key} type="button" aria-pressed={filter === g.key} onClick={()=>setFilter(filter === g.key ? '' : g.key)}>{g.label} {counts[g.key] || 0}</button>)}
					</div>
					<XQSelect value={sort} onChange={(v)=>setSort(v)} size="small" bordered={false} className="verify-filter" options={SORTS} aria-label="组内排序" />
				</div>
			) : null}
			<ul ref={listRef} onKeyDown={onListKey}>
				{shown.map((c, i)=>{
					const v = claimVerdict(c);
					const g = claimGroup(c);
					const head = i === 0 || claimGroup(shown[i - 1]) !== g ? CLAIM_GROUPS.find((x)=>x.key === g) : null;
					const fk = claimFilterKey(c);
					const st = c.claim && c.claim.statements && c.claim.statements[0];
					const flags = [draftIds && draftIds.has(c.id) ? '有改动没存' : '', rateNeedsReview(st) ? '问法待复核' : '', c.importedAt ? '导入' : ''].filter(Boolean);
					const vt = c.id === runningId ? '正在运行…' : claimVerdictText(c);
					return (
						<React.Fragment key={c.id}>
						{head ? <li className="verify-group-h" aria-hidden="true"><i className={`verify-mark is-${head.tone}`}>{head.mark}</i>{head.label} · {shownCounts[head.key] || 0}</li> : null}
						<li><button type="button" data-claim-id={c.id} tabIndex={c.id === tabId ? 0 : -1} className={`verify-item${c.id === curId ? ' is-on' : ''}`} aria-current={c.id === curId ? 'true' : undefined} onClick={()=>onPick(c.id)}
							title={`${c.title} · ${vt}${flags.length ? ` · ${flags.join(' · ')}` : ''}${c.source ? ` · 出自《${c.source.title}》` : ''}`}>
							{/* 组头只是给眼睛看的(aria-hidden);读屏在每组第一条前面念一句组名与条数,听得出分组边界 */}
							{head ? <span className="verify-sr-only">{head.label}组,{shownCounts[head.key] || 0} 条:</span> : null}
							{/* 记号颜色跟组走:「未见反例」与「显著支持」同是 ✓,但不同组、不同色(两种支持不是一回事) */}
							<span className="verify-item-title horosa-script-keep"><i className={`verify-mark is-${fk === 'unrefuted' ? 'muted' : (VERDICT_TONE[v] || 'muted')}`} aria-hidden="true">{c.id === runningId ? '⟳' : (VERDICT_MARK[fk] || '○')}</i>{c.title}</span>
							<span className="verify-item-meta">{vt}{c.source ? <span className="horosa-script-keep"> · 《{c.source.title}》</span> : null}</span>
							{flags.length ? <span className="verify-item-flags">{flags.join(' · ')}</span> : null}
						</button></li>
						</React.Fragment>
					);
				})}
			</ul>
			{claims.length && !shown.length ? <p className="verify-empty-hint">没有符合的断语。{query ? (filter ? '换个词搜,或点「全部」看所有断语。' : '换个词搜。') : (filter ? '点「全部」看所有断语。' : '')}</p> : null}
			{/* 怎么开始写在右边主区的三步说明里,这里只说一句(两处同一句话读两遍) */}{!claims.length ? <p className="verify-empty-hint">还没有断语</p> : null}
			{lib.tested ? <p className="verify-library">跑过 {lib.tested} 次完整检验{libNotes.length ? `(${libNotes.join(',')})` : ''},{lib.holds} 次显著支持。就算这些断语全都无效,也预计{lib.expected < 1 ? '有不到 1 次' : `约有 ${lib.expected.toFixed(1)} 次`}会碰巧显示支持。</p> : null}
			<div className="verify-list-foot">
				{onOpenTrash ? <button type="button" className="verify-trash-btn" onClick={onOpenTrash}><XQIcon name="delete" />回收站{trashCount ? ` ${trashCount}` : ''}</button> : null}
				{storageBytes ? <span className={storageWarn ? 'is-warn' : ''} title="断语库、没存的改动、回收站一共占的本机存储">{storageWarn ? '本机存储快满了 · ' : ''}占用 {fmtBytes(storageBytes)}</span> : null}
			</div>
		</aside>
	);
}
