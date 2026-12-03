import React from 'react';
import { focusIsLost } from '../../utils/focusReturn';
import { XQDropdown } from '../xq-ui';
import { message } from 'antd';
import { getDvaApp } from 'umi';
import XQIcon from '../xq-icons';
import { preloadNavByKey } from '../../utils/navPreload';
import { getLocalCase, listLocalCases, getCaseTypeMeta } from '../../utils/localcases';
import { getLocalChart, listLocalCharts } from '../../utils/localcharts';
import { parseDateTimeParts, parseLocalDateTimeMs } from '../../utils/dateTimeParse';
import { createDeferredResizeObserver } from '../../utils/deferredResizeObserver';
import { attachDockKeepInView } from '../../utils/dockKeepInView';
import { MODULE_SNAPSHOT_META_EVENT } from '../../utils/moduleAiSnapshot';
import { navPageOf } from '../../utils/navCatalog';
import { getDockPins, subscribeDockPins } from '../../utils/quickDockPrefs';
import { caseRestoreKey } from '../../utils/kentangCaseSave';
import CaseVerdictModal from '../user/CaseVerdictModal';
import QuickDockCustomize from './QuickDockCustomize';
import { SAME_CHART_TARGETS, DIRECTION_SUBS, caseTypeOfPage, pageShowsCase, markCaseDetached } from './quickDockTargets';

export { SAME_CHART_TARGETS, caseTypeOfPage };

// 本盘动作栏(底部,全站共享)。全站固定三组、同样的顺序,每页按钮落在同一处:
//   ① 起   —— 「当前盘 ▾ / 当前这一课 ▾」(这一栏在对谁做事;点开换最近打开的盘 / 课,或开全部列表)+
//             命类:「同盘看▾」(用这张命盘换技法打开);卜类:这一法的起课动作 —— 有「此刻」版的用它(此刻起课 / 此刻起局 / 时间卦),
//             没有的用这一法的本名动词(起筮 / 抽牌 / 掷棋…,与左栏那枚同一动作,放在这里是为了每页同一处都能起);工具类:无
//   ② 本法 + 常用 —— 这一法独有、页面别处没有的动作(运限对齐今天、流年 ±、再摇一卦…,超过 4 个收进「更多」),
//             之后是用户自己放的常用按钮(直达某页 / 星运某一页签 / 命盘与事盘列表),末尾「自定义」;同一类页共用一组
//   ③ 记·问 —— 命类:笔记 · 命主实况;卜类:存为事盘 · 断语与结果;都以 AI助手 收尾
// 依据:桌面应用工具栏的通行规范—— 按功能与使用频率分组、最多三组,各处分组与位置保持一致;左端放当前对象与文档级动作、不可自定义,
//   中间区让人自己加 / 删 / 排(「consider letting people customize the toolbar to include their most common items」),
//   右端放始终要在的动作;可用性启发式第 4 条「一致性与标准」。
// 纪律:页面上已可见的控件(页头的新命盘 / 存为命盘 / AI 导出 / 帮助)不进固定位(① 位的起课动作例外,见上;用户自己放的不受此限)。
// 契约由 quickDockContract.test 守护(分组、顺序、AI 恒在、禁复现清单),改动连测试一起改。
const MAX_INLINE_EXTRAS = 4;

// 页面键(page 属性)→ 「同盘看」里的哪一项(当前页不列)。同一个组件挂在几处的(数算类既在「数算」也在「其他」),按当前主导航判
const PAGE_TO_TARGET = { astrochart: 'astrochart', ziwei: 'ziwei', guolao: 'guolao', india: 'indiachart', auxchart: 'auxchart', bazi: 'bazi', direction: 'direction', relativechart: 'relativechart', shusuan: 'shusuan', dongya: 'mingother', zhufang: 'mingother', mingother: 'mingother' };
function DockButton({ item }){
	return (
		<button
			type="button"
			key={item.key}
			className={`horosa-bottom-quick-button${item.active ? ' is-active' : ''}${item.primary ? ' is-primary' : ''}${item.pinned ? ' is-pinned' : ''}`}
			onClick={item.onClick}
			aria-current={item.pinned && item.active ? 'page' : undefined}
			// 跨页动词通用悬停预载:声明 navKey 的项悬停即预载目标 chunk(显式 onHover 优先)
			onMouseEnter={item.onHover || (item.navKey ? ()=>preloadNavByKey(item.navKey) : undefined)}
			disabled={!!item.disabled}
			title={item.title || item.label}
		>
			<span className="horosa-bottom-quick-icon"><XQIcon name={item.icon} /></span>
			<span>{item.label}</span>
		</button>
	);
}

// 弹出菜单挂在 body 下,但 React 事件按组件树冒泡(React 文档 createPortal「Caveats」):菜单里的右键会冒到底栏的右键菜单。
// 在菜单外包一层截住右键冒泡,让菜单项上保持系统默认行为
const stopCtx = (e)=>{ e.stopPropagation(); };
const menuShell = (menu)=><div onContextMenu={stopCtx}>{menu}</div>;

// 菜单按钮:键盘打开时焦点进菜单(antd Dropdown autoFocus),aria-expanded 跟着开合(WAI-ARIA APG「Menu Button」)
function DockMenu({ k, label, icon, items, disabled, primary, onPick }){
	const [open, setOpen] = React.useState(false);
	return (
		<XQDropdown key={k} disabled={!!disabled} trigger={['click']} overlayClassName="horosa-quick-menu" autoFocus dropdownRender={menuShell}
			open={open} onOpenChange={setOpen}
			menu={{ items, onClick: ({ key })=>{ setOpen(false); onPick(key); } }}>
			<button type="button" className={`horosa-bottom-quick-button${primary ? ' is-primary' : ''}`} disabled={!!disabled} aria-haspopup="menu" aria-expanded={open}>
				<span className="horosa-bottom-quick-icon"><XQIcon name={icon} /></span>
				<span>{label}</span>
			</button>
		</XQDropdown>
	);
}

const dvaState = ()=>{ try{ const app = getDvaApp(); return app && app._store ? app._store.getState() : null; }catch(e){ return null; } };

// 订阅 dva 状态里的一小块(当前命盘 / 当前事盘 / 当前页):换盘、换页时底栏跟着重画
function useDvaSlice(pick){
	const read = ()=>{ const st = dvaState(); try{ return st ? pick(st) : undefined; }catch(e){ return undefined; } };
	const [val, setVal] = React.useState(read);
	React.useEffect(()=>{
		let app = null;
		try{ app = getDvaApp(); }catch(e){ app = null; }
		const store = app && app._store;
		if(!store || typeof store.subscribe !== 'function'){ return undefined; }
		const sync = ()=>{ const next = read(); setVal((prev)=>(prev === next ? prev : next)); };
		sync();
		return store.subscribe(sync);
	// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	return val;
}

const pad2 = (n)=>(n < 10 ? `0${n}` : `${n}`);
// 记录里的时间字串 → 「年-月-日 时:分」(认不出原样给)
function shortTime(text){
	const p = parseDateTimeParts(`${text || ''}`);
	if(!p){ return `${text || ''}`; }
	return `${p.year}-${pad2(p.month)}-${pad2(p.day)}${p.hasTime ? ` ${pad2(p.hour)}:${pad2(p.minute)}` : ''}`;
}
const fieldVal = (obj, k)=>(obj && obj[k] && obj[k].value !== undefined && obj[k].value !== null ? obj[k].value : '');
const fmtDt = (v)=>(v && typeof v.format === 'function' ? v.format('YYYY-MM-DD HH:mm') : shortTime(v));
// 最近打开在前(足迹 lastOpenedAt;没有的按最近改动),最多 n 条
function recentFirst(list, n, skipCid){
	const keyOf = (r)=>parseLocalDateTimeMs(`${r.lastOpenedAt || r.updateTime || ''}`) || 0;
	return list.filter((r)=>r && r.cid && r.cid !== skipCid).sort((a, b)=>keyOf(b) - keyOf(a)).slice(0, n);
}
const RECENT_MAX = 6;

function recentLabel(name, meta){
	return (
		<span className="horosa-quick-recent">
			<span className="horosa-quick-recent-name">{name || '未命名'}</span>
			{meta ? <span className="horosa-quick-recent-meta">{meta}</span> : null}
		</span>
	);
}

// 列表抽屉关上后要不要把焦点接回底栏按钮:有抽屉开着(从列表点「编辑 / 新增」= 先关列表再开编辑抽屉)→ 焦点归那个抽屉,不接;
// 否则焦点掉了(落在 body / 停在关上的抽屉里 / 没有版面框)才接
export function dockListFocusShouldReturn(){
	if(typeof document === 'undefined'){ return false; }
	if(document.querySelector('.ant-drawer.ant-drawer-open')){ return false; }
	return focusIsLost('.ant-drawer');
}

// ① 位最前:「当前盘 ▾」(命类)/「当前这一课 ▾」(卜类)。点开 = 最近打开的几张 + 全部列表;工具类不出
function CurrentChip({ kind, page, dispatch, compact }){
	const chart = useDvaSlice((st)=>(st.user ? st.user.currentChart : null));
	const caze = useDvaSlice((st)=>(st.user ? st.user.currentCase : null));
	const user = useDvaSlice((st)=>st.user || null);
	// 「这是第几次载入的哪一条」:读档去重键单一来源(caseRestoreKey);存为事盘后的当前事盘(不是载入的)= null
	// 从这里打开的列表抽屉关上后,焦点回到这枚按钮(抽屉原本要还给菜单项,菜单项已经不在了 → 焦点掉到页面上;WAI-ARIA APG《Dialog (Modal)》)
	const btnRef = React.useRef(null);
	const returnTo = React.useRef('');
	const listOpen = useDvaSlice((st)=>{ const dv = st.astro && st.astro.drawerVisible; return dv ? `${dv.chartlist ? 'chartlist' : ''}${dv.caselist ? 'caselist' : ''}` : ''; }) || '';
	React.useEffect(()=>{
		if(returnTo.current && !listOpen){
			returnTo.current = '';
			// 焦点掉了才接回:落在 body,或还停在正在关上的抽屉里(WebKit 会停在抽屉节点上;focusIsLost 同判没有版面框的元素)。
			// 列表里点「编辑 / 新增」是先关列表、再开编辑抽屉(astro/openDrawer):这时有抽屉开着,焦点归它管,不抢回底栏
			setTimeout(()=>{ if(btnRef.current && dockListFocusShouldReturn()){ btnRef.current.focus(); } }, 0);
		}
	}, [listOpen]);
	const [items, setItems] = React.useState([]);
	const [open, setOpen] = React.useState(false);
	// 页面重新起课(盘面起课时刻变了):重画一次,「当前这一课」跟着判还是不是载入的那条
	const [, bump] = React.useState(0);
	React.useEffect(()=>{
		if(kind !== 'bu' || typeof window === 'undefined'){ return undefined; }
		const h = ()=>bump((n)=>n + 1);
		window.addEventListener(MODULE_SNAPSHOT_META_EVENT, h);
		return ()=>window.removeEventListener(MODULE_SNAPSHOT_META_EVENT, h);
	}, [kind]);
	if(kind !== 'ming' && kind !== 'bu'){ return null; }
	const openDrawer = (key)=>{ if(dispatch){ dispatch({ type: 'astro/openDrawer', payload: { key } }); } };
	let name = ''; let meta = ''; let cid = ''; let title = '';
	const want = kind === 'bu' ? caseTypeOfPage(page) : '';
	if(kind === 'ming'){
		cid = `${fieldVal(chart, 'cid') || ''}`;
		name = fieldVal(chart, 'name') || (cid ? '未命名' : '这张盘还没存');
		meta = fmtDt(fieldVal(chart, 'birth'));
		title = `当前命盘:${name}${meta ? ` · ${meta}` : ''}。点开换最近打开的命盘`;
	}else{
		const c = `${fieldVal(caze, 'cid') || ''}`;
		const rec = c ? getLocalCase(c) : null;
		// 当前事盘是别的技法的(切页、重新起课都不清它):这一页显示「还没存」,不冒充
		const mine = pageShowsCase(rec, page, caseRestoreKey('dock', user));
		cid = mine ? c : '';
		name = mine ? (rec.event || '未命名') : '这一课还没存';
		meta = mine ? shortTime(rec.divTime) : '点开可载入最近的';
		title = mine ? `当前事盘:${name} · ${meta}。点开换最近打开的事盘` : '这一课还没存下来。点开可载入这一法最近的事盘';
	}
	const build = ()=>{
		const out = [];
		if(kind === 'ming'){
			const rows = recentFirst(listLocalCharts({}), RECENT_MAX, cid);
			if(rows.length){ out.push({ type: 'group', key: 'g', label: '最近打开', children: rows.map((r)=>({ key: `c|${r.cid}`, label: recentLabel(r.name, shortTime(r.birth)) })) }); }
			if(out.length){ out.push({ type: 'divider', key: 'd' }); }
			out.push({ key: 'all', label: '全部命盘…' });
		}else{
			const wantType = want ? getCaseTypeMeta(want).value : '';
			const rows = recentFirst(listLocalCases({}).filter((r)=>!wantType || getCaseTypeMeta(r.caseType).value === wantType), RECENT_MAX, cid);
			if(rows.length){ out.push({ type: 'group', key: 'g', label: '这一法最近打开的事盘', children: rows.map((r)=>({ key: `c|${r.cid}`, label: recentLabel(r.event, shortTime(r.divTime)) })) }); }
			if(out.length){ out.push({ type: 'divider', key: 'd' }); }
			out.push({ key: 'all', label: '全部事盘…' });
		}
		return out;
	};
	const onPick = ({ key })=>{
		if(key === 'all'){ returnTo.current = kind === 'ming' ? 'chartlist' : 'caselist'; openDrawer(returnTo.current); return; }
		const id = `${key}`.replace(/^c\|/, '');
		if(kind === 'ming'){
			const rec = getLocalChart(id);
			if(!rec){ message.info('这张命盘已经不在了'); return; }
			// 使用足迹由载入那一步统一记(models/user:setCurrentChart / applyCase),这里不另记
			if(dispatch){ dispatch({ type: 'user/setCurrentChart', payload: rec, opened: true }); }
		}else{
			const rec = getLocalCase(id);
			if(!rec){ message.info('这条事盘已经不在了'); return; }
			if(dispatch){ dispatch({ type: 'user/applyCase', payload: rec }); }
		}
	};
	return (
		<XQDropdown trigger={['click']} overlayClassName="horosa-quick-menu horosa-quick-recent-menu" menu={{ items, onClick: (e)=>{ setOpen(false); onPick(e); } }}
			autoFocus dropdownRender={menuShell} open={open} onOpenChange={(o)=>{ if(o){ setItems(build()); } setOpen(o); }}>
			<button ref={btnRef} type="button" className={`horosa-quick-current${cid ? '' : ' is-unsaved'}${compact ? ' is-compact' : ''}`} title={title} aria-label={title} aria-haspopup="menu" aria-expanded={open}>
				<span className="horosa-quick-current-text">
					<span className="horosa-quick-current-name">{name}</span>
					{meta ? <span className="horosa-quick-current-meta">{meta}</span> : null}
				</span>
				<span className="horosa-quick-current-caret" aria-hidden="true"><XQIcon name="chevronDown" /></span>
			</button>
		</XQDropdown>
	);
}

// 放不下时先收谁(桌面应用工具栏的通行规范:窗口变窄时中间区的项收进溢出菜单,右端的项在任何宽度都要看得见;
//   WCAG 1.4.4:放大到 200% 不丢功能)。纯算术、按布局宽算(不读矩形),按钮都已收到下限宽仍放不下才往下一档:
//   0 = 全展开;1 = 常用收成一枚「常用 ▾」;2 = 再把「当前盘」收窄成一行名字。还放不下由动作行横滚兜底(右端仍在最右)。
//   c.labelExtra = 标签比按钮下限长的那几颗多要的宽(按钮按标签自然宽设下限,不截字)。
// 按钮标签自然宽(按 文字 | 字号 缓存;字号随界面字号档变,换档后重量)
const LABEL_WIDTH_CACHE = new Map();
export const DOCK_MIN = Object.freeze({ pad: 40, sep: 21, gap: 6, button: 60, chip: 120, chipCompact: 72, customize: 52 });
export function dockFitLevel(avail, c){
	const m = DOCK_MIN;
	const row = (n, w)=>(n > 0 ? n * w + (n - 1) * m.gap : 0);
	const need = (level)=>{
		const startN = (c.chip ? 1 : 0) + (c.start || 0);
		const start = (c.chip ? (level >= 2 ? m.chipCompact : m.chip) : 0) + row(c.start || 0, m.button) + (startN > 1 ? m.gap : 0);
		const pinW = c.pins > 0 ? (level >= 1 ? m.button : row(c.pins, m.button)) : 0;
		const mid = row(c.mid || 0, m.button) + (pinW ? pinW + ((c.mid || 0) ? m.gap : 0) : 0) + m.gap + (c.pins > 0 ? m.customize : m.button);
		const groups = (startN ? 1 : 0) + 1 + 1;
		return m.pad + start + mid + row(c.tail || 0, m.button) + (groups - 1) * m.sep + Math.max(0, Number(c.labelExtra) || 0);
	};
	if(!(avail > 0)){ return 0; }
	for(let level = 0; level < 2; level += 1){ if(need(level) <= avail){ return level; } }
	return 2;
}

// 用户自己放的常用按钮:id → 按钮。认不出的(比如这一版里没有的页)跳过
function resolvePin(id, { here, sub, go, openDrawer }){
	const [type, rest] = `${id}`.split(':');
	if(type === 'drawer'){
		if(rest === 'chartlist'){ return { key: id, label: '命盘列表', icon: 'folder', onClick: ()=>openDrawer('chartlist') }; }
		if(rest === 'caselist'){ return { key: id, label: '事盘列表', icon: 'inbox', onClick: ()=>openDrawer('caselist') }; }
		return null;
	}
	if(type !== 'nav'){ return null; }
	const [key, subKey] = `${rest}`.split('|');
	if(subKey){
		const d = DIRECTION_SUBS.find((x)=>x.sub === subKey);
		if(!d || key !== 'direction'){ return null; }
		const active = here === 'direction' && sub === subKey;
		return { key: id, label: d.label, icon: d.icon, active, onClick: active ? undefined : ()=>go('direction', subKey), navKey: 'direction', title: active ? `${d.label}(当前页)` : `打开星运 · ${d.label}` };
	}
	const pg = navPageOf(key);
	if(!pg){ return null; }
	const label = pg.label === '其他' ? `${pg.group}·其他` : pg.label;
	const active = here === key;
	return { key: id, label, icon: pg.icon, active, onClick: active ? undefined : ()=>go(key), navKey: key, title: active ? `${label}(当前页)` : `打开${label}` };
}

export default function QuickDockBar(props){
	const {
		page,
		className = '',
		hasResult = true,
		kind: kindIn,
		cast: castIn,
		primary,
		extras = [],
		save,
		note,
		ai = true,
		chip = true,   // false = 这一页 / 这一页签起的不是当前命盘(辅盘的卜卦 / 择日 / 世俗 / 骰子按此刻起盘):不出「当前盘 ▾」,免得写着一张没显示的盘
		dispatch,
	} = props;
	const [verdictRec, setVerdictRec] = React.useState(null);
	const [customizing, setCustomizingRaw] = React.useState(false);
	// 对话框关上后等收起动画放完再卸载:对话框才能把焦点还给打开它的那颗按钮(WAI-ARIA APG《Dialog (Modal)》)
	const [customMounted, setCustomMounted] = React.useState(false);
	const setCustomizing = (v)=>{ if(v){ setCustomMounted(true); } setCustomizingRaw(v); };
	// 底栏自身的布局宽(放不下时按 dockFitLevel 先收常用、再收「当前盘」)
	const dockRef = React.useRef(null);
	const [availW, setAvailW] = React.useState(0);
	React.useEffect(()=>{
		const el = dockRef.current;
		if(!el){ return undefined; }
		const measure = ()=>{ const w = el.clientWidth; setAvailW((prev)=>(prev === w ? prev : w)); };
		measure();
		const ro = createDeferredResizeObserver(measure);
		if(ro){ ro.observe(el); }
		return ()=>{ if(ro){ ro.disconnect(); } };
	}, []);
	const [labelExtra, setLabelExtra] = React.useState(0);
	// 工作区外层滚动时底栏留在可见下沿与左右边内(效果同 position: sticky;为什么不用 sticky、依据见 utils/dockKeepInView)
	React.useEffect(()=>attachDockKeepInView(dockRef.current, createDeferredResizeObserver), []);
	// 哪一类:给了 kind 就照它;否则有「保存」= 卜类,没有 = 命类
	const kind = kindIn || (save ? 'bu' : 'ming');
	const [pins, setPins] = React.useState(()=>getDockPins(kind));
	React.useEffect(()=>{ setPins(getDockPins(kind)); return subscribeDockPins(()=>setPins(getDockPins(kind))); }, [kind]);
	const navNow = useDvaSlice((st)=>(st.astro ? st.astro.currentTab : '')) || '';
	const subNow = useDvaSlice((st)=>(st.astro ? st.astro.currentSubTab : '')) || '';
	// 换页走与主导航同一条路(horosa:navigate → changeTab):目标页按当前这张盘刷新、合盘 / 辅盘的子页签照常回落;
	// 星运的子页签随后再定(星运页按 currentSubTab 切)
	const go = (key, sub)=>{
		try{ window.dispatchEvent(new CustomEvent('horosa:navigate', { detail: { key } })); }catch(e){ if(dispatch){ dispatch({ type: 'astro/save', payload: { currentTab: key } }); } }
		if(sub && dispatch){ dispatch({ type: 'astro/save', payload: { currentSubTab: sub } }); }
	};
	const openDrawer = (key)=>{ if(dispatch){ dispatch({ type: 'astro/openDrawer', payload: { key } }); } };

	// ② 本法:needsResult:false 之外,没盘时禁用
	const norm = (x, idx)=>({ icon: 'quickNote', key: x.key || `extra_${idx}`, ...x, disabled: x.disabled !== undefined ? x.disabled : (x.needsResult === false ? false : !hasResult) });
	let extraItems = extras.filter(Boolean).map(norm);
	// ① 卜类的「起」:显式 cast;没给时取本法里的「此刻…」那一项(按时间起课);再没有就用页面的主键(这一法的本名动词)
	let cast = castIn ? { icon: 'quickPrimary', key: 'cast', ...castIn } : null;
	if(kind === 'bu' && !cast){
		const now = extraItems.find((x)=>/^now/i.test(`${x.key}`));
		if(now){ cast = { ...now, icon: 'quickPrimary' }; extraItems = extraItems.filter((x)=>x !== now); }
		else{ const ps = Array.isArray(primary) ? primary : (primary ? [primary] : []); if(ps[0]){ cast = { icon: 'quickPrimary', key: ps[0].key || 'cast', ...ps[0] }; } }
	}
	// 卜类:点底栏的起课动作(此刻起课 / 再摇一卦 / 重起…)= 页面要换成新的一课,当前载入的那条事盘随即与页面脱开
	if(kind === 'bu'){
		const detachFirst = (fn)=>(...args)=>{
			const st = dvaState();
			const cid = st && st.user && st.user.currentCase && st.user.currentCase.cid ? st.user.currentCase.cid.value : '';
			if(cid){ markCaseDetached(page, cid, caseRestoreKey('dock', st.user)); }
			return typeof fn === 'function' ? fn(...args) : undefined;
		};
		const RECAST = /^(now|redo|reseed|recast|again)/i;
		if(cast && typeof cast.onClick === 'function'){ cast = { ...cast, onClick: detachFirst(cast.onClick) }; }
		extraItems = extraItems.map((x)=>(RECAST.test(`${x.key}`) && typeof x.onClick === 'function' ? { ...x, onClick: detachFirst(x.onClick) } : x));
	}
	const inlineCount = extraItems.length > MAX_INLINE_EXTRAS ? MAX_INLINE_EXTRAS - 1 : MAX_INLINE_EXTRAS;
	const inlineExtras = extraItems.slice(0, inlineCount);
	const overflowExtras = extraItems.slice(inlineCount);

	// ③ 记·问
	const tail = [];
	if(kind === 'bu'){
		tail.push({ key: 'save', label: '存为事盘', icon: 'save', onClick: save, disabled: !hasResult || !save });
		// 「取」在 ① 位的「当前这一课 ▾」里(最近打开 + 全部事盘)
		// 断语与结果:对当前已存的这一课(还没存的先存)
		tail.push({ key: 'verdict', label: '断语与结果', icon: 'target', onClick: ()=>{
			const st = dvaState();
			const cid = st && st.user && st.user.currentCase && st.user.currentCase.cid ? st.user.currentCase.cid.value : '';
			const rec = cid ? getLocalCase(cid) : null;
			// 当前事盘是别的技法的(切页、重新起课都不清它):不打开,免得给别的一课记断语、回填结果
			if(!pageShowsCase(rec, page, caseRestoreKey('dock', st ? st.user : null))){ message.info('页面上这一课不是已存的那条事盘(载入之后又起过课):要给这一课记,先「存为事盘」;要给已存的那条记,到事盘列表那一行点「断语与结果」'); return; }
			setVerdictRec(rec);
		} });
	}else if(kind === 'ming'){
		if(note){ tail.push({ key: 'note', label: '笔记', icon: 'quickNote', onClick: note }); }
		// 命主实况:当前命盘已存过才有(没存的先在页头「存为命盘」)
		tail.push({ key: 'facts', label: '命主实况', icon: 'list', onClick: ()=>{
			const st = dvaState();
			const cid = st && st.user && st.user.currentChart && st.user.currentChart.cid ? st.user.currentChart.cid.value : '';
			if(!cid){ message.info('先在页头「新命盘 ▾ → 存为命盘」把这张盘存下来,再填命主实况'); return; }
			openDrawer('chartdeeplearn');
		} });
	}
	if(ai){
		const onAi = typeof ai === 'function' ? ai : ()=>go('aianalysis');
		// 悬停即预载 AI 分析 chunk(点击跳转时模块已就绪)
		tail.push({ key: 'ai', label: 'AI助手', icon: 'quickAi', onClick: onAi, onHover: ()=>preloadNavByKey('aianalysis') });
	}

	// 「同盘看」菜单(当前页那一项不列)
	const here = PAGE_TO_TARGET[page] || PAGE_TO_TARGET[navNow] || navNow;
	const sameItems = SAME_CHART_TARGETS.filter((t)=>t.key !== here || t.children).map((t)=>(t.children
		? { key: t.key, label: t.label, children: t.children.filter((c)=>!(here === 'direction' && c.sub === null)).map((c)=>({ key: `${c.key}|${c.sub || ''}`, label: c.label })) }
		: { key: `${t.key}|`, label: t.label }));
	const pickSame = (k)=>{ const [key, sub] = `${k}`.split('|'); go(key, sub || undefined); };

	// 用户自己放的常用(同一类页共用一组);当前页那一项亮着、不可点(位置不跳)
	const pinCtx = { here: navNow, sub: subNow, go, openDrawer };
	const pinItems = pins.map((id)=>resolvePin(id, pinCtx)).filter(Boolean);
	const hasChip = chip !== false && (kind === 'ming' || kind === 'bu');
	const startCount = (kind === 'ming' || (kind === 'bu' && cast)) ? 1 : 0;
	const midCount = inlineExtras.length + (overflowExtras.length ? 1 : 0);
	const level = dockFitLevel(availW, { chip: hasChip, start: startCount, mid: midCount, pins: pinItems.length, tail: tail.length, labelExtra });
	// 标签比按钮下限宽(60px)长的按钮(「运限对齐今天」「流运对齐今天」…):按钮不许窄过自己的标签(标签是它唯一的名字,省略号等于丢字 ——
	// 桌面应用工具栏的通行规范工具栏项的标签要完整可读;WCAG 1.4.4 放大到 200% 不丢内容)。逐个按标签自然宽设下限,超出的总量交给 dockFitLevel,
	// 放不下时先收常用、再收当前盘。全程布局 px(scrollWidth / clientWidth / offsetWidth),不读矩形。
	// 底栏上露出来的标签(变了才重量)
	const dockLabelsKey = [cast ? cast.label : '', ...inlineExtras.map((x)=>x.label), overflowExtras.length ? '更多' : '', ...(level >= 1 && pinItems.length ? ['常用'] : pinItems.map((x)=>x.label)), ...tail.map((x)=>x.label)].join('|');
	React.useEffect(()=>{
		const el = dockRef.current;
		if(!el){ return; }
		let extra = 0;
		el.querySelectorAll('.horosa-bottom-quick-button').forEach((b)=>{
			const lab = b.querySelector('span:last-child');
			if(!lab || b.classList.contains('horosa-quick-customize')){ return; }
			const text = lab.textContent || '';
			const key = `${text}|${getComputedStyle(lab).fontSize}`;
			let natural = LABEL_WIDTH_CACHE.get(key);
			if(natural === undefined){
				// 标签自然宽:临时按内容排一次(scrollWidth 在放得下时报的是盒宽,不是字宽)
				const prevW = lab.style.width;
				lab.style.width = 'max-content';
				natural = lab.offsetWidth;
				lab.style.width = prevW;
				if(LABEL_WIDTH_CACHE.size >= 400){ LABEL_WIDTH_CACHE.clear(); }   // 标签 × 字号档本是有限的;封个顶防长会话里换档无数次
				LABEL_WIDTH_CACHE.set(key, natural);
			}
			const need = Math.ceil(natural + (b.offsetWidth - lab.clientWidth));
			if(need > DOCK_MIN.button){ b.style.minWidth = `${need}px`; extra += need - DOCK_MIN.button; }
			else if(b.style.minWidth){ b.style.minWidth = ''; }
		});
		setLabelExtra((prev)=>(prev === extra ? prev : extra));
	}, [dockLabelsKey]);

	const groups = [];
	if(hasChip){ groups.push(<CurrentChip key="current" kind={kind} page={page} dispatch={dispatch} compact={level >= 2} />); }
	if(kind === 'ming'){ groups.push(<DockMenu key="same" k="same" label="同盘看" icon="quickComposite" items={sameItems} primary onPick={pickSame} />); }
	if(kind === 'bu' && cast){ groups.push(<DockButton key="cast" item={{ ...cast, primary: true }} />); }
	const mid = inlineExtras.map((item)=><DockButton key={item.key} item={item} />);
	if(overflowExtras.length){
		// 收进「更多」的项若是当前选中的(如分至的星盘 / 宿盘 / 3D 视图),前面打勾,看得出现在是哪种
		mid.push(<DockMenu key="more" k="more" label="更多" icon="more" items={overflowExtras.map((it)=>({ key: it.key, label: `${it.active ? '✓ ' : ''}${it.label}`, disabled: !!it.disabled }))}
			disabled={overflowExtras.every((it)=>it.disabled)} onPick={(k)=>{ const hit = overflowExtras.find((it)=>it.key === k); if(hit && hit.onClick && !hit.disabled){ hit.onClick(); } }} />);
	}
	// 放得下:常用逐个摆出;放不下:收成一枚「常用 ▾」(当前页那一项打勾、不可选)
	const pinNodes = level >= 1 && pinItems.length
		? [<DockMenu key="pins" k="pins" label="常用" icon="star" items={pinItems.map((it)=>({ key: it.key, label: `${it.active ? '✓ ' : ''}${it.label}`, disabled: !!it.active }))}
			onPick={(k)=>{ const hit = pinItems.find((it)=>it.key === k); if(hit && hit.onClick){ hit.onClick(); } }} />]
		: pinItems.map((item)=><DockButton key={item.key} item={{ ...item, pinned: true }} />);
	// 「自定义」:没放常用时是一枚虚线的「添加常用」(把空着的地方说清楚能放东西);放了之后收成一枚小钮
	const customizeBtn = (
		<button key="customize" type="button" className={`horosa-bottom-quick-button horosa-quick-customize${pinItems.length ? ' is-compact' : ' is-empty'}`}
			onClick={()=>setCustomizing(true)} title="自定义底栏:中间放哪些常用按钮(同一类页共用)">
			<span className="horosa-bottom-quick-icon"><XQIcon name={pinItems.length ? 'sliders' : 'plus'} /></span>
			<span>{pinItems.length ? '自定义' : '添加常用'}</span>
		</button>
	);

	// macOS 惯例:在工具栏上点右键 →「自定义工具栏…」
	const ctxMenu = { items: [{ key: 'customize', label: '自定义底栏…' }], onClick: ()=>setCustomizing(true) };
	// 两个对话框放在右键菜单外面:对话框挂在 body 下,但 React 事件按组件树冒泡 —— 放在里面的话,
	// 在断语 / 结果说明的输入框里点右键会弹「自定义底栏…」,拿不到系统的拷贝 / 粘贴菜单(React 文档 createPortal「Caveats」)
	return (
		<React.Fragment>
			<XQDropdown trigger={['contextMenu']} menu={ctxMenu} overlayClassName="horosa-quick-menu">
				<div ref={dockRef} className={`horosa-bottom-quick-dock ${className}`} data-quickdock-page={page} data-quickdock-kind={kind} data-quickdock-fit={level} role="group" aria-label="本盘动作">
					<div className="horosa-bottom-quick-actions">
						{groups.length ? <div className="horosa-quick-group is-start">{groups}</div> : null}
						<div className="horosa-quick-group is-mid">{mid}{pinNodes}{customizeBtn}</div>
						<div className="horosa-quick-group is-end">{tail.map((item)=><DockButton key={item.key} item={item} />)}</div>
					</div>
				</div>
			</XQDropdown>
			{verdictRec ? <CaseVerdictModal record={verdictRec} open onClose={()=>setVerdictRec(null)} /> : null}
			{customMounted ? <QuickDockCustomize kind={kind} open={customizing} onClose={()=>setCustomizing(false)} afterClose={()=>setCustomMounted(false)} /> : null}
		</React.Fragment>
	);
}
