// 择日工作台共用壳(九家:八字 / 紫微 / 六壬 / 奇门 / 太乙 / 三式合一 / 七政 / 印度 / 黄历)。
// 三视图(edit / result / schemes)。左列:①时间范围(·地点·参数)+ 用事人本命区 ②构造条件 ③连接门·取反 ④动作排;
// 右列:已选条件链 + 方案排。结果表:起止时刻(点击起盘)/ 时长 / 各家徽标列 / 逐条判读 / 概览浮窗。
// 各家只交一份「派」描述(school,见下方 SCHOOL 字段说明),同一套交互、同一套版式 —— 此前九份文件各抄一遍
// (5400 行、相互 76–91% 相同),修一处要改九处、漏改即各页行为分叉。
//
// school 字段:
//   name            标题前缀(「八字择日」)                   tech            概览浮窗 ZeriMiniPanPopup 的技法键
//   types / newLeaf / newGroup / leafSummary                  条件注册表与构造器
//   categorySeed    类别显式优先序(注册表里出现的新类别自动追加,新增条件类绝不静默消失)
//   defaultDraftType  首开的条件类型(必须是本注册表键)
//   store           方案库(导出文件名 = 「<name>方案_…json」)
//   disclaimerSubject  标题栏警示「结果为 X 的机械筛选」里的 X
//   vocab           措辞覆盖(见 DEFAULT_VOCAB;日粒度的黄历整套换掉)
//   dayGrain        true = 日粒度(无时刻 / 无地点·参数区,时长列按天)
//   rangeNote       日粒度时范围下方的一行说明
//   params          null | { layout: 'inline' | 'panel', fields: () => [字段描述], chipKeys?: [键](panel 收起时的胶囊), chipPrefix?: { 键: 前缀 },
//                            extra?: (props)=>节点(inline 末尾) }
//                   字段描述:{ key, label, options | optionsFor(o), dv?(缺省值), selectValue?(o), disabled?(o), when?(o), kind?: 'input' }
//   reloadFromBoard 提示文字(真值即带)= 地点行带「从主盘重载」(宿主给 onReloadFromBoard;给不出来 = 按钮禁用)
//   natal           null | { label, note?: (natal)=>节点 }   用事人本命区(解锁「本命」组条件)
//   badge           null | { header, width, text: (row)=>字符串 }   结果表徽标列
//   preview         (ctx)=>节点 | 缺省 ZeriMiniPanPopup;ctx = { row, props, onClose }
import { useState, useEffect, useRef } from 'react';
import { XQToggleCaret } from '../xq-icons';
import { emptyNumberFieldError } from '../../divination/zeri/conditionFieldCheck';   // 空数字框统一校验
import { Modal, message } from 'antd';
import { XQButton, XQSelect, XQCheckItem, XQInput, XQPopconfirm } from '../xq-ui';
import ConditionParamsForm from './ConditionParamsForm';
import ZeriMiniPanPopup from './ZeriMiniPanPopup';
import ZeriRowBadge from './ZeriRowBadge';
import GeoCoordModal from '../amap/GeoCoordModal';
import { formatGpsDms } from '../../divination/zeri/tianxingSnapshot';
import { JOINER_CN, auditTreeAgainstRegistry } from '../../divination/zeri/conditionTypes';
import { JOINER_OPTIONS, getAt, mapAt, removeAt, collectUiLeaves, GATE_CN2, dateStrOf, treeRunProblem, rangeProblem, downloadText, toCsv, localStampText } from './zeriTreeOps';
import { withFullDefaults } from './zeriOptionDefaults';
import { schemeOptionsOf } from '../../divination/zeri/zeriPageCalibre';
import { normalizeSavedNatal, restoredNatalInput } from './zeriNatal';
import { formatZoneLabel } from '../../utils/zoneText';   // 时区一律 UTC±HH:MM
import { resolveGeoZone } from '../../utils/timezone';
import { ZERI_WB_TOP_STYLE, ZERI_WB_COND_BODY_STYLE } from './zeriWorkbenchLayout';
import IsoDateTimeField from '../comp/IsoDateTimeField';   // 日期 / 时刻走全站时间组件(不用系统原生日期框)
import { pressable } from '../../utils/pressable';
import { civilJdnOfDateStr, civilDateStrOfJdn } from '../../utils/dateStrSafe';
import { zeriNow, zeriAutoZoneAt, zeriSavedGeo } from './zeriHostUtils';
import { ZeriSchemeBar, ZeriSchemeManager, treeSummary } from './ZeriSchemeKit';

const Option = XQSelect.Option;
const OptGroup = XQSelect.OptGroup;
// 下拉挂进弹窗正文(不挂 body):body 门户浮层垂出弹窗底边悬在遮罩上,近旁点击会命中遮罩整台关闭
const popupInModal = (t) => t.closest('.ant-modal-body') || t.parentElement;
// 视图高:常规窗口 = 布局视口 − 220(560 ~ 900);放大档 / 矮窗布局视口本身不到 780 时,下限跟着收(留 190 给弹窗标题栏、
// 正文内边距与结果条 —— 实测 1.8 档这几样合计 171),整台不比窗口高(此前下限钉死 560,1.8 档布局高只有 500,整台溢出窗口)
const VIEW_HEIGHT = 'clamp(min(560px, calc(100 * var(--horosa-lvh, 1vh) - 190px)), calc(100 * var(--horosa-lvh, 1vh) - 220px), 900px)';
// 右列(结果预览 / 概览):宽窗 440,窄窗按比例收、不低于 300(此前固定 440,放大档左列被挤成一条)
const RIGHT_COL = 'clamp(300px, 34%, 440px)';

// 时辰粒度的缺省措辞(八家共用);日粒度的黄历整套覆盖
export const DEFAULT_VOCAB = {
	action: '择时',
	rangeTitle: '时间范围·地点·参数',
	presets: [['今日', 1], ['3天', 3], ['7天', 7], ['30天', 30]],
	countUnit: '个时段',
	pickHint: '点击行即起盘看盘',
	startHeader: '开始(点击=起始时刻起盘)',
	endHeader: '结束(点击=结束时刻起盘)',
	startTitle: '以时段起始时刻起盘',
	endTitle: '以时段结束时刻起盘',
	emptyResult: '时间范围内无满足条件的时辰。',
	explainCaption: '以时段起始时刻逐条判读(设定 vs 实际;判定与扫描引擎同源)',
	staleWhat: '条件/时间范围',
	previewHeader: '盘',
	previewButton: '盘',
	allLoadLabel: '连时间地点载入',
};

// 扫描进度:百分比 · 已扫至某日 · 命中数(此前「960/8760 样」「第3/12段」是引擎内部的计数单位)
export function scanProgressText(p){
	if(!p){ return ''; }
	const total = Number(p.total) || 0;
	const pct = total > 0 ? Math.min(100, Math.floor((Number(p.done) || 0) / total * 100)) : 0;
	const at = p.at ? `已扫至 ${`${p.at}`.slice(0, 10)}` : '';
	return [`扫描中 ${pct}%`, at, `已命中 ${p.hits || 0}`].filter(Boolean).join(' · ');
}

// 结果表的排序值
function durationValue(row, dayGrain){
	return Number(dayGrain ? row.days : row.durationMin) || 0;
}


// 参数字段的当前值 / 显示文字(各家同一判据;显示值换算的键叫 selectValue —— 叫 valueOf 会撞上对象原型的 valueOf,恒真)
export function workbenchParamValue(f, o){
	const opts = o || {};
	if(f.selectValue){ return f.selectValue(opts); }
	return opts[f.key] !== undefined ? opts[f.key] : f.dv;
}
export function workbenchParamLabel(f, o){
	const opts = o || {};
	const value = workbenchParamValue(f, opts);
	const list = f.optionsFor ? f.optionsFor(opts) : (f.options || []);
	const hit = list.find((x)=>`${x.value}` === `${value}`);
	return hit ? hit.label : `${value === undefined || value === null ? '—' : value}`;
}

// 类别序:显式优先序保持既有分组次序;注册表出现的新类别自动追加(曾为硬编码常量 = 下拉静默吞类)
export function categoryOrderOf(types, seed){
	const seen = (seed || []).slice();
	Object.keys(types).forEach((k)=>{
		const c = types[k].category;
		if(c && !seen.includes(c)){ seen.push(c); }
	});
	return seen;
}

// 判读回包里的原因码 → 用户话(本地引擎排不出盘 / 条件树缺失)
const EXPLAIN_ERR_TEXT = {
	no_pan: '这一刻排不出盘(日期超出引擎支持的范围,或参数组合不成立),无法逐条判读',
	no_day: '这一天的黄历日课取不到(日期超出历表范围),无法逐条判读',
	invalid_time: '判读时刻无效(日期或时刻的格式不对)',
};
export function explainErrText(code){
	return (code && EXPLAIN_ERR_TEXT[code]) || (code ? `判读失败(${code})` : '判读失败:没有返回结果');
}

function renderExplainNode(node, uiLeaves, counter, depth, school){
	const passTag = (ok) => (
		<span style={{ fontWeight: 700, color: ok ? 'var(--horosa-jx-ji)' : 'var(--horosa-danger)' }}>{ok ? '✓' : '✗'}</span>
	);
	if(node.kind === 'group'){
		return (
			<div key={`g${depth}_${counter.i}`} style={{ paddingLeft: depth ? 14 : 0, borderLeft: depth ? '2px solid rgba(var(--horosa-gold-rgb), .35)' : 'none', marginTop: depth ? 4 : 0 }}>
				<div style={{ fontSize: 'var(--horosa-fs-small)', opacity: 0.8 }}>{GATE_CN2[node.op] || node.op} {passTag(node.pass)}</div>
				{(node.children || []).map((c) => renderExplainNode(c, uiLeaves, counter, depth + 1, school))}
			</div>
		);
	}
	const ui = uiLeaves[counter.i];
	counter.i += 1;
	return (
		<div key={`l${counter.i}`} style={{ padding: '5px 0 5px 0', marginLeft: depth ? 14 : 0, borderBottom: '1px dashed var(--horosa-border)' }}>
			<div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 'var(--horosa-fs-small)' }}>
				<span style={{ color: 'var(--horosa-text-secondary)' }}>设定</span>
				<span>{ui ? school.leafSummary(ui) : ((school.types[node.type] || {}).label || node.type)}</span>
			</div>
			<div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 'var(--horosa-fs-small)', marginTop: 2 }}>
				<span style={{ color: 'var(--horosa-text-secondary)' }}>实际</span>
				<span style={{ opacity: 0.9 }}>{node.actual}</span>
				{passTag(node.pass)}
			</div>
		</div>
	);
}

export default function ZeriWorkbenchShell(props){
	const {
		school,
		open, onClose, cfg, onCfgChange, geo, onGeoChange, options, onOptionsChange, optionDefaults, getSchemeOptions, onReloadFromBoard,
		natal, natalInput, onNatalInputChange, onResolveNatal, onClearNatal, onRestoreNatal,
		tree, frozenTree, onTreeChange, onRun, onCancelScan, onPickInterval, onExplain, scanEpoch, resultsStale, staleCalibreNote,
		scanning, progress, results, truncated, scanErr, cancelled,
	} = props;
	const vocab = { ...DEFAULT_VOCAB, ...(school.vocab || {}) };
	const types = school.types;
	const [draftType, setDraftType] = useState(school.defaultDraftType);	// 🔴 初值必须是本注册表键(抄别家的键 = 首开未知条件)
	const [draftParams, setDraftParams] = useState(() => school.newLeaf(school.defaultDraftType).params);
	const [draftNegate, setDraftNegate] = useState(false);
	const [selectedPath, setSelectedPath] = useState(null);
	const [view, setView] = useState('edit');
	const [paramsOpen, setParamsOpen] = useState(false);	// 参数区(panel 形态)缺省收起,只露胶囊摘要,把高度让给「构造条件」
	const [expandKey, setExpandKey] = useState(null);
	const [previewRow, setPreviewRow] = useState(null);	// 概览浮窗行
	const [explainMap, setExplainMap] = useState({});
	const [undo, setUndo] = useState(null);	// 条件树一步撤销:{ tree: 改之前, after: 改之后, label }
	const [sort, setSort] = useState({ key: 'start', dir: 1 });	// 结果表排序
	const [picked, setPicked] = useState(null);	// 当前盘所在的结果行:{ epoch, i, which }
	// 本命换了(解析 / 清除 / 载入方案或存案)那一刻的输入;之后输入再改 = 本命待重新解析(渲染时就记,不等 effect,免得闪一下「待解析」)
	const natalStampRef = useRef(null);
	const prevNatalRef = useRef(natal);
	if(natalStampRef.current === null || prevNatalRef.current !== natal){
		prevNatalRef.current = natal;
		natalStampRef.current = JSON.stringify(natalInput || {});
	}

	useEffect(() => {
		if(scanning){ setView('result'); }
	}, [scanning]);
	// 工作台收起(点结果行起盘 / 点 ×)时概览浮窗一并关:弹窗收起后内容只是隐藏、浮窗仍挂着,它登记的 Esc 层留在栈顶,
	//   之后全应用任何弹窗的第一下 Esc 都被这层看不见的浮窗吃掉
	useEffect(() => {
		if(!open){ setPreviewRow(null); }
	}, [open]);

	// 时区按地点自动的(选点没手改时区 / 主盘播种):时间范围起始日变了就按那天重求(夏令时)。手改过的时区不动
	const autoZone = !school.dayGrain && open ? zeriAutoZoneAt(geo, cfg && cfg.startDate) : null;
	useEffect(() => {
		if(autoZone && geo && autoZone !== geo.zone && typeof onGeoChange === 'function'){ onGeoChange({ ...geo, zone: autoZone }); }
	}, [autoZone, geo && geo.zone]);	// eslint-disable-line react-hooks/exhaustive-deps
	// 依赖带上当前时区:坐标没变、时区却被换成别的(从主盘重载带回出生那天的时区)时也要按起始日重求

	// 「从未打开过」粘性短路:弹窗关着时零渲染成本;打开过后永远走完整树(草稿 / 视图态 / 关闭动画全保留)
	const everOpenRef = useRef(!!open);
	if(open && !everOpenRef.current){ everOpenRef.current = true; }
	if(!everOpenRef.current){ return null; }

	const opts = options || {};
	const store = school.store;
	const categoryOrder = categoryOrderOf(types, school.categorySeed);
	const selectedNode = selectedPath ? getAt(tree, selectedPath) : null;
	const selectedIsLeaf = !!(selectedNode && selectedNode.kind !== 'group' && !selectedNode.children);
	const selectedIsGroup = !!(selectedNode && (selectedNode.kind === 'group' || selectedNode.children));

	const resetDraft = (type) => {
		setDraftType(type);
		setDraftParams(school.newLeaf(type).params);
		setDraftNegate(false);
	};
	const loadLeafToDraft = (leaf) => {
		setDraftType(leaf.type);
		setDraftParams(JSON.parse(JSON.stringify(leaf.params)));
		setDraftNegate(!!leaf.negate);
	};

	const draftLeaf = { kind: 'leaf', type: draftType, negate: draftNegate, params: draftParams };
	const draftSpec = types[draftType] || {};
	// 空数字框先判(与表单红框同一判据),再走各类型自校验
	const draftError = emptyNumberFieldError(draftSpec, draftParams) || (draftSpec.validate ? draftSpec.validate(draftParams) : '');

	// 条件树改动都经这里:记下怎么撤回,给「撤销」用(只留一步;外面换了树 —— 载入存案 / 宿主改 —— 撤销自动失效)。
	// restore 缺省 = 把树换回改之前那一份;载入方案另带要一起撤回的参数 / 本命 / 时间地点(见 applyScheme)
	const changeTree = (next, label, restore, note) => {
		const prev = tree;
		setUndo(label ? { after: next, label, note: note || '', restore: restore || (() => onTreeChange(prev)) } : null);
		onTreeChange(next);
	};
	const undoAvailable = !!(undo && undo.after === tree);
	const appendTargetPath = selectedIsGroup ? selectedPath : [];
	const doAdd = () => {
		const leaf = JSON.parse(JSON.stringify(draftLeaf));
		changeTree(mapAt(tree, appendTargetPath, (g) => ({ ...g, children: [...g.children, leaf] })), '添加');
	};
	// 替换 = 换条件本身(类型 / 参数 / 取反),这一行与上方的连接门留原样(此前整节点替换,「或」悄悄变回缺省的「且」)
	const doReplace = () => {
		if(!selectedIsLeaf){ return; }
		changeTree(mapAt(tree, selectedPath, (old) => {
			const next = JSON.parse(JSON.stringify(draftLeaf));
			return old && old.joiner !== undefined ? { ...next, joiner: old.joiner } : next;
		}), '替换');
	};
	const doAddGroup = () => {
		changeTree(mapAt(tree, appendTargetPath, (g) => ({ ...g, children: [...g.children, school.newGroup('any')] })), '添加分组');
	};
	const doRemove = (path) => {
		changeTree(removeAt(tree, path), '删除');
		setSelectedPath(null);
	};
	const doClearAll = () => {
		changeTree({ ...tree, children: [] }, '清空');
		setSelectedPath(null);
	};

	// 载入方案 / 最近记录。mode:'conditions' = 只载条件(条件 / 参数 / 本命),时间范围与地点留当前的;'all' = 连时间范围与地点
	const applyScheme = (rec, how) => {
		const mode = how && how.mode === 'all' ? 'all' : 'conditions';
		const fromHistory = !!(how && how.source === 'history');
		// 载入前审计值域:方案里的条件类 / 选项值可能已随版本演进被删 —— 那类行会静默恒不命中。
		// 审计只提示不拦载入:用户看得见哪些行失效,自行改设;静默才是事故。
		const issues = (rec && rec.tree) ? auditTreeAgainstRegistry(rec.tree, types) : [];
		if(issues.length){
			const who = fromHistory ? `最近${vocab.action}(${localStampText(rec.at) || '时刻不明'})` : `方案「${rec && rec.name ? rec.name : ''}」`;
			message.warning(`${who}有 ${issues.length} 处已失效设置:${issues.slice(0, 2).join(';')}${issues.length > 2 ? ';…' : ''}`, 8);
		}
		// 「撤销载入」把这次载入改动的都撤回(条件树 / 参数(连内嵌页的页面口径)/ 本命 / 连时间地点时的时间范围与地点),
		// 不只撤条件树 —— 此前撤销后参数与本命还是方案的,再择时扫的不是载入前那一套
		const conf = (rec && rec.config) || {};
		const prevTree = tree;
		const prevCfg = cfg;
		const prevGeo = geo;
		const prevOptions = schemeOptionsOf(getSchemeOptions, opts);
		const prevNatal = natal;
		const prevNatalInput = natalInput;
		const touchesNatal = !!(school.natal && (conf.natalInput || Object.prototype.hasOwnProperty.call(conf, 'natal')));
		const restore = () => {
			onTreeChange(prevTree);
			if(mode === 'all' && conf.cfg){ onCfgChange(prevCfg); }
			if(mode === 'all' && conf.geo && typeof onGeoChange === 'function' && prevGeo){ onGeoChange({ ...prevGeo, zoneAuto: !!prevGeo.zoneAuto }); }
			if(conf.options && typeof onOptionsChange === 'function'){ onOptionsChange(prevOptions, { source: 'undo' }); }
			if(touchesNatal && typeof onNatalInputChange === 'function'){ onNatalInputChange(prevNatalInput); }
			if(touchesNatal && Object.prototype.hasOwnProperty.call(conf, 'natal') && typeof onRestoreNatal === 'function'){ onRestoreNatal(prevNatal); }
		};
		const what = ['条件', conf.options ? '参数' : '', touchesNatal ? '本命' : '', mode === 'all' && (conf.cfg || conf.geo) ? (school.dayGrain ? '时间范围' : '时间范围与地点') : ''].filter(Boolean).join('、');
		if(rec && rec.tree){ changeTree(rec.tree, '载入', restore, `连同载入改动的${what}一起撤回`); }
		if(rec && rec.config){
			if(mode === 'all' && rec.config.cfg){ onCfgChange({ ...cfg, ...rec.config.cfg }); }
			// 存下的地点没写 zoneAuto(旧方案 / 旧记录)= 当时定下的时区,不沿用会话里的「按地点自动」
			if(mode === 'all' && rec.config.geo && typeof onGeoChange === 'function'){ onGeoChange({ ...(geo || {}), ...zeriSavedGeo(rec.config.geo) }); }
			// 方案 / 历史里没写的参数回出厂值(宿主完整缺省打底),不取本会话现值:否则会话里改过、方案没写的键混进来,再扫得到的不是当时的结果
			if(rec.config.options && typeof onOptionsChange === 'function'){ onOptionsChange(withFullDefaults(optionDefaults, rec.config.options), { source: 'scheme' }); }
			// 本命与输入框同一校验(zeriNatal):方案里的本命坏形 = 没有;输入框叠在构造缺省上(不留会话里上一位的)
			if(school.natal && (rec.config.natalInput || Object.prototype.hasOwnProperty.call(rec.config, 'natal')) && typeof onNatalInputChange === 'function'){ onNatalInputChange(restoredNatalInput(rec.config.natalInput)); }
			if(school.natal && Object.prototype.hasOwnProperty.call(rec.config, 'natal') && typeof onRestoreNatal === 'function'){ onRestoreNatal(normalizeSavedNatal(rec.config.natal)); }
		}
		setSelectedPath(null);
		if(!fromHistory && rec && rec.name){
			const where = school.dayGrain ? '时间范围' : '时间范围与地点';
			message.success(mode === 'all' ? `已载入方案「${rec.name}」(连${where})` : `已载入方案「${rec.name}」的条件(${where}留当前的)`);
		}
	};
	// 方案随存:时刻粒度的家存地点与参数(内嵌页的页面口径键由宿主给出);带本命区的家连本命一起存
	const schemeConfig = () => {
		const conf = { cfg };
		if(!school.dayGrain){ conf.geo = geo; conf.options = schemeOptionsOf(getSchemeOptions, opts); }
		if(school.natal){ conf.natal = natal; conf.natalInput = natalInput; }
		return conf;
	};
	// 方案 / 记录的一句说明:存下的时间范围与地点
	const describeScheme = (rec) => {
		const c = (rec && rec.config) || {};
		const rc = c.cfg || {};
		const g = c.geo || {};
		const range = rc.startDate ? `${rc.startDate}${rc.endDate && rc.endDate !== rc.startDate ? ` ~ ${rc.endDate}` : ''}` : '';
		const place = school.dayGrain ? '' : (g.pos || (g.gpsLat !== undefined && g.gpsLat !== null ? formatGpsDms(g.gpsLon, g.gpsLat) : ''));
		return { range, place };
	};
	const summarizeTree = (t) => treeSummary(t, (leaf) => school.leafSummary(leaf));

	const setNodeProp = (path, patch) => onTreeChange(mapAt(tree, path, (n) => ({ ...n, ...patch })));
	const selIndex = selectedPath && selectedPath.length ? selectedPath[selectedPath.length - 1] : -1;
	const joinerToolbar = (
		<div style={{ padding: '8px 10px', borderTop: '1px solid var(--horosa-border)' }}>
			<div style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)', marginBottom: 6 }}>
				连接门·取反{!selectedNode ? '(先点选右侧一行)' : (selIndex === 0 ? '(首行无连接门,可取反)' : '')}
			</div>
			<div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
				{JOINER_OPTIONS.map((o) => (
					<XQButton key={o.value} size="small"
						disabled={!selectedNode || selIndex <= 0}
						type={selectedNode && selIndex > 0 && (selectedNode.joiner || 'all') === o.value ? 'primary' : 'default'}
						onClick={() => selectedNode && selIndex > 0 && setNodeProp(selectedPath, { joiner: o.value })}>
						{o.label}
					</XQButton>
				))}
				<XQButton size="small" disabled={!selectedNode}
					type={selectedNode && selectedNode.negate ? 'primary' : 'default'}
					danger={!!(selectedNode && selectedNode.negate)}
					onClick={() => selectedNode && setNodeProp(selectedPath, { negate: !selectedNode.negate })}>
					取反 NOT
				</XQButton>
			</div>
		</div>
	);

	// 已选条件一行:「选中这一行」是行里的一个按钮(读屏念出是否已选中),删除是旁边另一个按钮 ——
	// 此前整行 role=button 里再套删除钮(按钮套按钮),选中状态也没有任何表达。点行内空白处照样选中(鼠标便利)
	const renderRow = (node, path, index, depth) => {
		const isSel = selectedPath && selectedPath.join('.') === path.join('.');
		const isGroup = node.kind === 'group' || !!node.children;
		const pick = (e) => {
			e.stopPropagation();
			setSelectedPath(path);
			if(!isGroup){ loadLeafToDraft(node); }
		};
		return (
			<div key={path.join('.')} role="presentation" onClick={pick}
				style={{
					border: isSel ? '1px solid var(--horosa-accent)' : '1px solid var(--horosa-border)',
					borderRadius: 8, padding: '7px 10px', marginBottom: 6, cursor: 'pointer',
					background: node.negate ? 'rgba(var(--horosa-danger-rgb), .06)' : (isSel ? 'rgba(var(--horosa-gold-rgb), .06)' : 'transparent'),
				}}>
				<div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
					<button type="button" className="horosa-zeri-cond-pick" aria-pressed={!!isSel} onClick={pick}>
						{index > 0 ? (
							<span style={{
								fontSize: 'var(--horosa-fs-caption)', fontWeight: 700, padding: '1px 8px', borderRadius: 10,
								background: 'rgba(var(--horosa-gold-rgb), .14)', border: '1px solid rgba(var(--horosa-gold-rgb), .4)',
								flexShrink: 0,
							}}>{JOINER_CN[node.joiner || 'all']}</span>
						) : null}
						{node.negate ? <span style={{ color: 'var(--horosa-danger)', fontWeight: 700, flexShrink: 0 }}>非</span> : null}
						{isGroup ? (
							<span style={{ fontSize: 'var(--horosa-fs-small)', fontWeight: 600 }}>分组({(node.children || []).length} 条)</span>
						) : (
							// 行首已有独立「非」标,摘要剥掉自带前缀防「非 非·」双显(快照 / 详情 / 预览无独立标,保留前缀)
							<span style={{ fontSize: 'var(--horosa-fs-small)' }}>{school.leafSummary({ ...node, negate: false })}</span>
						)}
					</button>
					<XQButton size="small" danger onClick={(e) => { e.stopPropagation(); doRemove(path); }}>删除</XQButton>
				</div>
				{isGroup ? (
					<div style={{ marginTop: 6, paddingLeft: 10, borderLeft: '2px solid rgba(var(--horosa-gold-rgb), .35)' }}>
						{(node.children || []).map((c, i) => renderRow(c, [...path, i], i, depth + 1))}
						{!(node.children || []).length ? (
							<div style={{ padding: '6px 2px', fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-text-secondary)' }}>空分组:选中本组后左侧「添加到列表」即入组,或删除本组。</div>
						) : null}
					</div>
				) : null}
			</div>
		);
	};

	const renderNode = (rootNode) => (
		<div>
			{(rootNode.children || []).map((c, i) => renderRow(c, [i], i, 1))}
			{!(rootNode.children || []).length ? (
				<div style={{ padding: '10px 4px', fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-text-secondary)' }}>尚无条件——左侧构造后点「添加到列表」。</div>
			) : null}
		</div>
	);

	// 时间范围预设芯片:「今日」按工作台地点的时区取(宿主初值同一入口 zeriNow;此前用本机钟面,电脑不在该时区时差一天);
	// 日粒度的家没有地点,按东八区(与宿主初值同)
	const applyPreset = (days) => {
		const { today } = zeriNow(!school.dayGrain && geo && geo.zone ? geo.zone : '+08:00');
		const end = civilDateStrOfJdn(civilJdnOfDateStr(today) + days - 1);   // 民用日历加天(不交给 JS Date)
		onCfgChange(school.dayGrain
			? { ...cfg, startDate: today, endDate: end }
			: { ...cfg, startDate: today, startTime: '00:00', endDate: end, endTime: '23:59' });
	};

	// ── 参数区 ──
	const params = school.params;
	const paramFields = params ? params.fields().filter((f) => !f.when || f.when(opts)) : [];
	// 参数取值的问题(字段描述 problem(o) 给;如数字起局没填报数):输入框标红,「择时 / 找局」禁用并写明原因
	const paramProblem = paramFields.map((f) => (typeof f.problem === 'function' ? f.problem(opts) : '')).find(Boolean) || '';
	const paramControl = (f, style) => (f.kind === 'input' ? (
		<XQInput size="small" value={opts[f.key] === undefined || opts[f.key] === null ? '' : opts[f.key]}
			placeholder="如 168" style={style} aria-label={f.label}
			status={typeof f.problem === 'function' && f.problem(opts) ? 'error' : undefined}
			aria-invalid={typeof f.problem === 'function' && f.problem(opts) ? 'true' : undefined}
			onChange={(e) => onOptionsChange({ ...opts, [f.key]: e.target.value })} />
	) : (
		<XQSelect size="small" style={style} value={workbenchParamValue(f, opts)} dropdownMatchSelectWidth={false} optionLabelProp="label" aria-label={f.label}
			disabled={f.disabled ? f.disabled(opts) : false}
			getPopupContainer={popupInModal}
			onChange={(v) => onOptionsChange({ ...opts, [f.key]: v })}
			// 显示值与存值不同时(如刻家把存着的「阴盘·时间起局」显示成「拆补」),点显示着的那一档下拉不发 onChange —— 这里补发,选择才落得下
			onSelect={(v) => { if(f.selectValue && `${v}` === `${workbenchParamValue(f, opts)}` && `${v}` !== `${opts[f.key]}`){ onOptionsChange({ ...opts, [f.key]: v }); } }}>
			{(f.optionsFor ? f.optionsFor(opts) : f.options).map((o) => (<Option key={`${o.value}`} value={o.value} label={o.short || o.label}>{o.label}</Option>))}
		</XQSelect>
	));
	// inline:与地点同一行的「标签 + 下拉」串;panel:收起时一排胶囊摘要,展开是按可用宽自动排列的网格
	const inlineParams = params && params.layout === 'inline' ? (
		<>
			{paramFields.map((f) => (
				<span key={f.key} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 'var(--horosa-fs-caption)' }}>
					<span style={{ color: 'var(--horosa-text-secondary)' }}>{f.label}</span>
					{paramControl(f)}
				</span>
			))}
			{params.extra ? params.extra(props) : null}
		</>
	) : null;
	const panelParams = params && params.layout === 'panel' ? (!paramsOpen ? (
		<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
			{paramFields.filter((f) => (params.chipKeys || []).indexOf(f.key) >= 0).map((f) => (
				<span key={f.key} title={f.label} style={{ fontSize: 'var(--horosa-fs-caption)', padding: '1px 8px', borderRadius: 10, background: 'var(--horosa-panel-soft)', border: '1px solid var(--horosa-border)' }}>{`${(params.chipPrefix || {})[f.key] || ''}${workbenchParamLabel(f, opts)}`}</span>
			))}
		</div>
	) : (
		// 每格 = 标签 + 下拉,按可用宽自动排列;太高时整块参数区自己滚(ZERI_WB_TOP_STYLE),不把「构造条件」挤出框
		<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(216px, 1fr))', gap: '6px 12px', alignItems: 'center', margin: '8px 0' }}>
			{paramFields.map((f) => (
				// 标签列定宽(长标签折两行),各格的下拉左缘对齐成一条线(此前标签按字数撑宽,下拉左缘参差)
				<span key={f.key} style={{ display: 'grid', gridTemplateColumns: '6.5em minmax(0, 1fr)', columnGap: 6, alignItems: 'center', fontSize: 'var(--horosa-fs-caption)', minWidth: 0 }}>
					<span style={{ color: 'var(--horosa-text-secondary)', lineHeight: 1.25, overflowWrap: 'break-word' }}>{f.label}</span>
					{paramControl(f, { width: '100%', minWidth: 0 })}
				</span>
			))}
		</div>
	)) : null;

	// 地点显示:地名优先,否则度分 + 方位字母(与天星 / 左栏同口径;裸经纬小数串太长且无方位)
	const geoLabel = geo && geo.pos
		? `📍 ${geo.pos}`
		: (geo && geo.gpsLat !== undefined && geo.gpsLat !== null ? `📍 ${formatGpsDms(geo.gpsLon, geo.gpsLat)}` : '选择地点…');

	// 用事人本命(选填;解锁「本命」组条件,未设时该组判假并提示)。出生地定出生那一刻的时区(含夏令时):
	// 此前时区写死东八区、也没有出生地,海外出生的节气 / 朔望附近年柱、月柱、命宫可能差一档
	const ni = natalInput || {};
	const natalStale = !!natal && natalStampRef.current !== JSON.stringify(natalInput || {});
	const natalPlaceLabel = ni.pos ? `📍 ${ni.pos}` : (ni.gpsLat !== undefined && ni.gpsLat !== null ? `📍 ${formatGpsDms(ni.gpsLon, ni.gpsLat)}` : '出生地…');
	const onNatalPlace = (rec) => {
		if(!rec){ return; }
		const gpsLat = rec.gpsLat !== undefined ? rec.gpsLat : rec.lat;
		const gpsLon = rec.gpsLng !== undefined ? rec.gpsLng : rec.lng;
		const manual = rec.zone !== undefined && rec.zone !== null && rec.zone !== '';
		const auto = manual ? null : resolveGeoZone({ gpsLat, gpsLng: gpsLon }, ni.date || null);
		onNatalInputChange({ ...ni, gpsLat, gpsLon, pos: rec.name !== undefined ? `${rec.name || ''}` : (ni.pos || ''), zone: manual ? rec.zone : (auto || ni.zone), zoneAuto: !manual && !!auto });
	};
	const onNatalTime = (v) => {
		const next = { ...ni, date: v.date, time: v.time };
		// 出生地按地点自动求的时区:换了出生日期按那天重求(夏令时)
		if(ni.zoneAuto && ni.gpsLat !== undefined && ni.gpsLat !== null && v.date){
			const z = resolveGeoZone({ gpsLat: ni.gpsLat, gpsLng: ni.gpsLon }, v.date);
			if(z){ next.zone = z; }
		}
		onNatalInputChange(next);
	};
	const natalRow = school.natal ? (
		<div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', padding: '6px 8px', borderRadius: 8, background: 'rgba(var(--horosa-gold-rgb), .05)', border: '1px dashed rgba(var(--horosa-gold-rgb), .4)' }}>
			<span style={{ fontSize: 'var(--horosa-fs-caption)', opacity: 0.7 }}>{school.natal.label}</span>
			<IsoDateTimeField date={ni.date || ''} time={ni.time || '12:00'} placeholder="出生时间" onChange={onNatalTime} />
			<XQSelect size="small" value={ni.gender} dropdownMatchSelectWidth={false} aria-label="性别"
				getPopupContainer={popupInModal}
				onChange={(v) => onNatalInputChange({ ...ni, gender: v })}>
				<Option value={1}>男</Option>
				<Option value={0}>女</Option>
			</XQSelect>
			<GeoCoordModal lat={ni.gpsLat} lng={ni.gpsLon} date={ni.date || undefined} onOk={onNatalPlace}>
				<XQButton size="small" title="出生地:定出生那一刻的时区(含夏令时)">{natalPlaceLabel}</XQButton>
			</GeoCoordModal>
			<span style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)' }}>时区 {ni.zone ? (formatZoneLabel(ni.zone) || ni.zone) : '—'}</span>
			<XQButton size="small" disabled={!ni.date} onClick={() => {
				const n = onResolveNatal();
				if(!n){ message.error('没解析出本命:请检查出生日期与时刻'); }
			}}>解析本命</XQButton>
			{natal ? (
				<span style={{ fontSize: 'var(--horosa-fs-caption)', padding: '1px 8px', borderRadius: 10, background: 'var(--horosa-success-soft)', border: '1px solid var(--horosa-border)', opacity: natalStale ? 0.55 : 1 }}>
					{natal.label}
					<XQButton type="link" size="small" style={{ marginLeft: 2, padding: '0 4px', height: 'auto' }} onClick={onClearNatal}>清除</XQButton>
				</span>
			) : (
				<span style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)' }}>未设(「本命」组条件不生效)</span>
			)}
			{natalStale ? <span role="status" style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-sev-medium)' }}>出生信息已改,点「解析本命」更新(现用的仍是上一次解析的本命)</span> : null}
			{natal && !natalStale && school.natal.note ? school.natal.note(natal) : null}
		</div>
	) : null;

	// 时间范围跨夏令时切换:本次按起始日的时区扫,切换之后的钟面会差 1 小时(引擎整段用一个偏移);写明,别让人当成精确
	const endZone = !school.dayGrain ? zeriAutoZoneAt(geo, cfg && cfg.endDate) : null;
	const dstNote = autoZone && endZone && autoZone !== endZone
		? `⚠ 时间范围跨夏令时切换(起 ${formatZoneLabel(autoZone) || autoZone} → 止 ${formatZoneLabel(endZone) || endZone}):本次按起始日的时区扫描,切换之后的钟面差 1 小时;要精确请以切换日为界分两段扫描。`
		: '';
	// 「择时」前在编辑页就能看出的问题:按钮禁用并写明原因
	const runProblem = tree.children.length ? (rangeProblem(cfg, school.dayGrain) || paramProblem || treeRunProblem(tree, types, emptyNumberFieldError)) : '';

	const editView = (
		<div style={{ display: 'grid', gridTemplateColumns: `minmax(0, 1fr) ${RIGHT_COL}`, gap: 12, height: VIEW_HEIGHT }}>
			{/* 左列(主操作区):时间范围·地点·参数 / 构造条件 / 连接门 / 动作排 */}
			<div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, border: '1px solid var(--horosa-border)', borderRadius: 8 }}>
				<div className="horosa-zeri-wb-top" style={ZERI_WB_TOP_STYLE}>
					<div style={{ fontWeight: 600, marginBottom: 8 }}>{vocab.rangeTitle}</div>
					<div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: school.dayGrain ? 0 : 8 }}>
						{school.dayGrain ? (
							<IsoDateTimeField showTime={false} date={cfg.startDate} onChange={(v) => onCfgChange({ ...cfg, startDate: v.date })} />
						) : (
							<IsoDateTimeField date={cfg.startDate} time={cfg.startTime} onChange={(v) => onCfgChange({ ...cfg, startDate: v.date, startTime: v.time })} />
						)}
						<span style={{ color: 'var(--horosa-text-secondary)' }}>→</span>
						{school.dayGrain ? (
							<IsoDateTimeField showTime={false} date={cfg.endDate} onChange={(v) => onCfgChange({ ...cfg, endDate: v.date })} />
						) : (
							<IsoDateTimeField date={cfg.endDate} time={cfg.endTime} onChange={(v) => onCfgChange({ ...cfg, endDate: v.date, endTime: v.time })} />
						)}
						{/* 预设钮组:整组 nowrap + marginLeft:auto —— flex:1 占位与 wrap 互斥(占位吃掉行尾宽把单钮挤成孤行) */}
						<span style={{ display: 'inline-flex', gap: 6, marginLeft: 'auto', whiteSpace: 'nowrap' }}>
							{vocab.presets.map(([label, days]) => (
								<XQButton key={label} size="small" onClick={() => applyPreset(days)}>{label}</XQButton>
							))}
						</span>
					</div>
					{school.dayGrain ? (
						school.rangeNote ? <div style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)', marginTop: 6 }}>{school.rangeNote}</div> : null
					) : (
						<>
							<div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: params && params.layout === 'panel' ? 0 : 8 }}>
								<GeoCoordModal lat={geo && geo.gpsLat} lng={geo && geo.gpsLon} date={cfg && cfg.startDate ? cfg.startDate : undefined} onOk={(rec) => onGeoChange(rec)}>
									<XQButton size="small">{geoLabel}</XQButton>
								</GeoCoordModal>
								<span style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)' }}>时区 {geo && geo.zone !== undefined ? (formatZoneLabel(geo.zone) || geo.zone) : '—'}</span>
								{school.reloadFromBoard ? (
									<XQButton size="small" onClick={onReloadFromBoard} disabled={typeof onReloadFromBoard !== 'function'}
										title={typeof school.reloadFromBoard === 'string' ? school.reloadFromBoard : '用主盘当前值覆盖本面板的地点'}>从主盘重载</XQButton>
								) : null}
								{inlineParams}
								{params && params.layout === 'panel' ? (
									<>
										<span style={{ flex: 1 }} />
										<XQButton size="small" onClick={() => setParamsOpen(!paramsOpen)}>{paramsOpen ? '收起参数' : '编辑参数'}<XQToggleCaret open={paramsOpen} /></XQButton>
									</>
								) : null}
							</div>
							{dstNote ? <div className="horosa-zeri-dst-note" style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-sev-medium)', margin: '0 0 8px' }}>{dstNote}</div> : null}
							{panelParams}
							{natalRow}
						</>
					)}
				</div>
				<div style={{ padding: '8px 10px', fontWeight: 600, borderBottom: '1px solid var(--horosa-border)' }}>构造条件</div>
				<div className="horosa-zeri-wb-cond" style={ZERI_WB_COND_BODY_STYLE}>
					<div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
						<span style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)' }}>条件类型</span>
						<XQSelect size="small" style={{ minWidth: 150 }} value={draftType}
							onChange={(v) => resetDraft(v)} dropdownMatchSelectWidth={false}
							getPopupContainer={popupInModal}>
							{categoryOrder.map((cat) => (
								<OptGroup label={cat} key={cat}>
									{Object.entries(types).filter(([, spec]) => spec.category === cat).map(([key, spec]) => (
										<Option key={key} value={key}>{spec.label}</Option>
									))}
								</OptGroup>
							))}
						</XQSelect>
						<XQCheckItem compact checked={draftNegate} onClick={() => setDraftNegate(!draftNegate)}
							style={{ width: 'auto', display: 'inline-grid', minHeight: 26 }}>
							取反(NOT)
						</XQCheckItem>
					</div>
					<ConditionParamsForm types={types} type={draftType} params={draftParams} onChange={setDraftParams} />
					<div style={{
						marginTop: 12, padding: '8px 10px', borderRadius: 8,
						border: '1px dashed rgba(var(--horosa-gold-rgb), .5)', background: 'rgba(var(--horosa-gold-rgb), .05)',
						display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 'var(--horosa-fs-small)',
					}}>
						{school.leafSummary(draftLeaf)}
					</div>
					{draftError ? <div style={{ color: 'var(--horosa-danger)', fontSize: 'var(--horosa-fs-small)', marginTop: 6 }}>{draftError}</div> : null}
				</div>
				{joinerToolbar}
				<div style={{ padding: 10, borderTop: '1px solid var(--horosa-border)', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
					<XQButton size="small" onClick={doAdd} disabled={!!draftError}>
						添加到列表{selectedIsGroup ? '(选中组)' : ''}
					</XQButton>
					<XQButton size="small" onClick={doReplace} disabled={!selectedIsLeaf || !!draftError}>替换选中</XQButton>
					<XQButton size="small" onClick={doAddGroup}>添加子分组</XQButton>
					{undoAvailable ? (
						<XQButton size="small" onClick={() => { undo.restore(); setUndo(null); setSelectedPath(null); }}
							title={`撤销上一步「${undo.label}」${undo.note ? `(${undo.note})` : ''}`}>撤销{undo.label}</XQButton>
					) : null}
					<span style={{ flex: 1 }} />
					<XQPopconfirm title={`清空全部 ${tree.children.length} 条条件?清空后可点「撤销清空」恢复。`} okText="清空" okButtonProps={{ danger: true }} cancelText="取消"
						disabled={!tree.children.length} onConfirm={doClearAll}>
						<XQButton size="small" disabled={!tree.children.length}>清空全部</XQButton>
					</XQPopconfirm>
					<XQButton size="small" type="primary" onClick={() => { setView('result'); onRun(); }} disabled={scanning || !tree.children.length || !!runProblem}
						title={runProblem || undefined}>
						{vocab.action}
					</XQButton>
					{runProblem ? <div className="horosa-zeri-run-problem" role="status" style={{ flexBasis: '100%', color: 'var(--horosa-danger)', fontSize: 'var(--horosa-fs-small)' }}>{runProblem}</div> : null}
				</div>
			</div>
			{/* 右列:已选条件链 + 方案排 */}
			<div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, gap: 10 }}>
				<div style={{ flex: 1, minHeight: 0, border: '1px solid var(--horosa-border)', borderRadius: 8, display: 'flex', flexDirection: 'column' }}>
					<div style={{ padding: '8px 10px', fontWeight: 600, borderBottom: '1px solid var(--horosa-border)', display: 'flex', alignItems: 'center', gap: 8 }}
						title="点击行选中后,用左下「连接门·取反」四钮直接改该行;行首徽标=本行与上方结果的连接门">
						已选条件
						<span style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)', fontWeight: 400 }}>点行选中·左下改门/取反</span>
					</div>
					{/* 点列表空白处 = 取消选中(鼠标便利,不是一项操作:不进 Tab 序,键盘不需要) */}
					<div style={{ flex: 1, overflowY: 'auto', padding: 10 }} role="presentation" onClick={() => setSelectedPath(null)}>
						{renderNode(tree)}
					</div>
					{/* 窄右列(放大档)时整排折行,方案名框保底 7em,不被按钮挤成一条缝 */}
					<div style={{ padding: '6px 10px', borderTop: '1px solid var(--horosa-border)', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
						<ZeriSchemeBar store={store} tree={tree} schemeConfig={schemeConfig} onApply={applyScheme}
							summarize={summarizeTree} describe={describeScheme} actionLabel={vocab.action}
							onOpenManager={() => setView('schemes')}
							nameStyle={{ flex: '1 1 7em', minWidth: '7em', maxWidth: 160 }}
							trailing={scanErr ? <span style={{ color: 'var(--horosa-danger)', fontSize: 'var(--horosa-fs-small)', marginLeft: 8 }}>{scanErr}</span> : null} />
					</div>
				</div>
			</div>
		</div>
	);

	const badge = school.badge;
	const durationCell = (row) => (school.dayGrain
		? `${row.days}天`
		: (row.durationMin >= 90 ? `${(row.durationMin / 60).toFixed(1)}小时` : `${Math.round(row.durationMin)}分`));
	// 结果表排序:按起始(缺省,即扫描顺序)/ 时长 / 徽标列;序号始终是扫描顺序里的位置(详情缓存也按它取)
	const indexed = (results || []).map((row, i) => ({ row, i }));
	if(sort.key === 'duration'){
		indexed.sort((a, b) => sort.dir * (durationValue(a.row, school.dayGrain) - durationValue(b.row, school.dayGrain)) || a.i - b.i);
	}else if(sort.key === 'badge' && badge){
		indexed.sort((a, b) => sort.dir * `${badge.text(a.row) || ''}`.localeCompare(`${badge.text(b.row) || ''}`, 'zh-Hans-CN') || a.i - b.i);
	}else if(sort.dir < 0){
		indexed.reverse();
	}
	// 排序状态写进按钮的读屏名(这张表是 div 拼的,不是表格;aria-sort 只认表头单元格,放在普通块上读屏不念)
	const sortHeader = (key, label, style) => {
		const active = sort.key === key;
		const arrow = active ? (sort.dir > 0 ? ' ↑' : ' ↓') : '';
		const state = active ? `,当前${sort.dir > 0 ? '升序' : '降序'},再点改${sort.dir > 0 ? '降序' : '升序'}` : '';
		return (
			<span style={style}>
				<button type="button" className={`horosa-zeri-sort${active ? ' is-active' : ''}`}
					aria-label={`按${label}排序${state}`} title={`按${label}排序${active ? '(再点反向)' : ''}`}
					onClick={() => setSort(active ? { key, dir: -sort.dir } : { key, dir: 1 })}>{label}{arrow}</button>
			</span>
		);
	};
	const exportCsv = () => {
		const header = ['序号', '开始', '结束', school.dayGrain ? '天数' : '时长(分钟)'];
		if(badge){ header.push(badge.header); }
		const rows = (results || []).map((row, i) => {
			const r = [i + 1, row.start, row.end, school.dayGrain ? row.days : Math.round(Number(row.durationMin) || 0)];
			if(badge){ r.push(badge.text(row) || ''); }
			return r;
		});
		// 部分 / 截断的结果在文件名上标明(表格软件里看不到工作台表头的提示)
		const mark = cancelled ? '(部分结果)' : (truncated ? '(达上限截断)' : '');
		downloadText(toCsv(header, rows), `${school.name}${vocab.action}结果${mark}_${dateStrOf(new Date())}.csv`, 'text/csv;charset=utf-8');
	};
	const pickRow = (row, i, which) => {
		setPicked({ epoch: scanEpoch || 0, i, which });
		onPickInterval(row, which);
	};
	const cancelledAt = cancelled && cancelled.at ? `${cancelled.at}`.slice(0, 16) : '';
	const resultView = (
		<div style={{ height: VIEW_HEIGHT, display: 'flex', flexDirection: 'column' }}>
			<div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
				<XQButton size="small" onClick={() => setView('edit')} disabled={scanning}>← 返回条件</XQButton>
				<span style={{ fontWeight: 600 }}>{vocab.action}结果</span>
				{scanning ? (
					<span role="status" style={{ fontSize: 'var(--horosa-fs-small)', opacity: 0.75 }}>{progress ? scanProgressText(progress) : '扫描中…'}</span>
				) : null}
				{scanning ? <XQButton size="small" onClick={onCancelScan}>取消</XQButton> : null}
				<span style={{ flex: 1 }} />
				{!scanning && results && cancelled ? (
					<span className="horosa-zeri-cancelled" style={{ fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-sev-medium)' }}>
						已取消{cancelledAt ? ` · 只扫到 ${cancelledAt}` : ''}:{results.length ? `以下 ${results.length} ${vocab.countUnit}只是部分结果` : '此前没有命中'};{vocab.pickHint}
					</span>
				) : null}
				{!scanning && results && !cancelled ? (
					<span style={{ fontSize: 'var(--horosa-fs-small)', opacity: 0.7 }}>
						共 {results.length} {vocab.countUnit}{truncated ? '(已达上限截断,请缩小时间段)' : ''};{vocab.pickHint}
					</span>
				) : null}
				{!scanning && results && results.length ? <XQButton size="small" onClick={exportCsv} title="把结果表存成 CSV(表格软件可打开)">导出 CSV</XQButton> : null}
			</div>
			{!scanning && scanErr ? <div role="alert" style={{ color: 'var(--horosa-danger)', fontSize: 'var(--horosa-fs-small)', marginBottom: 8 }}>{scanErr}</div> : null}
			{resultsStale ? (
				<div style={{ color: 'var(--horosa-sev-medium)', background: 'rgba(var(--horosa-gold-rgb), .12)', border: '1px solid rgba(var(--horosa-gold-rgb), .4)', borderRadius: 6, fontSize: 'var(--horosa-fs-small)', padding: '5px 10px', marginBottom: 8 }}>
					⚠ {vocab.staleWhat}已被修改:下方结果对应「上一次{vocab.action}」——请重新点「{vocab.action}」。
					{staleCalibreNote ? <div className="horosa-zeri-stale-calibre" style={{ marginTop: 2 }}>{staleCalibreNote}</div> : null}
				</div>
			) : null}
			<div style={{ flex: 1, minHeight: 0, overflowY: 'auto', border: '1px solid var(--horosa-border)', borderRadius: 8 }}>
				<div style={{ display: 'flex', fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-text-secondary)', padding: '8px 12px', gap: 10, borderBottom: '1px solid var(--horosa-border)', position: 'sticky', top: 0, background: 'var(--horosa-astro-panel, #fff)', zIndex: 1 }}>
					<span style={{ width: 36, whiteSpace: 'nowrap' }}>#</span>
					{sortHeader('start', vocab.startHeader, { flex: 1 })}
					<span style={{ flex: 1 }}>{vocab.endHeader}</span>
					{sortHeader('duration', school.dayGrain ? '天数' : '时长', { width: 64, whiteSpace: 'nowrap', textAlign: 'right' })}
					{badge ? sortHeader('badge', badge.header, { width: badge.width, whiteSpace: 'nowrap', textAlign: 'center' }) : null}
					<span style={{ width: 64, whiteSpace: 'nowrap', textAlign: 'center' }}>详情</span>
					<span style={{ width: 52, whiteSpace: 'nowrap', textAlign: 'center' }}>{vocab.previewHeader}</span>{/* 行内「盘」列,表头必须等宽占位 —— 缺列致两 flex 列压窄整行左移 */}
				</div>
				{(!results || !results.length) && !scanning ? (
					<div style={{ padding: 24, color: 'var(--horosa-text-secondary)' }}>{results ? (cancelled ? '已取消,取消之前没有命中。' : vocab.emptyResult) : `尚未${vocab.action}。`}</div>
				) : null}
				{indexed.map(({ row, i }) => {
					const ck = `${scanEpoch || 0}:${i}`;	// 缓存键带扫描代际:重新扫描后旧判读绝不复用
					const ex = explainMap[ck] || {};
					const isCurrent = !!(picked && picked.epoch === (scanEpoch || 0) && picked.i === i);
					return (
						<div key={i} className={isCurrent ? 'horosa-zeri-row-current' : undefined} aria-current={isCurrent ? 'true' : undefined} style={{ borderBottom: '1px dashed var(--horosa-border)' }}>
							<div style={{ display: 'flex', gap: 10, padding: '9px 12px', alignItems: 'center' }}>
								<span style={{ width: 36, whiteSpace: 'nowrap', textAlign: 'right', color: 'var(--horosa-text-secondary)', fontSize: 'var(--horosa-fs-small)' }}>{i + 1}</span>
								<span style={{ flex: 1, fontSize: 'var(--horosa-fs-body)', cursor: 'pointer' }} title={vocab.startTitle}
									{...pressable(() => pickRow(row, i, 'start'))}>
									{row.start}
									{isCurrent && picked.which !== 'end' ? <span className="horosa-zeri-row-current-tag">当前盘</span> : null}
								</span>
								<span style={{ flex: 1, fontSize: 'var(--horosa-fs-body)', cursor: 'pointer' }} title={vocab.endTitle}
									{...pressable(() => pickRow(row, i, 'end'))}>
									{row.end}
									{isCurrent && picked.which === 'end' ? <span className="horosa-zeri-row-current-tag">当前盘</span> : null}
								</span>
								<span style={{ width: 64, whiteSpace: 'nowrap', textAlign: 'right', fontSize: 'var(--horosa-fs-body)' }}>{durationCell(row)}</span>
								{badge ? (
									<span style={{ width: badge.width, whiteSpace: 'nowrap', textAlign: 'center', fontSize: 'var(--horosa-fs-small)' }}>
										<ZeriRowBadge text={badge.text(row)} />
									</span>
								) : null}
								<span style={{ width: 64, whiteSpace: 'nowrap', textAlign: 'center' }}>
									<XQButton size="small" aria-expanded={expandKey === ck} onClick={() => {
										if(expandKey === ck){ setExpandKey(null); return; }
										setExpandKey(ck);
										if(!explainMap[ck] && typeof onExplain === 'function'){
											setExplainMap((mp) => ({ ...mp, [ck]: { loading: true } }));
											Promise.resolve().then(() => onExplain(row)).then((rsp) => {
												// 判读给不出树(本地引擎排不出盘之类)时带回原因:照样显示,不只剩一行说明
												const tree0 = rsp && rsp.tree;
												setExplainMap((mp) => ({ ...mp, [ck]: tree0 ? { tree: tree0 } : { err: explainErrText(rsp && rsp.err) } }));
											}).catch((e) => {
												setExplainMap((mp) => ({ ...mp, [ck]: { err: (e && e.message) || '判读失败' } }));
											});
										}
									}}>{expandKey === ck ? '收起' : '详情'}<XQToggleCaret open={expandKey === ck} /></XQButton>
								</span>
								<span style={{ width: 52, whiteSpace: 'nowrap', textAlign: 'center' }}>
									<XQButton size="small" onClick={() => setPreviewRow(row)}>{vocab.previewButton}</XQButton>
								</span>
							</div>
							{expandKey === ck ? (
								<div style={{ padding: '4px 12px 10px 58px', background: 'rgba(var(--horosa-gold-rgb), .04)' }}>
									<div style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)', marginBottom: 4 }}>{vocab.explainCaption}</div>
									{ex.loading ? <div style={{ fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-text-secondary)' }}>判读中…</div> : null}
									{ex.err ? <div style={{ fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-danger)' }}>{ex.err}</div> : null}
									{ex.tree ? renderExplainNode(ex.tree, collectUiLeaves(frozenTree || tree, []), { i: 0 }, 0, school) : null}
								</div>
							) : null}
						</div>
					);
				})}
			</div>
		</div>
	);

	const schemesView = (
		<ZeriSchemeManager store={store} exportBaseName={school.name} height={VIEW_HEIGHT}
			onApply={(rec, how) => { applyScheme(rec, how); setView('edit'); }}
			describe={describeScheme} summarize={summarizeTree} actionLabel={vocab.action}
			allLabel={school.dayGrain ? '连时间范围载入' : vocab.allLoadLabel}
			onBack={() => setView('edit')} />
	);

	const closePreview = () => setPreviewRow(null);
	const preview = open && previewRow ? (school.preview
		? school.preview({ row: previewRow, props, onClose: closePreview })
		: (
			<ZeriMiniPanPopup
				geo={props.previewGeo || geo}	/* 冻结地点优先:概览口径 = 扫描口径(活 geo 曾致扫后改地点概览错盘) */
				tech={school.tech}
				techOptions={props.previewOptions || options}	/* 冻结参数优先:概览口径 = 扫描口径 */
				row={previewRow}
				computePan={typeof props.onPreviewPan === 'function' ? props.onPreviewPan : null}
				onExplain={typeof props.onPreviewExplain === 'function' ? props.onPreviewExplain : null}
				onClose={closePreview} />
		)) : null;

	return (
		<Modal
			title={(
				// 警示驻标题栏(标题与 × 之间):字号缩小塞一行,窄屏自动折行
				<div style={{ display: 'flex', alignItems: 'center', gap: 14, paddingRight: 34 }}>
					<span style={{ flexShrink: 0 }}>{school.name}·{vocab.action}工作台</span>
					<span style={{ flex: 1, minWidth: 0, fontSize: 'var(--horosa-fs-caption)', fontWeight: 400, color: 'var(--horosa-sev-medium)', lineHeight: 1.35, whiteSpace: 'normal' }}>
						⚠ 结果为{school.disclaimerSubject}的机械筛选,仅供术数研习参考;不构成任何现实决策依据,勿迷信滥用——据此行事,后果自负。
					</span>
				</div>
			)}
			open={open}
			wrapClassName="horosa-zeri-workbench-modal"
			getContainer={false}	/* 🔴 原地渲染(勿挂 body portal):工作台开着切走子页时,FreezeInactive 冻结组件树
				但 body portal 的 Modal 漏在外面 —— X 点击的 setState 发生在冻结树里不重渲染,Modal 永远关不掉;原地渲染随页冻结一起隐藏 */
			onCancel={onClose}
			footer={null}
			width={1400}
			centered
			destroyOnClose={false}
			maskClosable={false}
		>
			{view === 'result' ? resultView : (view === 'schemes' ? schemesView : editView)}
			{preview}
		</Modal>
	);
}
