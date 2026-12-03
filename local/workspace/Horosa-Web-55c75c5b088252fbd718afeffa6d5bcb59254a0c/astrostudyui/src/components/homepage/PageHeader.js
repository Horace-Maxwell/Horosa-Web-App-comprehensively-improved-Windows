import React from 'react';
import { newChartSeedValue, recordNewChartSeeds, subscribeNewChartSeeds } from '../../utils/newChartSeeds';
import { Avatar, message, Tooltip } from 'antd';
import blogo from '../../assets/blogo.jpg';
import appIcon from '../../assets/appicon.png';
import {
	getAppearanceLabel,
	getNextAppearanceMode,
	normalizeAppearanceMode,
	LIGHT_FLAVOR_CLASSIC,
	LIGHT_FLAVOR_PAPER,
	applyLightFlavorToDocument,
	currentLightFlavor,
	LIGHT_FLAVOR_APPLIED_EVENT,
	getLightFlavorLabel,
	getStoredLightFlavor,
} from '../../utils/appearance';
import { isDesktopBridgeAvailable as hasUpdateBridge, appVersionLocal } from '../../utils/aiAnalysisDesktop';
import { makeLazyBoundary } from '../../utils/lazyBoundary';
import {
	XQButton,
	XQIconButton,
	XQModal,
	XQSegmented,
	XQSettingGroup,
	XQSettingRow,
	XQToolbar, XQInputNumber, XQDropdown } from '../xq-ui';
import XQIcon from '../xq-icons';
import { SCRIPT_HANT, SCRIPT_APPLIED_EVENT, currentScriptMode, setScriptMode } from '../../utils/scriptMode';
import { normalizeDayBoundary, DAY_BOUNDARY_AFTER23, DAY_BOUNDARY_AFTER24, normalizeLateZiHourMode, LATE_ZI_HOUR_NEXT_DAY, LATE_ZI_HOUR_TODAY, announceDayBoundaryChange, announceLateZiHourChange } from '../../utils/dayBoundary';
import { normalizeZeriSnapshotMaxRows, normalizeZeriSnapshotExplainRows, ZERI_SNAPSHOT_MAX_ROWS_MIN, ZERI_SNAPSHOT_MAX_ROWS_MAX, ZERI_SNAPSHOT_EXPLAIN_ROWS_MIN, ZERI_SNAPSHOT_EXPLAIN_ROWS_MAX } from '../../utils/zeriSnapshotPrefs';
import { openExternalUrl, hasTauriInvoke, invokeDesktopCommand } from '../../utils/aiAnalysisDesktop';
import styles from './PageHeader.less';
import { attachHeaderDensity } from '../../utils/headerDensity';
import { HOROSA_OFFICIAL_REPO, HOROSA_LEGAL_URL, HOROSA_RELEASES_URL } from '../../utils/horosaLinks';   // 外链单源
import { createDeferredResizeObserver } from '../../utils/deferredResizeObserver';
import { focusIsLost, focusSoft } from '../../utils/focusReturn';
import { getLayoutViewportWidth } from '../../utils/shellZoom';

// 操作手册正文懒加载:手册注册表连带全部技法手册,打开弹窗才拉(不进首屏)
// 加载态占住手册成品的高度(HelpBook 缺省 72% 布局视口)+ 骨架:此前先出一个 190px 的「加载中」小框,分包到了再跳到全高
const helpLoadingFallback = (
	<div className="horosa-help-book is-loading" style={{ height: 'calc(72 * var(--horosa-lvh, 1vh))' }} aria-busy="true" aria-label="操作手册载入中">
		<div className="horosa-help-book-nav horosa-help-skel-nav">
			{[0, 1, 2, 3, 4, 5, 6, 7].map((i)=><div key={i} className="horosa-help-skel-line" style={{ width: `${68 - (i % 3) * 14}%` }} />)}
		</div>
		<div className="horosa-help-skel-main">
			<div className="horosa-help-skel-line is-title" />
			{[0, 1, 2, 3, 4, 5].map((i)=><div key={i} className="horosa-help-skel-line" style={{ width: `${96 - (i % 4) * 9}%` }} />)}
		</div>
	</div>
);
const TechniqueHelpModalBody = makeLazyBoundary(()=>import(/* webpackChunkName: "technique-help" */ '../help/TechniqueHelpModalBody'), { label: '操作手册', fallback: helpLoadingFallback });
// AI导出设置弹窗与 AI导出本体都按需载入:utils/aiExport 连带各技法快照构造(数百 KB),首帧用不到(首屏字节预算 ⑥ / 首屏静态图合同)
const AIExportSettingsModal = makeLazyBoundary(()=>import(/* webpackChunkName: "ai-export-settings" */ './AIExportSettingsModal'), { label: 'AI导出设置', silent: true });
const preloadHelpBody = ()=>{ try{ const p = TechniqueHelpModalBody.preload(); if(p && p.catch){ p.catch(()=>{}); } }catch(e){ /* 预热失败静默:点开时走正常路径 */ } };
// 指到「设置」就预取「AI导出设置」弹窗件(菜单里点它时通常已就绪);预取失败静默,点开时由 openAIExportSettings 明说
const preloadAIExportSettings = ()=>{ try{ const p = AIExportSettingsModal.preload(); if(p && p.catch){ p.catch(()=>{}); } }catch(e){ /* 同上 */ } };

// 帮助弹窗宽:最多 1200,不超过布局视口的 92%(手册左栏菜单 + 右栏正文要并排放下)
function helpModalWidth(){
	if(typeof window === 'undefined'){ return 1100; }
	return Math.min(1200, Math.round((getLayoutViewportWidth() || 1024) * 0.92));
}

function openHorosaLink(url){
	// 「关于」里的链接只开官方渠道(官方仓库下的法律文档 / 发布页),与对话框里「请仅从官方渠道下载」同一口径
	// 只开官方仓库本身或其下的页面(单纯前缀判断会放过同前缀的别的仓库名)
	const u = String(url || '');
	if(!u || !(u === HOROSA_OFFICIAL_REPO || u.indexOf(`${HOROSA_OFFICIAL_REPO}/`) === 0 || u.indexOf(`${HOROSA_OFFICIAL_REPO}#`) === 0)){ return; }
	// 桌面 webview 无新窗口处理,window.open 被吞 → 点了无反应;走壳 open_external_url_command(数据库页同款)。
	// 壳命令失败 / 网页端的 window.open 回落都在 openExternalUrl 里,它从不 reject。
	openExternalUrl(url);
}

const PAGE_LABELS = {
	astrochart: '占星',
	direction: '星运',
	bazi: '八字',
	ziwei: '紫微',
	guolao: '七政',
	indiachart: '印占',
	auxchart: '辅盘',
	relativechart: '合盘',
	shusuan: '数算',
	yanqin: '演禽',
	mingother: '其他',
	sanshiunited: '三式',
	liureng: '六壬',
	dunjia: '遁甲',
	guazhan: '六爻',
	taiyi: '太乙',
	jieqichart: '分至',
	fengshui: '风水',
	tarot: '塔罗',   // 塔罗升一级导航后漏登 → 页头曾显示「导航」、帮助标题「导航 · 操作手册」
	cnyibu: '其他',
	aianalysis: 'AI分析',
	calendar: '黄历',
	cntradition: '辅助',
	// 2026-07-16 补缺:以下五键此前漏登 → 页头模块名 fallback 显示「导航」(与 navigationPages 对齐)
	astrochart3D: '3D星盘',
	planetarium: '天文馆',
	xuanshi: '玄学史',
	astrodata: '数据库',
	zeri: '择日',
	dianji: '典籍',
	verify: '验证',
};

function PageHeader(props){
	const [aiSettingVisible, setAiSettingVisible] = React.useState(false);
	const [globalSettingVisible, setGlobalSettingVisible] = React.useState(false);
	const [astroHelpVisible, setAstroHelpVisible] = React.useState(false);
	// 页头随可用宽逐级收紧(utils/headerDensity:先收命令字,再收品牌字与「新命盘」字,最后收紧间距)
	const headerBoxRef = React.useRef(null);
	const [headerDensity, setHeaderDensity] = React.useState(0);
	React.useEffect(()=>attachHeaderDensity(headerBoxRef.current, setHeaderDensity, createDeferredResizeObserver), []);
	// 关弹窗的收起动画期间正文还要在(否则弹窗先缩成只剩标题与底栏);动画结束 afterClose 才卸,下次打开重新停在当前技法
	const [astroHelpMounted, setAstroHelpMounted] = React.useState(false);
	React.useEffect(()=>{ if(astroHelpVisible){ setAstroHelpMounted(true); } }, [astroHelpVisible]);
	const [aboutVisible, setAboutVisible] = React.useState(false);
	const [aboutVersion, setAboutVersion] = React.useState('');
	const [aiSettingMounted, setAiSettingMounted] = React.useState(false);   // 弹窗件第一次打开时才载入
	const [aiSettingOpenSeq, setAiSettingOpenSeq] = React.useState(0);

	function changeAppearanceMode(mode){
		if(props.dispatch){
			props.dispatch({
				type: 'app/save',
				payload:{
					appearanceMode: normalizeAppearanceMode(mode),
				},
			});		
		}
	}

	function cycleAppearanceMode(){
		changeAppearanceMode(getNextAppearanceMode(props.appearanceMode));
	}

	// 亮色配色档(古典宣纸 ↔ 经典白色):纯 CSS 变量层切换,localStorage 记忆;仅亮色下显示按钮。
	const [lightFlavor, setLightFlavor] = React.useState(()=>getStoredLightFlavor());
	// 全局「时间算法」缺省 = 新盘种子 timeAlg(紫微页亲手改也写同一仓;八字左栏的覆盖层复位到它)
	const [defaultTimeAlg, setDefaultTimeAlg] = React.useState(()=>newChartSeedValue('timeAlg'));
	React.useEffect(()=>subscribeNewChartSeeds(()=>setDefaultTimeAlg(newChartSeedValue('timeAlg'))), []);
	function changeDefaultTimeAlg(value){
		const v = Number(value);
		recordNewChartSeeds({ timeAlg: [0, 1, 2, 3].indexOf(v) >= 0 ? v : 0 });
		setDefaultTimeAlg(newChartSeedValue('timeAlg'));
	}
	// 界面简繁(显示层,见 utils/scriptMode.js):菜单文字只随「页面实际所处的档」(开机回放 / 加载失败 / 别的窗口改了都会广播)
	const [scriptMode, setScriptModeState] = React.useState(()=>currentScriptMode());
	React.useEffect(()=>{
		const onApplied = (e)=>setScriptModeState((e && e.detail && e.detail.mode) || currentScriptMode());
		window.addEventListener(SCRIPT_APPLIED_EVENT, onApplied);
		setScriptModeState(currentScriptMode());
		return ()=>window.removeEventListener(SCRIPT_APPLIED_EVENT, onApplied);
	}, []);
	function toggleScript(){
		const want = currentScriptMode() === SCRIPT_HANT ? 'hans' : SCRIPT_HANT;
		setScriptMode(want).then(({ mode: actual, persisted })=>{
			setScriptModeState(actual);
			if(actual !== want){ message.error('繁体字库加载失败,界面保持简体'); }
			else if(!persisted){ message.warning('设置没能保存(本机存储写不进去),重启后会恢复原样'); }
		});
	}
	// 下一档按页面上实际生效的那档算(组件 state 可能是旧的:别的窗口改过 / 恢复备份后还没刷新)
	React.useEffect(()=>{
		const onApplied = (e)=>setLightFlavor((e && e.detail && e.detail.flavor) || currentLightFlavor());
		window.addEventListener(LIGHT_FLAVOR_APPLIED_EVENT, onApplied);
		return ()=>window.removeEventListener(LIGHT_FLAVOR_APPLIED_EVENT, onApplied);
	}, []);
	function cycleLightFlavor(){
		const next = currentLightFlavor() === LIGHT_FLAVOR_CLASSIC ? LIGHT_FLAVOR_PAPER : LIGHT_FLAVOR_CLASSIC;
		setLightFlavor(next);
		if(!applyLightFlavorToDocument(next)){
			message.warning('浅色配色没能保存（本机存储写不进），这次照常生效，重启后会回到原来那档');
		}
	}

	function changeDayBoundary(value){
		const normalized = normalizeDayBoundary(value);
		if(props.dispatch){
			props.dispatch({
				type: 'app/save',
				payload: { dayBoundary: normalized },
			});
		}
		// 即时同步: 广播事件,让各技法立即更新自己的 after23NewDay(派发单源,与 AI 设置工具 / 跨窗口跟随同一通道)
		announceDayBoundaryChange(normalized);
	}

	// 择日 AI 快照命中清单:上限 / 附判读树行数(app 仓 → globalSetup 持久化;builder 直读同键)。
	function changeZeriSnapshotPref(key, value){
		if(!props.dispatch){ return; }
		const normalized = key === 'zeriSnapshotMaxRows' ? normalizeZeriSnapshotMaxRows(value) : normalizeZeriSnapshotExplainRows(value);
		props.dispatch({ type: 'app/save', payload: { [key]: normalized } });
	}

	function changeLateZiHourMode(value){
		const normalized = normalizeLateZiHourMode(value);
		if(props.dispatch){
			props.dispatch({
				type: 'app/save',
				payload: { lateZiHourMode: normalized },
			});
		}
		announceLateZiHourChange(normalized);
	}

    function openDrawer(key){
		if(props.dispatch){
			props.dispatch({
				type: 'astro/openDrawer',
				payload:{ 
					key: key,
				},
			});		
		}
	}
	
	// 「新命盘」= 起此刻的空白新盘(会覆盖当前输入,这是它的语义)。
	function newChart(){
		if(props.dispatch){
			props.dispatch({
				type: 'astro/nowChart',
				payload:{ },
			});		
		}
	}

	// 「重算当前」= 用已录生辰重排。此前它与「新命盘」共用同一 handler,
	// 于是这个菜单项实际把生辰清成当下,名实相反。
	function recalcChart(){
		if(props.dispatch){
			props.dispatch({ type: 'astro/recalcChart' });
		}
	}

	// 选完导出项菜单收起:焦点回「AI导出」按钮(APG 菜单按钮:执行菜单项后焦点回到菜单按钮),不停在已收起的菜单项上丢到 body。
	// 挪焦点放到下一拍(下拉已收起;下拉还开着时挪焦点会把它的开合弄反);导出本身照旧当拍就做
	function onAIExportMenuClick(info){
		setTimeout(()=>{ if(focusIsLost('.ant-dropdown-hidden')){ focusTrigger(aiExportBtnRef.current); } }, 0);
		onAIExportClick(info);
	}
	async function onAIExportClick({key}){
		try{
			const { runAIExport } = await import('../../utils/aiExport');
			const ret = await runAIExport(key);
			if(ret && ret.ok){
				message.success(ret.message);
			}else{
				message.error(ret && ret.message ? ret.message : 'AI导出失败，请重试。');
			}
		}catch(e){
			const msg = e && e.message ? e.message : 'AI导出异常';
			message.error(msg);
		}
	}

	// 从「设置」下拉打开的弹窗(AI导出设置 / 全局设置 / 关于):弹窗记下的触发元素是下拉里的菜单项,关掉时菜单已收起、
	// 焦点还不回去,落到 body(下一次 Tab 从页头第一个按钮重来)。关完(afterClose)把焦点交回「设置」按钮 ——
	// 只在焦点确实丢了时才交,不抢用户已经点到别处的焦点(WCAG 2.2 SC 2.4.3;APG 对话框:关闭时焦点回到打开它的控件)
	const settingsBtnRef = React.useRef(null);
	// 焦点丢了 = 在 body 上、停在已看不见的元素上(已收起的菜单项 —— WebKit 随后会把它丢到 body),
	// 或停在正在收起的「设置」族弹窗里(afterClose 时弹窗内容还没 display:none)。只认这一族弹窗壳:
	// 收起的同时别处又弹出的确认框里的焦点不算丢,不把它抢回遮罩后面
	const SETTINGS_RETURN_WRAP = 'horosa-settings-return-wrap';
	function refocusSettingsButton(){
		const b = settingsBtnRef.current;
		if(b && focusIsLost(`.${SETTINGS_RETURN_WRAP}, .ant-dropdown-hidden`)){ focusSoft(b); }
	}
	// 从下拉菜单打开弹窗 / 抽屉之前,先把焦点放回下拉的触发按钮:弹窗 / 抽屉记下的「打开它的控件」就是这个按钮,关掉时自己交回
	// (此前记下的是菜单项 —— 菜单收起后看不见,聚焦失败,焦点落到 body)。鼠标点选时程序聚焦不显示焦点环(:focus-visible)。
	// 触发按钮一律按 ref 拿,不按读屏名查(界面切繁体后读屏名就地改写,按简体字查就查不到)
	function focusTrigger(el){ focusSoft(el); }
	const newChartMoreRef = React.useRef(null);
	const [accountMenuOpen, setAccountMenuOpen] = React.useState(false);
	// 焦点进不进菜单看是怎么打开的:键盘(回车 / 空格)打开的进菜单;指针悬停展开的不动焦点 —— 否则在输入框里打字时鼠标路过账户名,
	// 焦点就被拉进菜单、字打不进去,菜单收起后焦点还会停在已收起的菜单上
	const [accountKbOpen, setAccountKbOpen] = React.useState(false);
	function onAccountOpenChange(v){
		setAccountMenuOpen(!!v);
		if(!v){ setAccountKbOpen(false); }
	}
	function onAccountKeyDown(e){
		if(e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar'){
			e.preventDefault();
			const next = !accountMenuOpen;
			setAccountKbOpen(next);
			setAccountMenuOpen(next);
		}
	}
	// 受控开合:选了菜单项要自己收起(受控时 antd 不替我们收);打开抽屉放到下一拍、先把焦点放回账户钮(同「设置」下拉)
	function onAccountMenuClick(info){
		onAccountOpenChange(false);
		setTimeout(()=>{ focusTrigger(accountRef.current); if(typeof props.onMenuClick === 'function'){ props.onMenuClick(info); } }, 0);
	}
	const aiExportBtnRef = React.useRef(null);
	const accountRef = React.useRef(null);

	// 打开 AI导出设置:弹窗件(AIExportSettingsModal)每次打开自己按当前设置与所在技法初始化;页头只管开与第几次开
	function openAIExportSettings(){
		setAiSettingMounted(true);
		setAiSettingOpenSeq((n)=>n + 1);
		setAiSettingVisible(true);
		// 弹窗件是按需载入的静默件(载不下来只记控制台):载不下来就收回「开着」并明说,不留点了没反应的菜单项,
		// 也免得后台重试成功后弹窗过一阵突然弹出
		let p = null;
		try{ p = AIExportSettingsModal.preload(); }catch(e){ p = Promise.reject(e); }
		if(p && p.catch){
			p.catch(()=>{
				setAiSettingVisible(false);
				message.error('「AI导出设置」没能载入,请稍后再点一次;一直打不开就重启星阙');
			});
		}
	}

	// 此前判 window.horosaDesktop.exportDiagnostics(全仓无定义)→ 菜单项永不出现;改判壳 invoke 可用(与存储健康弹窗同一命令)。
	function hasDesktopBridge(){
		return hasTauriInvoke();
	}

	async function onExportDiagnosticsClick(){
		if(!hasDesktopBridge()){
			message.warning('当前不是桌面 App 环境，无法导出诊断报告。');
			return;
		}
		// 壳命令 export_diagnostics_bundle(存储健康弹窗同款;由壳自行收集日志/环境,不再前端自拼含 AI 快照原文的载荷)。
		try{
			const path = await invokeDesktopCommand('export_diagnostics_bundle', {});
			message.success(path ? `诊断报告已导出：${path}` : '诊断报告导出成功');
		}catch(e){
			message.error('诊断报告导出失败');
		}
	}

	function menuLabel(icon, text){
		return (
			<div className={styles.userMenuItem}>
				<XQIcon name={icon} />
				<span>{text}</span>
			</div>
		);
	}
	
	let pubmenu = [{
		key: 'chartlist',
		label: menuLabel('astro', '管理命盘')
	},{
		key: 'caselist',
		label: menuLabel('note', '管理事盘')
	},{
		// 分布入口从不可达的登录态菜单移到公共菜单(数据源已改本机命盘库)
		key: 'chartsgps',
		label: menuLabel('locastro', '命盘分布')
	},{
		key: 'chartadd',
		label: menuLabel('newChart', '新增命盘')
	}];

	let usermenu = [{
		key: 'chartlist',
		label: menuLabel('astro', '我的命盘列表')
	},{
		key: 'caselist',
		label: menuLabel('note', '管理事盘')
	},{
		key: 'chartsgps',
		label: menuLabel('locastro', '我的星盘分布')
	},{
		key: 'chartadd',
		label: menuLabel('newChart', '新增星盘数据')
	},{
		key: 'changeparams',
		label: menuLabel('aiSettings', '星盘参数修改')
	},{
		key: 'changepwd',
		label: menuLabel('admin', '密码修改')
	},{
		key: 'divider',
		label: (<hr />),
		disabled: true
	},{
		key: 'logout',
		label: menuLabel('support', '退出登录')
	}];

	let menu = pubmenu;
	let username = '管理';
	if(props.userInfo){
		menu = usermenu;
		username = props.userInfo.uid;
	}

	// 🛡 inline style 兜底:某些 prod 加载顺序/CSS var 未注入场景,.avatar 的 var(--horosa-panel-bg)/var(--horosa-accent-strong)
	// 可能为空 → 头像背景透明 + icon 无色 → 用户看到"切主题后人头 icon 没了"。
	// 用 explicit fallback 颜色 + 暗亮各取一套 — 即使 CSS var 全空也保留对比鲜明的人头剪影。
	const isDarkAvatar = (props.resolvedAppearance || props.appearanceMode) === 'dark';
	const avatarInline = {
		background: isDarkAvatar ? '#0b0d10' : '#ffffff',
		color: isDarkAvatar ? '#f2cf91' : '#7a541c',
		border: isDarkAvatar ? '1px solid rgba(218, 177, 111, 0.32)' : '1px solid rgba(0,0,0,0.12)',
	};
	let avatarcomp = null;
	if(props.avatar){
		avatarcomp = (<Avatar size="small" className={styles.avatar} src={props.avatar} style={avatarInline} />);
	}else{
		avatarcomp = (<Avatar size="small" className={styles.avatar} icon={<XQIcon name="user" />} style={avatarInline} />);
	}

	const appearanceMode = normalizeAppearanceMode(props.appearanceMode);
	const appearanceLabel = getAppearanceLabel(appearanceMode, props.resolvedAppearance);

	const horosaqr = [{
		key: '1',
		label: (<img className={styles.brandQrImage} src={blogo} alt='星阙公众号' />)
	}];
	const aiExportMenu = [{
		key: 'all',
		label: (<div>一键复制+导出全部</div>),
	},{
		key: 'copy',
		label: (<div>复制AI纯文字</div>),
	},{
		key: 'txt',
		label: (<div>导出TXT</div>),
	},{
		key: 'word',
		label: (<div>导出Word</div>),
	},{
		key: 'pdf',
		label: (<div>导出PDF</div>),
	}];
	const currentPageLabel = PAGE_LABELS[props.currentTab] || '导航';
	// 设置下拉:按使用习惯三组(占星盘面 / AI 导出 / 应用),divider 分隔;
	// 图标逐项独立(chartPanel/aspectGeo/orbRange 为专绘,勿再与齿轮混用)。
	// 「排盘设置」(key 'query',老式「星盘配置」提交表单)入口已按用户定案移除:
	// 日期/地点/黄道/宫制与左栏命盘设置重复;表单独有的少数开关(强接纳/简单相位/虚点接相/需要推运)
	// 另行处置,勿把该入口加回。
	const astroSettingsMenu = [{
		key: 'selectchartdisplay',
		label: menuLabel('chartPanel', '星盘设置')
	},{
		key: 'selectplanet',
		label: menuLabel('sidePlanets', '显示星体')
	},{
		key: 'selectasp',
		label: menuLabel('aspectGeo', '相位设置')
	},{
		key: 'selectorb',
		label: menuLabel('orbRange', '容许度')
	},{
		type: 'divider'
	},{
		key: 'aiExportSettings',
		label: menuLabel('ai', 'AI导出设置')
	},{
		type: 'divider'
	},{
		key: 'globalsettings',
		label: menuLabel('settings', '全局设置')
	},{
		key: 'toggleScript',
		label: menuLabel('script', scriptMode === SCRIPT_HANT ? '切换简体' : '切换繁体')
	}].concat(hasUpdateBridge() ? [{
		key: 'checkUpdate',
		label: menuLabel('sync', '检查更新')
	}] : []).concat(hasDesktopBridge() ? [{
		key: 'diagnostics',
		label: menuLabel('diagnostics', '诊断报告')
	}] : []).concat([{
		key: 'about',
		label: menuLabel('help', '关于星阙')
	}]);

	// 菜单项点下时下拉还开着:等它收起(下一拍)再把焦点放回「设置」、再开弹窗 / 抽屉 —— 下拉还开着时就挪焦点,
	// 下拉的键盘处理会把开合状态弄反(下一次在「设置」上按回车反而收起,真 WebKit 实测隔一次打不开)
	function onAstroSettingsClick(info){
		setTimeout(()=>{ focusTrigger(settingsBtnRef.current); handleAstroSettingsKey(info); }, 0);
	}
	function handleAstroSettingsKey({key}){
		if(key === 'toggleScript'){
			toggleScript();
			return;
		}
		if(key === 'globalsettings'){
			setGlobalSettingVisible(true);
			return;
		}
		if(key === 'aiExportSettings'){
			openAIExportSettings();
			return;
		}
		if(key === 'diagnostics'){
			onExportDiagnosticsClick();
			return;
		}
		if(key === 'checkUpdate'){
			if(typeof window !== 'undefined' && typeof window.__horosaTriggerUpdateCheck === 'function'){
				window.__horosaTriggerUpdateCheck();
			}
			return;
		}
		if(key === 'about'){
			setAboutVisible(true);
			// 只取本地版本号:此前调 updateCheckSilent —— 打开「关于」即联网查更新,
			//   无视「自动检查更新」偏好、把「有新版」结果丢掉、还刷新 4 小时节流窗(启动时该弹的提示被推迟),
			//   且离线时请求失败连版本号都显示不出来。
			if(hasUpdateBridge()){
				appVersionLocal().then((res)=>{
					if(res && res.appVersion){ setAboutVersion(res.appVersion); }
				}).catch(()=>{ /* noop */ });
			}
			return;
		}
		openDrawer(key);
	}

	const astroNewChartMenu = [{
		key: 'now',
		label: menuLabel('newChart', '重算当前')
	},{
		key: 'chartadd',
		label: menuLabel('save', '存为命盘')
	},{
		key: 'chartlist',
		label: menuLabel('astro', '命盘列表')
	}];

	function onAstroNewChartMenuClick(info){
		setTimeout(()=>{ focusTrigger(newChartMoreRef.current); handleAstroNewChartKey(info); }, 0);
	}
	function handleAstroNewChartKey({key}){
		if(key === 'now'){
			recalcChart();
			return;
		}
		if(key === 'chartadd'){
			// 「存为命盘」= 把当前这张另存:批注随之带上(菜单「新增命盘」录的是别人,不带)
			if(props.dispatch){
				props.dispatch({ type: 'astro/openDrawer', payload: { key: 'chartadd', fromCurrent: true } });
			}
			return;
		}
		openDrawer(key);
	}

	return (
		<div ref={headerBoxRef} className={`${styles.userbox} ${styles.astroUserbox}`} data-density={headerDensity}>
				<div className={styles.astroBrand}>
					<XQDropdown menu={{items: horosaqr}} placement="bottomLeft" trigger={['click']} overlayClassName={styles.brandQrDropdown}>
						{/* 页头收紧到 2 / 3 档时字被藏起来、只剩图标:按钮自带名字与悬停提示(与其它收成图标的按钮同一做法) */}
						<button className={`${styles.brandButton} ${styles.astroBrandButton}`} type="button" aria-label="星阙" title={Number(headerDensity) >= 2 ? '星阙' : undefined}>
							<span className={`${styles.brandMark} ${styles.astroBrandMark}`}><XQIcon name="astro" /></span>
							<span className={`${styles.brandText} ${styles.astroBrandText}`}>星阙</span>
						</button>
					</XQDropdown>
					<div className={styles.astroNewChartGroup}>
						<XQButton className={styles.astroPrimaryCommand} size="small" iconName="newChart" onClick={newChart} aria-label="新命盘" title={headerDensity >= 2 ? '新命盘' : undefined}>新命盘</XQButton>
						<XQDropdown menu={{items: astroNewChartMenu, onClick: onAstroNewChartMenuClick}} placement="bottomLeft" trigger={['click']} autoFocus>
							<XQIconButton ref={newChartMoreRef} className={styles.astroSplitButton} size="small" iconName="chevronDown" label="" aria-label="更多命盘操作" aria-haspopup="menu" />
						</XQDropdown>
					</div>
				</div>
				{/* 🔴 标题栏内的 Tooltip 一律 placement="bottom":antd 默认 top,而标题栏紧贴窗口顶边,
				    向上弹必然整个溢出窗外 —— 用户只看得见一个朝下的小箭头,内容全在窗口外(2026-08-01 实测)。 */}
				<Tooltip title="打开导航" placement="bottom">
					<button className={styles.astroCurrentModule} type="button" onClick={()=>openDrawer('homepage')}>
						<XQIcon name="sideSwitch" />
						<span>{currentPageLabel}</span>
						<XQIcon name="chevronDown" />
					</button>
				</Tooltip>
				{/* 右组(命令 + 工具)包一层:页头三列 = 左组 / 当前模块 / 右组,左右两列等分剩余宽(1fr auto 1fr),
				    当前模块落在正中且永远不与两侧相压(两侧内容比半宽长时那一列按内容宽撑开、模块随之偏一点,而不是盖上去) */}
				<div className={styles.astroRightGroup}>
				<div className={styles.astroCommandCenter}>
					<XQDropdown menu={{items: aiExportMenu, onClick: onAIExportMenuClick}} placement="bottom" trigger={['click']} autoFocus>
						<XQButton ref={aiExportBtnRef} className={styles.astroHeaderCommand} size="small" iconName="aiExport" aria-haspopup="menu" aria-label="AI导出" title={headerDensity >= 1 ? 'AI导出' : undefined}>AI导出</XQButton>
					</XQDropdown>
					<XQDropdown menu={{items: astroSettingsMenu, onClick: onAstroSettingsClick}} placement="bottom" trigger={['click']} autoFocus>
						<XQButton ref={settingsBtnRef} className={styles.astroHeaderCommand} size="small" iconName="settings" aria-haspopup="menu" aria-label="设置" title={headerDensity >= 1 ? '设置' : undefined} onMouseEnter={preloadAIExportSettings} onFocus={preloadAIExportSettings}>设置</XQButton>
					</XQDropdown>
					{/* 指针移上 / 键盘聚焦就开始拉手册分包:点开时多半已就绪 */}
					<XQButton className={styles.astroHeaderCommand} size="small" iconName="help" aria-label="帮助" title={headerDensity >= 1 ? '帮助' : undefined} onMouseEnter={preloadHelpBody} onFocus={preloadHelpBody} onClick={()=>setAstroHelpVisible(true)}>帮助</XQButton>
				</div>
				<div className={styles.astroUtilityBar}>
					{/* 亮色配色档切换(仅亮色显示):古典宣纸 ↔ 经典白色,只换配色变量其余零动。
					    放在主题钮【左侧】—— 主题钮紧贴分隔线位置恒定,配色钮只在其左侧长出/隐去,
					    切换昼夜时主题钮不移位(用户诉求:主题钮固定不动)。 */}
					{(props.resolvedAppearance || props.appearanceMode) !== 'dark' ? (
						<Tooltip title={`亮色配色：${getLightFlavorLabel(lightFlavor)}。点击切换 古典宣纸 / 经典白色。`} placement="bottom">
							<XQIconButton className={styles.astroRoundButton} size="small" iconName="sideStyle" aria-label="切换配色" onClick={cycleLightFlavor} />
						</Tooltip>
					) : null}
					<Tooltip title={`主题：${appearanceLabel}。点击切换昼夜模式。`} placement="bottom">
						<XQIconButton className={styles.astroRoundButton} size="small" iconName="theme" aria-label="切换昼夜模式" data-appearance-toggle="1" onClick={cycleAppearanceMode} />
					</Tooltip>
					<div className={styles.astroHeaderDivider} />
					{/* 🔴 placement 必须显式 bottomRight:本触发器是标题栏最右一枚,antd 默认 bottomLeft
					    会从触发器左边缘向右展开 → 菜单越过窗口右界被裁,「管理命盘」只剩「管理」。
					    同排其余 Dropdown 都显式给了 placement,唯独这枚漏了(2026-08-01 实测)。 */}
					{/* 账户菜单(管理命盘 / 管理事盘 / 命盘分布 / 新增命盘;「命盘分布」只有这里能进):指针悬停照旧展开;
					    键盘 Tab 停得上、回车 / 空格开合、方向键进菜单,选完焦点回这里(WCAG 2.2 SC 2.1.1;APG 菜单按钮) */}
					<XQDropdown menu={{
							items: menu,
							onClick: onAccountMenuClick}}
							placement="bottomRight"
							open={accountMenuOpen}
							onOpenChange={onAccountOpenChange}
							autoFocus={accountKbOpen}
					>
						<span ref={accountRef} className={`${styles.account} ${styles.astroAccount}`} role="button" tabIndex={0} aria-haspopup="menu" aria-expanded={accountMenuOpen} aria-label={`${username}：命盘与事盘管理`} onKeyDown={onAccountKeyDown}>
							{avatarcomp}
							<span className={styles.name}>{username}</span>
						</span>
					</XQDropdown>
				</div>
				</div>
				<XQModal
					title={`${currentPageLabel} · 操作手册`}
					open={astroHelpVisible}
					centered   /* 窗口矮时整框居中,页脚「知道了」不落到窗口下面 */
					afterClose={()=>setAstroHelpMounted(false)}
					onCancel={()=>setAstroHelpVisible(false)}
					width={helpModalWidth()}
					footer={(
						<XQToolbar className={styles.aiSettingFooter}>
							<XQButton size="small" variant="primary" onClick={()=>setAstroHelpVisible(false)}>知道了</XQButton>
						</XQToolbar>
					)}
				>
					{(astroHelpVisible || astroHelpMounted) ? (
						<TechniqueHelpModalBody currentTab={props.currentTab} currentSubTab={props.currentSubTab} compact={helpModalWidth() < 760} bodyClassName={styles.astroHelpBody} />
					) : null}
				</XQModal>
				{/* AI导出设置弹窗懒加载(连带整套导出链,不进首屏):第一次打开才挂上,之后常驻(收起动画照常) */}
				{aiSettingMounted ? (
					<AIExportSettingsModal open={aiSettingVisible} openSeq={aiSettingOpenSeq} onClose={()=>setAiSettingVisible(false)} onAfterClose={refocusSettingsButton} wrapClassName={SETTINGS_RETURN_WRAP} />
				) : null}
				<XQModal
					title="全局设置"
					open={globalSettingVisible}
					afterClose={refocusSettingsButton}
					wrapClassName={SETTINGS_RETURN_WRAP}
					centered
					className="horosa-fit-viewport-modal"   /* 内容区按窗口高封顶、自己滚,页脚「完成」始终在视野里 */
					onCancel={()=>setGlobalSettingVisible(false)}
					width={560}
					footer={(
						<XQToolbar className={styles.aiSettingFooter}>
							<XQButton size="small" variant="primary" onClick={()=>setGlobalSettingVisible(false)}>完成</XQButton>
						</XQToolbar>
					)}
				>
					<div className={`horosa-setting-body ${styles.aiSettingModal}`}>
						<XQSettingGroup title="排盘口径" hint="跨技法通用">
							<XQSettingRow
								stacked
								label="日界点（日柱换日规则）"
								hint="所有技法的默认换日规则"
								control={(
									<XQSegmented
										value={normalizeDayBoundary(props.dayBoundary)}
										onChange={(e)=>changeDayBoundary(e && e.target ? e.target.value : e)}
										options={[
											{value: DAY_BOUNDARY_AFTER23, label: '23点算第二天'},
											{value: DAY_BOUNDARY_AFTER24, label: '24点算第二天'},
										]}
									/>
								)}
							/>
							<div className="xq-setting-note">「23点算第二天」= 23 点起日柱进位次日；「24点算第二天」= 23 点仍守今、24 点才换日柱。个别技法仍可在其「排盘设置」中单独调整（左栏改过后全局不会覆盖）；八字左栏的改动只作用于八字页（其它技法不跟随），新建或载入命盘时复位；载入命盘自带的口径优先于这里的全局值。</div>
							<XQSettingRow
								stacked
								label="时间算法（新命盘的缺省）"
								hint="新命盘与重开软件时的时间算法由此起始"
								control={(
									<XQSegmented
										value={defaultTimeAlg}
										onChange={(e)=>changeDefaultTimeAlg(e && e.target ? e.target.value : e)}
										options={[
											{value: 0, label: '真太阳时'},
											{value: 3, label: '平太阳时'},
											{value: 1, label: '直接时间'},
										]}
									/>
								)}
							/>
							<div className="xq-setting-note">紫微页亲手改「时间算法」也会更新它。八字左栏的时间算法只作用于八字页，新命盘 / 载入命盘时复位到这里的缺省；载入命盘一律按记录里存的算法。</div>
							<XQSettingRow
								stacked
								label="晚子时·时柱起干（独立于日柱）"
								hint="只在 23:00–23:59 时段影响时干，与日界点互相独立"
								control={(
									<XQSegmented
										value={normalizeLateZiHourMode(props.lateZiHourMode)}
										onChange={(e)=>changeLateZiHourMode(e && e.target ? e.target.value : e)}
										options={[
											{value: LATE_ZI_HOUR_NEXT_DAY, label: '晚子时按次日日柱计算'},
											{value: LATE_ZI_HOUR_TODAY, label: '晚子时按当日柱计算'},
										]}
									/>
								)}
							/>
							<div className="xq-setting-note">晚子时 = 23:00–24:00。「按次日日柱计算」（默认）= 时干用次日日干起子时；「按当日柱计算」= 时干用今日日干起子时。</div>
						</XQSettingGroup>
						{/* 择日九宿主 + 天星快照「命中清单」上限与判读树行数全局可配 */}
						<XQSettingGroup title="择日 AI 快照 · 命中清单">
							<XQSettingRow
								label="最多列出"
								hint="AI 快照「命中时段」清单的段数上限；页面表格仍逐行全列"
								control={(
									<React.Fragment>
										<XQInputNumber size="small" aria-label="AI 快照命中清单最多列出几段" min={ZERI_SNAPSHOT_MAX_ROWS_MIN} max={ZERI_SNAPSHOT_MAX_ROWS_MAX} precision={0} style={{ width: 84 }} value={normalizeZeriSnapshotMaxRows(props.zeriSnapshotMaxRows)} onChange={(v)=>changeZeriSnapshotPref('zeriSnapshotMaxRows', v)} />
										<span className={styles.settingUnit}>段</span>
									</React.Fragment>
								)}
							/>
							<XQSettingRow
								label="附判读树"
								hint="清单前几段下附与「详情」同源的判读树（设定 vs 实际）"
								control={(
									<React.Fragment>
										<span className={styles.settingUnit}>前</span>
										<XQInputNumber size="small" aria-label="清单前几段附判读树" min={ZERI_SNAPSHOT_EXPLAIN_ROWS_MIN} max={ZERI_SNAPSHOT_EXPLAIN_ROWS_MAX} precision={0} style={{ width: 84 }} value={normalizeZeriSnapshotExplainRows(props.zeriSnapshotExplainRows)} onChange={(v)=>changeZeriSnapshotPref('zeriSnapshotExplainRows', v)} />
										<span className={styles.settingUnit}>段</span>
									</React.Fragment>
								)}
							/>
							<div className="xq-setting-note">缺省列前 60 段、前 3 段附判读树，便于 AI 看到条件是怎么命中的；择日各宿主与天星择日共用。改大上限会加长快照。</div>
						</XQSettingGroup>
					</div>
				</XQModal>
				<XQModal
					title="关于星阙"
					open={aboutVisible}
					afterClose={refocusSettingsButton}
					wrapClassName={SETTINGS_RETURN_WRAP}
					onCancel={()=>setAboutVisible(false)}
					width={460}
					footer={(
						<XQToolbar className={styles.aiSettingFooter}>
							<XQButton size="small" variant="primary" onClick={()=>setAboutVisible(false)}>完成</XQButton>
						</XQToolbar>
					)}
				>
					<div className={styles.aboutBody}>
						<div className={styles.aboutHeadRow}>
							<div className={styles.aboutLogo}><img src={appIcon} alt="星阙 Horosa" /></div>
							<div>
								<div className={styles.aboutName}>星阙 Horosa</div>
								<div className={styles.aboutVersion}>{aboutVersion ? `版本 v${aboutVersion}` : '玄学与星座云平台'}</div>
							</div>
						</div>
						<div className={styles.aboutDesc}>本地优先的玄学与星座桌面应用，涵盖占星、八字、紫微、七政四余、三式与数算等技法，并内置 AI 分析与挂载上下文。</div>
						<div className={styles.aboutLegal}>
							<div className={styles.aboutLegalText}>
								<strong>开源 · 永久免费。</strong>星阙 Horosa 以 AGPL-3.0 开源许可发布。未来如有收费，仅限创始人 / 官方渠道；请仅从官方渠道下载，勿轻信其他来源。玄学内容仅供文化研究与娱乐，不构成任何专业建议。
							</div>
							<div className={styles.aboutLegalLinks}>
								<button type="button" className={styles.aboutLegalLink} onClick={()=>openHorosaLink(HOROSA_LEGAL_URL)}>用户协议与隐私政策</button>
								<span className={styles.aboutLegalSep}>·</span>
								<button type="button" className={styles.aboutLegalLink} onClick={()=>openHorosaLink(HOROSA_RELEASES_URL)}>官方下载渠道</button>
							</div>
						</div>
						{hasUpdateBridge() ? (
							<div className={styles.aboutActions}>
								<XQButton size="small" variant="primary" onClick={()=>{ if(typeof window !== 'undefined' && typeof window.__horosaTriggerUpdateCheck === 'function'){ window.__horosaTriggerUpdateCheck(); } }}>检查更新</XQButton>
								<span className={styles.aboutCheckState}>进入软件会自动检测，有新版会在右下角提示，可后台下载、随时重启更新。</span>
							</div>
						) : null}
					</div>
				</XQModal>
		</div>
	);
}

export default PageHeader;
