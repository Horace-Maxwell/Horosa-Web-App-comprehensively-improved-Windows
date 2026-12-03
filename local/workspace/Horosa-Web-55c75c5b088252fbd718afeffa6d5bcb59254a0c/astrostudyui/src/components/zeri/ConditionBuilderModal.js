import { useState, useEffect, useRef } from 'react';
import { XQToggleCaret } from '../xq-icons';
import { Modal, message } from 'antd';
import { XQButton, XQSelect, XQCheckItem, XQPopconfirm } from '../xq-ui';
import * as AstroConst from '../../constants/AstroConst';
import { getHousesOption } from '../comp/CompHelper';
import GeoCoordModal from '../amap/GeoCoordModal';
import ConditionParamsForm from './ConditionParamsForm';
import { CONDITION_TYPES, newLeaf, newGroup, JOINER_CN, auditTreeAgainstRegistry } from '../../divination/zeri/conditionTypes';
import { emptyNumberFieldError } from '../../divination/zeri/conditionFieldCheck';   // 空数字框统一校验
import { formatGpsDms } from '../../divination/zeri/tianxingSnapshot';
import { conditionSummary, conditionSummaryText } from '../../divination/zeri/conditionGlyph';
import { fetchChart } from '../../services/astro';
import AstroChart from '../astro/AstroChart';
import ZeriFloatPanel from './ZeriFloatPanel';
import { tianxingSchemeStore } from '../../divination/zeri/schemeStore';
import { JOINER_OPTIONS, getAt, mapAt, removeAt, collectUiLeaves, GATE_CN2, treeRunProblem, rangeProblem, downloadText, toCsv, dateStrOf, localStampText } from './zeriTreeOps';
import { resolveGeoZone } from '../../utils/timezone';
import { formatZoneLabel } from '../../utils/zoneText';
import { zeriNow, zeriAutoZoneAt } from './zeriHostUtils';
import { ZeriSchemeBar, ZeriSchemeManager, treeSummary } from './ZeriSchemeKit';
import { DEFAULT_VOCAB, scanProgressText, explainErrText } from './ZeriWorkbenchShell';
import { ZERI_WB_TOP_STYLE, ZERI_WB_COND_BODY_STYLE } from './zeriWorkbenchLayout';
import IsoDateTimeField from '../comp/IsoDateTimeField';   // 日期 / 时刻走全站时间组件(不用系统原生日期框)
import { pressable } from '../../utils/pressable';
import { civilJdnOfDateStr, civilDateStrOfJdn } from '../../utils/dateStrSafe';

const Option = XQSelect.Option;
const OptGroup = XQSelect.OptGroup;

// 征象类型下拉分组(按占星学科目归类;注册表里新增、这里没列的类型自动进「其他」,不会静默消失)
const TIANXING_TYPE_GROUPS = [
	['星体与相位', ['aspect', 'light_dynamics', 'aspect_pattern', 'midpoint', 'antiscia', 'point_relation', 'fixed_star']],
	['落座与落宫', ['in_sign', 'in_house', 'cusp_state', 'degree_state', 'decan_state']],
	['尊贵与接纳', ['dignity_state', 'accidental_score', 'reception', 'mutual_reception', 'rulership', 'almuten_is', 'dispositor_cycle', 'sect_joy', 'royal_attendance', 'besieged']],
	['格局与盘势', ['pattern_overview', 'classical_pattern', 'chart_shape', 'distribution_state', 'temperament', 'eminence_level', 'lifespan_state']],
	['时间与天文', ['considerations', 'day_window', 'planetary_hour', 'numeric']],
];
export function tianxingTypeGroups(types){
	const seen = new Set();
	const groups = TIANXING_TYPE_GROUPS.map(([label, keys]) => {
		const items = keys.filter((k) => types[k]);
		items.forEach((k) => seen.add(k));
		return [label, items];
	}).filter(([, items]) => items.length);
	const rest = Object.keys(types).filter((k) => !seen.has(k));
	if(rest.length){ groups.push(['其他', rest]); }
	return groups;
}
// 方案里属于「时间与地点」的键(只载条件时留当前的)
const TIME_PLACE_KEYS = ['startDate', 'startTime', 'endDate', 'endTime', 'gpsLat', 'gpsLon', 'lat', 'lon', 'pos', 'zone', 'zoneAuto'];
const popupInModal = (t) => t.closest('.ant-modal-body') || t.parentElement;
const VIEW_HEIGHT = 'clamp(560px, calc(100 * var(--horosa-lvh, 1vh) - 220px), 900px)';

// 天星择日·征象搜索工作台:大固定窗(1180×~680,不可缩放),四区制——
//   左上=征象构造(类型+参数+glyph 预览) | 左下=动作(添加/替换/子分组/清空/搜索)
//   右上=时间段+地点+盘面(黄道/宫制)   | 右下=已选征象树列表(选中/取反/删除/门)
// 点「开始搜索」切换到结果视图(进度/区间表/点击行跳盘),「返回条件」回工作台。
// ── R4 概览浮窗:可拖拽(标题栏)/可缩放(右下角)的迷你盘,fixed 于视口,不关结果表 ──
function MiniChartPopup({ params, title, onClose, display }){
	const [chartObj, setChartObj] = useState(null);
	const [err, setErr] = useState('');
	useEffect(() => {
		let dead = false;
		setChartObj(null);
		setErr('');
		fetchChart(params, { cache: true }).then((rsp) => {
			// fetchChart 返回整包 {Result: chartObj}(shell.refetch 同款取法)
			const chart = (rsp && rsp.Result) ? rsp.Result : rsp;
			if(!dead){ setChartObj(chart); }
		}).catch((e) => { if(!dead){ setErr(e.message || '排盘失败'); } });
		return () => { dead = true; };
	}, [JSON.stringify(params)]);
	return (
		<ZeriFloatPanel
			initialBox={{ x: 110, y: 56, w: 680, h: 740 }}	/* 默认足够展开完整盘(520 偏挤) */
			minW={320}
			minH={360}
			onClose={onClose}
			title={`概览 · ${title}`}
		>
			{chartObj ? (
				<div style={{ position: 'absolute', inset: 0 }}>
					<AstroChart value={chartObj}
						wheelArt={(display || {}).wheelArt}	/* 🔴 函数组件禁用类式 props 访问(类式取 wheelArt 会让浮窗一开即崩 TypeError;盘式经 previewDisplay 通道) */
						chartDisplay={(display || {}).chartDisplay}
						planetDisplay={(display || {}).planetDisplay}
						lotsDisplay={(display || {}).lotsDisplay}
						showAstroMeaning={(display || {}).showAstroMeaning} />
				</div>
			) : (
				<div className="horosa-zeri-float-empty">{err || '排盘中…'}</div>
			)}
		</ZeriFloatPanel>
	);
}

// ── R4 详情展开:explain 树(编译形)递归渲染;设定文本=UI 树叶 DFS 序映射(compile 不增删叶,先序一致) ──

function renderExplainNode(node, uiLeaves, counter, depth){
	const passTag = (ok) => (
		<span style={{ fontWeight: 700, color: ok ? 'var(--horosa-jx-ji)' : 'var(--horosa-danger)' }}>{ok ? '✓' : '✗'}</span>
	);
	if(node.kind === 'group'){
		return (
			<div key={`g${depth}_${counter.i}`} style={{ paddingLeft: depth ? 14 : 0, borderLeft: depth ? '2px solid rgba(var(--horosa-gold-rgb), .35)' : 'none', marginTop: depth ? 4 : 0 }}>
				<div style={{ fontSize: 'var(--horosa-fs-small)', opacity: 0.8 }}>{GATE_CN2[node.op] || node.op} {passTag(node.pass)}</div>
				{(node.children || []).map((c) => renderExplainNode(c, uiLeaves, counter, depth + 1))}
			</div>
		);
	}
	const ui = uiLeaves[counter.i];
	counter.i += 1;
	const segs = ui ? conditionSummary(ui) : null;
	return (
		<div key={`l${counter.i}`} style={{ padding: '5px 0 5px 0', marginLeft: depth ? 14 : 0, borderBottom: '1px dashed var(--horosa-border)' }}>
			<div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 'var(--horosa-fs-small)' }}>
				<span style={{ color: 'var(--horosa-text-secondary)' }}>设定</span>
				{segs ? segs.map((sg, i) => (
					<span key={i} style={sg.glyph ? { fontFamily: AstroConst.AstroFont, fontSize: 16 } : {}}>{sg.text}</span>
				)) : <span>{(CONDITION_TYPES[node.type] || {}).label || node.type}</span>}
				{ui && ui.negate ? <span style={{ color: 'var(--horosa-danger)' }}>(取反)</span> : null}
			</div>
			<div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 'var(--horosa-fs-small)', marginTop: 2 }}>
				<span style={{ color: 'var(--horosa-text-secondary)' }}>实际</span>
				<span style={{ opacity: 0.9 }}>{node.actual}</span>
				{passTag(node.pass)}
			</div>
		</div>
	);
}

export default function ConditionBuilderModal({
	open, onClose, cfg, onCfgChange, tree, frozenTree, onTreeChange,
	onRun, onCancelScan, onPickInterval, onExplain, onPreviewParams, previewDisplay, scanEpoch, resultsStale,
	scanning, progress, results, truncated, scanErr, cancelled,
}){
	const [draftType, setDraftType] = useState('aspect');
	const [draftParams, setDraftParams] = useState(() => newLeaf('aspect').params);
	const [draftNegate, setDraftNegate] = useState(false);
	const [selectedPath, setSelectedPath] = useState(null);
	const [view, setView] = useState('edit');
	const [expandKey, setExpandKey] = useState(null);      // 详情展开的行号
	const [explainMap, setExplainMap] = useState({});      // 行号 → explain 树/loading/err
	const [previewRow, setPreviewRow] = useState(null);    // 概览浮窗的行
	const [undo, setUndo] = useState(null);	// 条件树一步撤销(与九家工作台同)
	const [sort, setSort] = useState({ key: 'start', dir: 1 });
	const [picked, setPicked] = useState(null);

	useEffect(() => {
		if(scanning){ setView('result'); }
	}, [scanning]);
	// 工作台收起(点结果行起盘 / 点 ×)时概览浮窗一并关:弹窗收起后内容只是隐藏、浮窗仍挂着,它登记的 Esc 层留在栈顶,
	//   之后全应用任何弹窗的第一下 Esc 都被这层看不见的浮窗吃掉
	useEffect(() => {
		if(!open){ setPreviewRow(null); }
	}, [open]);
	// 时区按地点自动的(选点没手改时区 / 首开按左栏地点播种):起始日变了、或时区被换成别的值,按起始日重求(与九家工作台同)
	const autoZone = open ? zeriAutoZoneAt({ gpsLat: cfg && cfg.gpsLat, gpsLon: cfg && cfg.gpsLon, zoneAuto: cfg && cfg.zoneAuto }, cfg && cfg.startDate) : null;
	useEffect(() => {
		if(autoZone && cfg && autoZone !== cfg.zone){ onCfgChange({ ...cfg, zone: autoZone }); }
	}, [autoZone, cfg && cfg.zone]);	// eslint-disable-line react-hooks/exhaustive-deps

	// 「从未打开过」粘性短路:弹窗关着时宿主每次 render(步进/改条件/扫描进度)
	// 都要白跑本函数体的派生计算 + 白建 ~650 行元素树(antd Modal open=false 不挂 DOM 但构造照付)。
	// 打开过一次后永远走完整树(内部 12+ useState 草稿/视图态与关闭动画全保留,零功能降级);
	// 粘性标记在全部 hooks 之后短路,不违 hooks 规则。
	const everOpenRef = useRef(!!open);
	if(open && !everOpenRef.current){ everOpenRef.current = true; }
	if(!everOpenRef.current){ return null; }

	const selectedNode = selectedPath ? getAt(tree, selectedPath) : null;
	const selectedIsLeaf = !!(selectedNode && selectedNode.kind !== 'group' && !selectedNode.children);
	const selectedIsGroup = !!(selectedNode && (selectedNode.kind === 'group' || selectedNode.children));

	const resetDraft = (type) => {
		setDraftType(type);
		setDraftParams(newLeaf(type).params);
		setDraftNegate(false);
	};

	const loadLeafToDraft = (leaf) => {
		setDraftType(leaf.type);
		setDraftParams(JSON.parse(JSON.stringify(leaf.params)));
		setDraftNegate(!!leaf.negate);
	};

	const draftLeaf = { kind: 'leaf', type: draftType, negate: draftNegate, params: draftParams };
	// 空数字框先判(与表单红框同一判据),再走类型自校验。
	const draftError = emptyNumberFieldError(CONDITION_TYPES[draftType], draftParams)
		|| ((CONDITION_TYPES[draftType] && CONDITION_TYPES[draftType].validate)
			? CONDITION_TYPES[draftType].validate(draftParams) : '');

	// 条件树改动都经这里:记下改之前那一份给「撤销」(只留一步;外面换了树,撤销自动失效)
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
	// 替换 = 换征象本身(类型 / 参数 / 取反),这一行与上方的连接门留原样(此前整节点替换,缺 joiner 回退父组的旧门)
	const doReplace = () => {
		if(!selectedIsLeaf){ return; }
		changeTree(mapAt(tree, selectedPath, (old) => {
			const next = JSON.parse(JSON.stringify(draftLeaf));
			return old && old.joiner !== undefined ? { ...next, joiner: old.joiner } : next;
		}), '替换');
	};
	const doAddGroup = () => {
		changeTree(mapAt(tree, appendTargetPath, (g) => ({ ...g, children: [...g.children, newGroup('any')] })), '添加分组');
	};
	const doRemove = (path) => {
		changeTree(removeAt(tree, path), '删除');
		setSelectedPath(null);
	};
	const doClearAll = () => {
		changeTree({ ...tree, children: [] }, '清空');
		setSelectedPath(null);
	};

	// 载入方案 / 最近记录。'conditions' = 只载征象与盘面(黄道 / 宫制),时间段与地点留当前的;'all' = 整份
	const applyScheme = (rec, how) => {
		const mode = how && how.mode === 'all' ? 'all' : 'conditions';
		const fromHistory = !!(how && how.source === 'history');
		// 载入前审计值域:方案里的条件类/选项值可能已随版本演进被删——
		// 那类行会静默恒不命中(needValues 只拦空、compile 不查值域、evaluate includes 恒 false)。
		// 审计只提示不拦载入:用户看得见哪些行失效,自行改设;静默才是事故。
		const issues = (rec && rec.tree) ? auditTreeAgainstRegistry(rec.tree, CONDITION_TYPES) : [];
		if(issues.length){
			const who = fromHistory ? `最近计算(${localStampText(rec.at) || '时刻不明'})` : `方案「${rec && rec.name ? rec.name : ''}」`;
			message.warning(`${who}有 ${issues.length} 处已失效设置:${issues.slice(0, 2).join(';')}${issues.length > 2 ? ';…' : ''}`, 8);
		}
		// 「撤销载入」连盘面(黄道 / 宫制)与连时间地点时的时间段与地点一起撤回(此前只撤征象树)
		const prevTree = tree;
		const prevCfg = cfg;
		const restore = () => { onTreeChange(prevTree); if(rec && rec.config){ onCfgChange(prevCfg); } };
		if(rec && rec.tree){ changeTree(rec.tree, '载入', restore, mode === 'all' ? '连同载入改动的盘面、时间段与地点一起撤回' : '连同载入改动的盘面一起撤回'); }
		if(rec && rec.config){
			const conf = { ...rec.config };
			if(mode !== 'all'){ TIME_PLACE_KEYS.forEach((k) => { delete conf[k]; }); }
			// 存下的时区没写 zoneAuto(旧方案 / 旧记录)= 当时定下的,不沿用会话里的「按地点自动」
			else if(conf.zone !== undefined && !Object.prototype.hasOwnProperty.call(conf, 'zoneAuto')){ conf.zoneAuto = false; }
			onCfgChange({ ...cfg, ...conf });
		}
		setSelectedPath(null);
		if(!fromHistory && rec && rec.name){
			message.success(mode === 'all' ? `已载入方案「${rec.name}」(连时间段与地点)` : `已载入方案「${rec.name}」的征象与盘面(时间段与地点留当前的)`);
		}
	};
	const describeScheme = (rec) => {
		const c = (rec && rec.config) || {};
		const range = c.startDate ? `${c.startDate}${c.endDate && c.endDate !== c.startDate ? ` ~ ${c.endDate}` : ''}` : '';
		const place = c.pos || (c.gpsLat !== undefined && c.gpsLat !== null ? formatGpsDms(c.gpsLon, c.gpsLat) : '');
		return { range, place };
	};
	const summarizeTree = (t) => treeSummary(t, (leaf) => conditionSummaryText(leaf));

	// ── 右下:已选征象链式列表 ──
	// 每行=一条征象(或子分组);第 2 行起行首只读徽标显示本行与上方结果的连接门(且/或/异或)。
	// 选中某行 → 行下展开同排四钮:且/或/异或(单选,首行无)+取反(开关)——用户规格,弃常驻分段器。
	const setNodeProp = (path, patch) => onTreeChange(mapAt(tree, path, (n) => ({ ...n, ...patch })));

	// 常驻四钮工具条(用户规格:放左列最下方空白区):先点选右侧列表某一行,再点这里直接改该行——
	// 且/或/异或=该行与上方结果的连接门(首行无门,前三禁用);取反=该行 NOT 开关。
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

	// 已选征象一行:「选中这一行」是行里的一个按钮(读屏念出是否已选中),删除是旁边另一个按钮(不再按钮套按钮)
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
							conditionSummary(node).map((sg, i) => (
								<span key={i} title={sg.title || undefined}
									style={sg.glyph ? { fontFamily: AstroConst.AstroFont, fontSize: 16 } : { fontSize: 'var(--horosa-fs-small)' }}>
									{sg.text}
								</span>
							))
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
				<div style={{ padding: '10px 4px', fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-text-secondary)' }}>尚无征象——左侧构造后点「添加到列表」。</div>
			) : null}
		</div>
	);

	const zodiacValue = AstroConst.zodiacSelectValue(cfg.zodiacal || 0, cfg.siderealAyanamsa || '');
	// 时间段跨夏令时切换:本次按起始日的时区扫,切换之后的钟面差 1 小时(与九家工作台同一句)
	const endZone = zeriAutoZoneAt({ gpsLat: cfg.gpsLat, gpsLon: cfg.gpsLon, zoneAuto: cfg.zoneAuto }, cfg.endDate);
	const dstNote = autoZone && endZone && autoZone !== endZone
		? `⚠ 时间段跨夏令时切换(起 ${formatZoneLabel(autoZone) || autoZone} → 止 ${formatZoneLabel(endZone) || endZone}):本次按起始日的时区扫描,切换之后的钟面差 1 小时;要精确请以切换日为界分两段扫描。`
		: '';
	// 选地点:手动改过时区照它;否则按新坐标、在时间段起始日求(含夏令时)—— 此前沿用旧时区(九家工作台同一口径)
	const onPickGeo = (rec) => {
		if(!rec){ return; }
		const gpsLat = rec.gpsLat !== undefined ? rec.gpsLat : rec.lat;
		const gpsLon = rec.gpsLng !== undefined ? rec.gpsLng : rec.lng;
		const manual = rec.zone !== undefined && rec.zone !== null && rec.zone !== '';
		const auto = manual ? null : resolveGeoZone({ gpsLat, gpsLng: gpsLon }, cfg.startDate || null);
		onCfgChange({
			...cfg,
			gpsLat,
			gpsLon,
			pos: rec.name !== undefined ? `${rec.name || ''}` : cfg.pos,
			zone: manual ? rec.zone : (auto || cfg.zone),
			zoneAuto: !manual && !!auto,
		});
	};
	// 时间段预设(与九家工作台同一组):「今日」按搜索地点的时区取
	const applyPreset = (days) => {
		const { today } = zeriNow(cfg.zone || '+08:00');
		const end = civilDateStrOfJdn(civilJdnOfDateStr(today) + days - 1);   // 民用日历加天(不交给 JS Date)
		onCfgChange({ ...cfg, startDate: today, startTime: '00:00', endDate: end, endTime: '23:59' });
	};
	// 「开始搜索」前在编辑页就能看出的问题:按钮禁用并写明原因
	const runProblem = tree.children.length ? (rangeProblem(cfg, false) || treeRunProblem(tree, CONDITION_TYPES, emptyNumberFieldError)) : '';
	const typeGroups = tianxingTypeGroups(CONDITION_TYPES);


	const editView = (
		<div style={{ display: 'grid', gridTemplateColumns: '560px minmax(0, 1fr)', gap: 12, height: VIEW_HEIGHT }}>
			{/* 左列(用户规格:时间段·地点·盘面居左上角;动作排+开始搜索同一行) */}
			<div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, border: '1px solid var(--horosa-border)', borderRadius: 8 }}>
				<div className="horosa-zeri-wb-top" style={ZERI_WB_TOP_STYLE}>
					<div style={{ fontWeight: 600, marginBottom: 8 }}>时间段·地点·盘面</div>
					<div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
						<IsoDateTimeField date={cfg.startDate} time={cfg.startTime}
							onChange={(v) => onCfgChange({ ...cfg, startDate: v.date, startTime: v.time })} />
						<span style={{ color: 'var(--horosa-text-secondary)' }}>→</span>
						<IsoDateTimeField date={cfg.endDate} time={cfg.endTime}
							onChange={(v) => onCfgChange({ ...cfg, endDate: v.date, endTime: v.time })} />
						<span style={{ display: 'inline-flex', gap: 6, marginLeft: 'auto', whiteSpace: 'nowrap' }}>
							{DEFAULT_VOCAB.presets.map(([label, days]) => (
								<XQButton key={label} size="small" onClick={() => applyPreset(days)}>{label}</XQButton>
							))}
						</span>
					</div>
					<div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
						<GeoCoordModal lat={cfg.gpsLat} lng={cfg.gpsLon} date={cfg.startDate || undefined} onOk={onPickGeo}>
							<XQButton size="small">
								{cfg.pos ? `📍 ${cfg.pos}` : (cfg.gpsLat !== undefined ? `📍 ${formatGpsDms(cfg.gpsLon, cfg.gpsLat)}` : '选择地点…')}
							</XQButton>
						</GeoCoordModal>
						<span style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)' }}>时区 {cfg.zone ? (formatZoneLabel(cfg.zone) || cfg.zone) : '—'}</span>
						<span style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)' }}>黄道</span>
						<XQSelect size="small" style={{ minWidth: 118 }} value={zodiacValue} dropdownMatchSelectWidth={false} getPopupContainer={popupInModal} aria-label="黄道"
							onChange={(v) => {
								const p = AstroConst.parseZodiacSelectValue(v);
								onCfgChange({ ...cfg, zodiacal: p.zodiacal, siderealAyanamsa: p.siderealAyanamsa });
							}}>
							{AstroConst.groupOptions(AstroConst.buildZodiacOptions()).map((grp) => (
								<OptGroup label={grp.group} key={grp.group}>
									{grp.items.map((item) => (<Option value={item.value} key={item.value}>{item.label}</Option>))}
								</OptGroup>
							))}
						</XQSelect>
						<span style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)' }}>宫制</span>
						<XQSelect size="small" style={{ minWidth: 108 }} value={Number(cfg.hsys || 0)} dropdownMatchSelectWidth={false} getPopupContainer={popupInModal} aria-label="宫制"
							onChange={(v) => onCfgChange({ ...cfg, hsys: Number(v) })}>
							{getHousesOption(true)}
						</XQSelect>
					</div>
					{dstNote ? <div className="horosa-zeri-dst-note" style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-sev-medium)', marginTop: 8 }}>{dstNote}</div> : null}
				</div>
				<div style={{ padding: '8px 10px', fontWeight: 600, borderBottom: '1px solid var(--horosa-border)' }}>构造征象</div>
				<div className="horosa-zeri-wb-cond" style={ZERI_WB_COND_BODY_STYLE}>
					<div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
						<span style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)' }}>征象类型</span>
						<XQSelect size="small" style={{ minWidth: 140 }} value={draftType} aria-label="征象类型"
							onChange={(v) => resetDraft(v)} dropdownMatchSelectWidth={false} getPopupContainer={popupInModal}>
							{typeGroups.map(([label, keys]) => (
								<OptGroup label={label} key={label}>
									{keys.map((key) => (<Option key={key} value={key}>{CONDITION_TYPES[key].label}</Option>))}
								</OptGroup>
							))}
						</XQSelect>
						<XQCheckItem compact checked={draftNegate} onClick={() => setDraftNegate(!draftNegate)}
							style={{ width: 'auto', display: 'inline-grid', minHeight: 26 }}>
							取反(NOT)
						</XQCheckItem>
					</div>
					<ConditionParamsForm type={draftType} params={draftParams} onChange={setDraftParams} />
					<div style={{
						marginTop: 12, padding: '8px 10px', borderRadius: 8,
						border: '1px dashed rgba(var(--horosa-gold-rgb), .5)', background: 'rgba(var(--horosa-gold-rgb), .05)',
						display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap',
					}}>
						{draftNegate ? <span style={{ color: 'var(--horosa-danger)', fontWeight: 700 }}>非</span> : null}
						{conditionSummary(draftLeaf).map((sg, i) => (
							<span key={i} title={sg.title || undefined}
								style={sg.glyph ? { fontFamily: AstroConst.AstroFont, fontSize: 17 } : { fontSize: 'var(--horosa-fs-small)' }}>
								{sg.text}
							</span>
						))}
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
					<XQPopconfirm title={`清空全部 ${tree.children.length} 条征象?清空后可点「撤销清空」恢复。`} okText="清空" okButtonProps={{ danger: true }} cancelText="取消"
						disabled={!tree.children.length} onConfirm={doClearAll}>
						<XQButton size="small" disabled={!tree.children.length}>清空全部</XQButton>
					</XQPopconfirm>
					<XQButton size="small" type="primary" onClick={() => { setView('result'); onRun(); }} disabled={scanning || !tree.children.length || !!runProblem}
						title={runProblem || undefined}>
						开始搜索
					</XQButton>
					{runProblem ? <div className="horosa-zeri-run-problem" role="status" style={{ flexBasis: '100%', color: 'var(--horosa-danger)', fontSize: 'var(--horosa-fs-small)' }}>{runProblem}</div> : null}
				</div>
			</div>
			{/* 右列(时间段·地点·盘面已移左上角,右列全留给已选列表+方案排) */}
			<div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, gap: 10 }}>
				<div style={{ flex: 1, minHeight: 0, border: '1px solid var(--horosa-border)', borderRadius: 8, display: 'flex', flexDirection: 'column' }}>
					<div style={{ padding: '8px 10px', fontWeight: 600, borderBottom: '1px solid var(--horosa-border)', display: 'flex', alignItems: 'center', gap: 8 }}>
						已选征象
						<span style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)', fontWeight: 400 }}>点击行选中→左下「连接门·取反」直接改;行首徽标=与上方结果的连接门</span>
					</div>
					{/* 点列表空白处 = 取消选中(鼠标便利,不是一项操作:不进 Tab 序) */}
					<div style={{ flex: 1, overflowY: 'auto', padding: 10 }} role="presentation" onClick={() => setSelectedPath(null)}>
						{renderNode(tree)}
					</div>
					<div style={{ padding: '6px 10px', borderTop: '1px solid var(--horosa-border)', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
						<ZeriSchemeBar store={tianxingSchemeStore} tree={tree} schemeConfig={() => cfg} onApply={applyScheme}
							summarize={summarizeTree} describe={describeScheme} actionLabel="计算"
							onOpenManager={() => setView('schemes')}
							nameStyle={{ flex: '1 1 7em', minWidth: '7em', maxWidth: 160 }}
							trailing={scanErr ? <span style={{ color: 'var(--horosa-danger)', fontSize: 'var(--horosa-fs-small)', marginLeft: 8 }}>{scanErr}</span> : null} />
					</div>
				</div>
			</div>
		</div>
	);

	// 结果表排序 / 导出 / 当前盘行(与九家工作台同)
	const durText = (row) => (row.durationMin >= 90 ? `${(row.durationMin / 60).toFixed(1)}小时` : `${Math.round(row.durationMin)}分`);
	const indexed = (results || []).map((row, i) => ({ row, i }));
	if(sort.key === 'duration'){
		indexed.sort((a, b) => sort.dir * ((Number(a.row.durationMin) || 0) - (Number(b.row.durationMin) || 0)) || a.i - b.i);
	}else if(sort.dir < 0){
		indexed.reverse();
	}
	const sortHeader = (key, label, style) => {
		const active = sort.key === key;
		return (
			<span style={style}>
				<button type="button" className={`horosa-zeri-sort${active ? ' is-active' : ''}`} title={`按${label}排序${active ? '(再点反向)' : ''}`}
					aria-label={`按${label}排序${active ? `,当前${sort.dir > 0 ? '升序' : '降序'},再点改${sort.dir > 0 ? '降序' : '升序'}` : ''}`}
					onClick={() => setSort(active ? { key, dir: -sort.dir } : { key, dir: 1 })}>{label}{active ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}</button>
			</span>
		);
	};
	const exportCsv = () => {
		const rows = (results || []).map((row, i) => [i + 1, row.start, row.end, Math.round(Number(row.durationMin) || 0)]);
		const mark = cancelled ? '(部分结果)' : (truncated ? '(达上限截断)' : '');
		downloadText(toCsv(['序号', '开始', '结束', '时长(分钟)'], rows), `天星择日结果${mark}_${dateStrOf(new Date())}.csv`, 'text/csv;charset=utf-8');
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
				<span style={{ fontWeight: 600 }}>搜索结果</span>
				{scanning ? (
					<span role="status" style={{ fontSize: 'var(--horosa-fs-small)', opacity: 0.75 }}>{progress ? scanProgressText(progress) : '扫描中…'}</span>
				) : null}
				{scanning ? <XQButton size="small" onClick={onCancelScan}>取消</XQButton> : null}
				<span style={{ flex: 1 }} />
				{!scanning && results && cancelled ? (
					<span className="horosa-zeri-cancelled" style={{ fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-sev-medium)' }}>
						已取消{cancelledAt ? ` · 只扫到 ${cancelledAt}` : ''}:{results.length ? `以下 ${results.length} 个区间只是部分结果` : '此前没有命中'};点击行以区间起始时刻起盘
					</span>
				) : null}
				{!scanning && results && !cancelled ? (
					<span style={{ fontSize: 'var(--horosa-fs-small)', opacity: 0.7 }}>
						共 {results.length} 个区间{truncated ? '(已达上限截断,请缩小时间段)' : ''};点击行以区间起始时刻起盘
					</span>
				) : null}
				{!scanning && results && results.length ? <XQButton size="small" onClick={exportCsv} title="把结果表存成 CSV(表格软件可打开)">导出 CSV</XQButton> : null}
			</div>
			{!scanning && scanErr ? <div role="alert" style={{ color: 'var(--horosa-danger)', fontSize: 'var(--horosa-fs-small)', marginBottom: 8 }}>{scanErr}</div> : null}
			{resultsStale ? (
				<div style={{ color: 'var(--horosa-sev-medium)', background: 'rgba(var(--horosa-gold-rgb), .12)', border: '1px solid rgba(var(--horosa-gold-rgb), .4)', borderRadius: 6, fontSize: 'var(--horosa-fs-small)', padding: '5px 10px', marginBottom: 8 }}>
					⚠ 征象条件已被修改:下方结果与详情对应「上一次搜索」的条件——请重新点「开始搜索」。
				</div>
			) : null}
			<div style={{ flex: 1, minHeight: 0, overflowY: 'auto', border: '1px solid var(--horosa-border)', borderRadius: 8 }}>
				<div style={{ display: 'flex', fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-text-secondary)', padding: '8px 12px', gap: 10, borderBottom: '1px solid var(--horosa-border)', position: 'sticky', top: 0, background: 'var(--horosa-astro-panel, #fff)', zIndex: 1 }}>
					<span style={{ width: 36 }}>#</span>
					{sortHeader('start', '开始(点击=起始时刻起盘)', { flex: 1 })}
					<span style={{ flex: 1 }}>结束(点击=结束时刻起盘)</span>
					{sortHeader('duration', '时长', { width: 76, textAlign: 'right' })}
					<span style={{ width: 64, textAlign: 'center' }}>详情</span>
					<span style={{ width: 52 }}>盘</span>{/* 行内只有「盘」一列,表头等宽占位;曾多一列「概览」空占位把两 flex 列压窄、表头与行错位 */}
				</div>
				{(!results || !results.length) && !scanning ? (
					<div style={{ padding: 24, color: 'var(--horosa-text-secondary)' }}>{results ? (cancelled ? '已取消,取消之前没有命中。' : '时间段内无满足全部条件的时刻。') : '尚未搜索。'}</div>
				) : null}
				{indexed.map(({ row, i }) => {
					// 缓存键带搜索代际:重新搜索后旧判读绝不复用(真机实抓旧树判读串行)
					const ck = `${scanEpoch || 0}:${i}`;
					const ex = explainMap[ck] || {};
					const isCurrent = !!(picked && picked.epoch === (scanEpoch || 0) && picked.i === i);
					return (
						<div key={i} className={isCurrent ? 'horosa-zeri-row-current' : undefined} aria-current={isCurrent ? 'true' : undefined} style={{ borderBottom: '1px dashed var(--horosa-border)' }}>
							<div style={{ display: 'flex', gap: 10, padding: '9px 12px', alignItems: 'center' }}>
								<span style={{ width: 36, textAlign: 'right', color: 'var(--horosa-text-secondary)', fontSize: 'var(--horosa-fs-small)' }}>{i + 1}</span>
								<span style={{ flex: 1, fontSize: 'var(--horosa-fs-body)', cursor: 'pointer' }} title="以区间起始时刻起盘"
									{...pressable(() => pickRow(row, i, 'start'))}>
									{row.start}
									{isCurrent && picked.which !== 'end' ? <span className="horosa-zeri-row-current-tag">当前盘</span> : null}
								</span>
								<span style={{ flex: 1, fontSize: 'var(--horosa-fs-body)', cursor: 'pointer' }} title="以区间结束时刻起盘"
									{...pressable(() => pickRow(row, i, 'end'))}>
									{row.end}
									{isCurrent && picked.which === 'end' ? <span className="horosa-zeri-row-current-tag">当前盘</span> : null}
								</span>
								<span style={{ width: 76, textAlign: 'right', fontSize: 'var(--horosa-fs-body)' }}>{durText(row)}</span>
								<span style={{ width: 64, textAlign: 'center' }}>
									<XQButton size="small" aria-expanded={expandKey === ck} onClick={() => {
										if(expandKey === ck){ setExpandKey(null); return; }
										setExpandKey(ck);
										if(!explainMap[ck] && typeof onExplain === 'function'){
											setExplainMap((mp) => ({ ...mp, [ck]: { loading: true } }));
											Promise.resolve().then(() => onExplain(row)).then((rsp) => {
												const tree0 = rsp && rsp.tree;
												setExplainMap((mp) => ({ ...mp, [ck]: tree0 ? { tree: tree0 } : { err: explainErrText(rsp && rsp.err) } }));
											}).catch((e) => {
												setExplainMap((mp) => ({ ...mp, [ck]: { err: (e && e.message) || '判读失败' } }));
											});
										}
									}}>{expandKey === ck ? '收起' : '详情'}<XQToggleCaret open={expandKey === ck} /></XQButton>
								</span>
								<span style={{ width: 52, textAlign: 'center' }}>
									<XQButton size="small" onClick={() => setPreviewRow(row)}>盘</XQButton>
								</span>
							</div>
							{expandKey === ck ? (
								<div style={{ padding: '4px 12px 10px 58px', background: 'rgba(var(--horosa-gold-rgb), .04)' }}>
									<div style={{ fontSize: 'var(--horosa-fs-caption)', color: 'var(--horosa-text-secondary)', marginBottom: 4 }}>
										以区间起始时刻逐条判读(设定 vs 实际;判定与扫描引擎同源)
									</div>
									{ex.loading ? <div style={{ fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-text-secondary)' }}>判读中…</div> : null}
									{ex.err ? <div style={{ fontSize: 'var(--horosa-fs-small)', color: 'var(--horosa-danger)' }}>{ex.err}</div> : null}
									{ex.tree
										? renderExplainNode(ex.tree, collectUiLeaves(frozenTree || tree, []), { i: 0 }, 0)   /* 冻结树配冻结判读(九家同律;活树增删后按序配对会错位) */
										: null}
								</div>
							) : null}
						</div>
					);
				})}
			</div>
		</div>
	);

	const schemesView = (
		<ZeriSchemeManager store={tianxingSchemeStore} exportBaseName="天星择日" height={VIEW_HEIGHT}
			onApply={(rec, how) => { applyScheme(rec, how); setView('edit'); }}
			describe={describeScheme} summarize={summarizeTree} actionLabel="计算" allLabel="连时间地点载入"
			onBack={() => setView('edit')} />
	);

	return (
		<Modal
			title={(
				// 警示驻标题栏(与九家工作台同一句;此前天星没有)
				<div style={{ display: 'flex', alignItems: 'center', gap: 14, paddingRight: 34 }}>
					<span style={{ flexShrink: 0 }}>天星择日·征象搜索</span>
					<span style={{ flex: 1, minWidth: 0, fontSize: 'var(--horosa-fs-caption)', fontWeight: 400, color: 'var(--horosa-sev-medium)', lineHeight: 1.35, whiteSpace: 'normal' }}>
						⚠ 结果为星盘征象的机械筛选,仅供术数研习参考;不构成任何现实决策依据,勿迷信滥用——据此行事,后果自负。
					</span>
				</div>
			)}
			open={open}
			wrapClassName="horosa-zeri-workbench-modal"	/* X 近白(暗底 antd 默认近黑隐形——九工作台同修,天星曾漏) */
			getContainer={false}	/* 原地渲染:冻结页 body portal Modal 关不掉(九工作台同修) */
			maskClosable={false}	/* 点遮罩不关:下拉 / 浮窗贴边时一下点偏就把整个工作台连同未保存的条件关掉(九工作台同修,天星曾漏) */
			onCancel={onClose}
			footer={null}
			width={1400}
			centered
			destroyOnClose={false}
		>
			{view === 'result' ? resultView : (view === 'schemes' ? schemesView : editView)}
			{open && previewRow && typeof onPreviewParams === 'function' ? (
				<MiniChartPopup
					params={onPreviewParams(previewRow, 'start')}
					title={previewRow.start}
					display={previewDisplay}
					onClose={() => setPreviewRow(null)} />
			) : null}
		</Modal>
	);
}
