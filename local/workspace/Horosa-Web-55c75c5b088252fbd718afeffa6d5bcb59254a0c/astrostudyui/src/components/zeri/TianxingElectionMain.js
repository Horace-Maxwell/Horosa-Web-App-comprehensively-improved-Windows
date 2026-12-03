import { Component } from 'react';
import { readGlobalZeriSnapshotExplainRows } from '../../utils/zeriSnapshotPrefs';
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { XQButton, XQSideSection, XQTabs } from '../xq-ui';
import { sideSectionIcon } from '../../constants/sideSectionIcons';
import DivinationChartShell from '../divination/DivinationChartShell';
import { definePageSettings } from '../../utils/pageSettingsStore';
import { shellFieldSchema, seedShellFromSaved } from '../../utils/divinationShellSettings';
import DateTime from '../comp/DateTime';
import { convertLonToStr, convertLatToStr } from '../astro/AstroHelper';
import { getClassicalChartGlobals, chartOrbOverridesFromFields } from '../../utils/classicalChartGlobals';
import { natalClassicalParams } from '../astro/AstroExtraCommon';
import AstroInfo from '../astro/AstroInfo';
import AstroAspect from '../astro/AstroAspect';
import AstroPlanet from '../astro/AstroPlanet';
import AstroLots from '../astro/AstroLots';
import AstroThemaMundi from '../astro/AstroThemaMundi';
import AstroDerivedHouses from '../astro/AstroDerivedHouses';
import AstroEminence from '../astro/AstroEminence';
import AstroKlimata from '../astro/AstroKlimata';
import AstroPredictPlanetSign from '../astro/AstroPredictPlanetSign';
import AstroAnalysisLab from '../astro/AstroAnalysisLab';
import AstroEgypt from '../astro/AstroEgypt';
import { markPanelReady } from '../../utils/perfMark';
import { FreezeSubTab } from '../comp/FreezeInactive';
import { newLeaf, newGroup, compileTree } from '../../divination/zeri/conditionTypes';
import { runScan } from '../../divination/zeri/scanOrchestrator';
import { pushHistory } from '../../divination/zeri/schemeStore';
import { beginScanRun, scanRunIsCurrent, canonicalJson } from './zeriCaseRestore';
import { buildTianxingSnapshot } from '../../divination/zeri/tianxingSnapshot';
import ConditionBuilderModal from './ConditionBuilderModal';
import { defaultAfter23NewDay } from '../../utils/dayBoundary';
import { toSlashDate, datePartOf } from '../../utils/dateStrSafe';
import { resolveGeoZone } from '../../utils/timezone';

const TabPane = XQTabs.TabPane;

// 天星择日(征象搜索侧):中栏=西占单轮盘(DivinationChartShell 默认 /chart 链,与辅盘·择日盘同款);
// 征象工作台=四区大弹窗(构造征象/动作/时间地点盘面/已选列表),结果区间表也在弹窗内,
// 点击结果行 → 以区间起始时刻+搜索地点起盘并关闭弹窗;右栏只放当前条件摘要(只读)+入口。
// 四本账已全接(独立技法键 tianxing):储存 localcases/导出 aiExport/导出设置 migration keys/
// AI 挂载 aiAnalysisContext(sectionsOnly 直读 payload.aiSnapshot);buildAiSnapshot 段头与
// AI_EXPORT_PRESET_SECTIONS.tianxing 逐字成对;独立 module 与辅盘 ElectionMain 零竞写。

function fmtDateInput(d){
	const y = d.getFullYear();
	const m = `${d.getMonth() + 1}`.padStart(2, '0');
	const day = `${d.getDate()}`.padStart(2, '0');
	return `${y}-${m}-${day}`;
}

function initialTree(){
	return { ...newGroup('all'), children: [newLeaf('aspect')] };
}

// 排盘设置跨会话保留:本页的口径只有盘壳左栏的黄道 / 宫制两项(搜索条件树与时间窗是每一次搜索的输入)。
export const TIANXING_PAGE_SETTINGS = definePageSettings('horosa.zeri.tianxing.settings.v1', {
	...shellFieldSchema(0),
});

export default class TianxingElectionMain extends Component{
	shouldComponentUpdate(nextProps, nextState){
		if(nextState !== this.state){
			return true;
		}
		return !wrapperPropsEqual(this.props, nextProps);
	}

	constructor(props){
		super(props);
		// 壳只在构造时读 defaults:用保存值播种一次(引用恒定)。没存过 = 原来的出厂值逐字相同。
		this._shellSeed = seedShellFromSaved(TIANXING_PAGE_SETTINGS, { tradition: 1, zodiacal: 0, hsys: 0 }, {}, []);
		const today = new Date();
		const monthLater = new Date(today.getTime() + 30 * 86400000);
		this.state = {
			searchOpen: false,
			cfgSeeded: false,
			cfg: {
				startDate: fmtDateInput(today),
				startTime: '00:00',
				endDate: fmtDateInput(monthLater),
				endTime: '23:59',
				gpsLat: undefined,
				gpsLon: undefined,
				pos: '',
				zone: '+08:00',
				hsys: 0,
				zodiacal: 0,
				siderealAyanamsa: '',
			},
			tree: initialTree(),
			scanning: false,
			progress: null,
			results: null,
			truncated: false,
			scanErr: '',
			// horosa_zeri_render_slice_v1(W3b-Z2):右栏页签受控化(FreezeSubTab 需要 activeKey)。
			sideTab: '1',
			cancelled: null,   // 中途取消的标记(取消时写 { at })
		};
		this._abort = null;
		this._scanGeo = null;
		this._scanZone = null;
		this.changeSideTab = this.changeSideTab.bind(this);
	}

	changeSideTab(key){
		this.setState({ sideTab: key });
	}

	// horosa_zeri_render_slice_v1(W3b-Z3):previewDisplay 引用稳定化 —— 此前每渲新建字面量,
	// 任何下游 memo 都会被它击穿(引用比恒 false,changeCond 教训同族)。四键浅比命中即复用。
	getPreviewDisplay(){
		const p = this.props;
		const c = this._previewDisplayCache;
		if(c && c.chartDisplay === p.chartDisplay && c.planetDisplay === p.planetDisplay
			&& c.lotsDisplay === p.lotsDisplay && c.showAstroMeaning === p.showAstroMeaning
			&& c.wheelArt === p.wheelArt){
			return c.value;
		}
		const value = {
			chartDisplay: p.chartDisplay, planetDisplay: p.planetDisplay,
			lotsDisplay: p.lotsDisplay, showAstroMeaning: p.showAstroMeaning,
			wheelArt: p.wheelArt,	// 概览浮窗盘式(曾只从顶层传、Modal 签名未接=断链)
		};
		this._previewDisplayCache = {
			chartDisplay: p.chartDisplay, planetDisplay: p.planetDisplay,
			lotsDisplay: p.lotsDisplay, showAstroMeaning: p.showAstroMeaning,
			wheelArt: p.wheelArt, value,
		};
		return value;
	}

	componentWillUnmount(){
		this._unmounted = true;   // 预取判读树回调守卫
		if(this._abort){
			this._abort.abort();
		}
	}

	// 打开工作台:首开以左栏当前 fields 播种 地点/时区/盘面(之后以弹窗内设置为准,不再回灌)。
	openSearch(fields){
		const fv = (k) => (fields && fields[k] ? fields[k].value : undefined);
		this.setState((s) => {
			if(s.cfgSeeded){
				return { searchOpen: true };
			}
			// 左栏那张盘的时区是它那一刻的(夏令时可能不同):有经纬就按时间段起始日求、标「按地点自动」(之后随起始日重求)
			const lat = Number(fv('gpsLat'));
			const lon = Number(fv('gpsLon'));
			const auto = Number.isFinite(lat) && Number.isFinite(lon) && fv('gpsLat') !== undefined && fv('gpsLon') !== undefined
				? resolveGeoZone({ gpsLat: lat, gpsLng: lon }, s.cfg.startDate) : null;
			return {
				searchOpen: true,
				cfgSeeded: true,
				cfg: {
					...s.cfg,
					gpsLat: fv('gpsLat'),
					gpsLon: fv('gpsLon'),
					pos: fv('pos') || '',
					zone: auto || fv('zone') || '+08:00',
					zoneAuto: !!auto,
					hsys: Number(fv('hsys') || 0),
					zodiacal: Number(fv('zodiacal') || 0),
					siderealAyanamsa: fv('siderealAyanamsa') || '',
				},
			};
		});
	}

	buildScanBase(){
		const cfg = this.state.cfg;
		return {
			startDate: toSlashDate(cfg.startDate),
			startTime: `${cfg.startTime || '00:00'}:00`,
			endDate: toSlashDate(cfg.endDate),
			endTime: `${cfg.endTime || '23:59'}:59`,
			zone: cfg.zone || '+08:00',
			gpsLat: cfg.gpsLat,
			gpsLon: cfg.gpsLon,
			hsys: Number(cfg.hsys || 0),
			zodiacal: Number(cfg.zodiacal || 0),
			siderealAyanamsa: cfg.siderealAyanamsa || undefined,
			// 古典口径全段随全局设置透传(此前只带 houseCuspAdvance 一键——界系/三分/三态阈/
			// 空亡等在扫描侧全走默认,与主排盘口径分叉)。全局仓全量值经请求体单源判非默认+键名映射;
			// 默认态恒 {}=零回归(引擎缺省=主排盘同律;此前 houseCuspAdvance 恒发默认 5,归正为默认不发)。
			// 并入页面 siderealAyanamsa:全局仓无此键,R4u user 三元段判 p.siderealAyanamsa
			// ==='user' 在纯仓形态恒不触发 → 'user' 档扫描请求缺 T0/Deg 静默回落 lahiri,与主排盘分叉。
			...this.scanClassicalParams(cfg),
			ad: 1,
			precision: 'minute',
		};
	}

	// 扫描所用的全局古典口径(界系 / 三分 / 交点真平 / 昼夜缓冲 …,随全局设置单例)—— 扫描构参与过期指纹同一来源
	scanClassicalParams(scanCfg){
		const cfg = scanCfg || this.state.cfg || {};
		return natalClassicalParams({ ...getClassicalChartGlobals(), siderealAyanamsa: cfg.siderealAyanamsa });
	}

	// 过期判据的指纹(纯函数):时段 / 地点 / 黄道 / 宫制(cfg)+ 条件树 + 全局古典口径。扫描读全局设置单例,
	// 扫完在设置里改了古典口径,结果行起出的盘与浮窗按新口径、判读按旧口径 —— 指纹含它,「结果已过期」照亮
	uiJsonOf(parts){
		const q = parts || {};
		return canonicalJson({ cfg: q.cfg, tree: q.tree, classical: q.classical });
	}

	currentUiJson(){
		return this.uiJsonOf({ cfg: this.state.cfg, tree: this.state.tree, classical: this.scanClassicalParams(this.state.cfg) });
	}

	async runSearch(){
		let tree = null;
		try{
			if(!this.state.tree.children.length){
				throw new Error('请先添加至少一条征象条件');
			}
			tree = compileTree(this.state.tree);
		}catch(e){
			this.setState({ scanErr: e.message || '条件无效' });
			return;
		}
		const base = this.buildScanBase();
		if(!(base.gpsLat !== undefined && base.gpsLon !== undefined)){
			this.setState({ scanErr: '请先在工作台选择地点(经纬度)' });
			return;
		}
		// 快照本轮扫描地点/时区:结果行跳盘用「搜索时的设置」,不受之后改动影响。
		this._scanGeo = {
			gpsLon: base.gpsLon,
			gpsLat: base.gpsLat,
			pos: this.state.cfg.pos || '',
		};
		this._scanZone = base.zone;
		this._scanChart = { hsys: base.hsys, zodiacal: base.zodiacal, siderealAyanamsa: base.siderealAyanamsa };
		this._scanBase = base;
		this._scanTree = tree;
		// 代际+UI 树指纹:详情缓存按代际隔离(旧搜索的判读绝不复用到新结果);
		// 树被改而未重搜时结果页亮黄条(结果↔条件失配防呆,用户实抓旧判读串行)。
		this._scanEpoch = (this._scanEpoch || 0) + 1;
		// 冻结 UI 树(详情面「设定」列配冻结判读树)+ 失配指纹并入 cfg(改时间段/地点/黄道/宫制也亮黄条,九家同律)
		this._scanUiTree = JSON.parse(JSON.stringify(this.state.tree));
		this._scanCfg = { ...this.state.cfg };   // 冻结时段 / 地点 / 盘面:快照的「征象搜索配置」与命中区间同一次(九家同律)
		this._scanUiJson = this.currentUiJson();
		pushHistory(this.state.cfg, this.state.tree);
		// 运行代次:只认最后一次开始的扫描(取消后立刻重扫、或卸载后,上一轮晚到的进度 / 结果 / 收尾不再写)
		const run = beginScanRun(this);
		this._abort = new AbortController();
		this._scanAt = '';
		// 开扫即作废上一轮的快照判读(缓存清空 + 推进代次;理由同七政 / 印度宿主)
		this._explainEpoch = (this._explainEpoch || 0) + 1;
		this.setState({ scanning: true, scanErr: '', progress: null, results: null, truncated: false, cancelled: null, snapshotExplains: null });
		try{
			const out = await runScan({
				base,
				tree,
				signal: this._abort.signal,
				onProgress: (p) => {
					if(this._unmounted || !scanRunIsCurrent(this, run)){ return; }
					// 流式:部分区间边扫边上屏(重叶多段扫描时结果区不再空白)
					this._scanAt = (p && p.at) || this._scanAt;
					const patch = { progress: p };
					if(p && p.partial){ patch.results = p.partial; }
					this.setState(patch);
				},
			});
			if(this._unmounted || !scanRunIsCurrent(this, run)){ return; }
			this.setState({ scanning: false, results: out.intervals, truncated: out.truncated, progress: null, snapshotExplains: null });
			this.prefetchSnapshotExplains(out.intervals);   // 服务端判读预取前 N 行进快照
		}catch(e){
			if(this._unmounted || !scanRunIsCurrent(this, run)){ return; }
			if(e && e.name === 'AbortError'){
				// 取消:已扫出的部分结果留着,但标明只是部分(表头 / 快照写「只扫到 某日」,不冒充完整结果)
				this.setState({ scanning: false, progress: null, results: this.state.results || [], cancelled: { at: this._scanAt || '' } }, ()=>{
					this.prefetchSnapshotExplains(this.state.results);   // 部分结果也按本轮口径预取前 N 行判读
				});
				return;
			}
			this.setState({ scanning: false, progress: null, scanErr: e.message || '扫描失败' });
		}
	}

	// AI 快照的搜索段:有结果时取扫描冻结的口径与条件树 —— 活树 / 活配置改过就与命中区间对不上(此前取活值;九家早已取冻结值)
	aiSnapshotCtx(){
		const hasResults = Array.isArray(this.state.results);
		return {
			cfg: (hasResults && this._scanCfg) || this.state.cfg,
			tree: (hasResults && this._scanUiTree) || this.state.tree,
			results: this.state.results,
			truncated: this.state.truncated,
			cancelled: this.state.cancelled,
			explainAt: (row, i)=>(this.state.snapshotExplains ? this.state.snapshotExplains[i] || null : null),   // 预取缓存
		};
	}

	cancelScan(){
		if(this._abort){
			this._abort.abort();
		}
	}

	// 点击结果行:以区间起始时刻+扫描时的地点/盘面起盘(单次 patchFields),并关闭工作台看盘。
	useInterval(row, patchFields, which){
		if(typeof patchFields !== 'function'){
			return;
		}
		const zone = this._scanZone || '+08:00';
		const dt = new DateTime();
		dt.setZone(zone);
		// 起盘用安全时刻 pick/pickEnd(端点向内 ε 秒级,引擎产出)——区间端点恰是征象
		// 翻转瞬间,分钟截断的显示串回填必落边界错侧(真机实抓:月 29°59′「未入庙」)。
		const raw = (which === 'end' ? (row.pickEnd || row.end) : (row.pick || row.start)) || row.start;
		const text = raw.length === 16 ? `${raw}:00` : raw;
		const parsed = dt.parse ? dt.parse(text, 'YYYY-MM-DD HH:mm:ss') : null;
		if(!parsed){
			return;
		}
		const patch = {
			date: parsed,
			time: parsed.clone ? parsed.clone() : parsed,
			ad: parsed.ad,
			zone,
		};
		const geo = this._scanGeo;
		if(geo && geo.gpsLon !== undefined){
			patch.gpsLon = geo.gpsLon;
			patch.gpsLat = geo.gpsLat;
			patch.lon = convertLonToStr(geo.gpsLon);
			patch.lat = convertLatToStr(geo.gpsLat);
			if(geo.pos){ patch.pos = geo.pos; }
		}
		if(this._scanChart){
			patch.hsys = this._scanChart.hsys;
			patch.zodiacal = this._scanChart.zodiacal;
			if(this._scanChart.siderealAyanamsa){ patch.siderealAyanamsa = this._scanChart.siderealAyanamsa; }
		}
		patchFields(patch);
		this.setState({ searchOpen: false });
	}

	renderLeftExtra({ fields }){
		return (
			<XQSideSection iconName={sideSectionIcon('search')} title="征象搜索" collapsible={false}>
				<div style={{ padding: '4px 0' }}>
					<XQButton type="primary" style={{ width: '100%' }} onClick={() => this.openSearch(fields)}>
						征象搜索…
					</XQButton>
				</div>
			</XQSideSection>
		);
	}

	// 右栏=占星主页同款判读七页签(信息/相位/行星/古典/可能性/格局/埃及,组件全吃 props 零 store 依赖,
	// 逐字照抄 AstroChartMain.renderContentPanel);征象搜索入口在左栏,结果表在工作台弹窗内。
	renderRight({ chart, fields, patchFields }){
		this._patchFields = patchFields;
		const chartObj = chart;
		// horosa_panel_ready_v1:天星择日中栏(壳画的盘)+右栏(判读)同源于 chart,本组件不发主盘请求。
		// 征象搜索(runScan/explain)是用户显式点按钮触发的后台批量求值,不是「点击→画完」路径,
		// 不在其 setState 上打点(照 ElectionMain 择优扫描先例,否则秒级扫描会配到上次交互起点污染 p95)。
		if(chartObj && chartObj !== this._readyChart){
			this._readyChart = chartObj;
			markPanelReady('zeri');
		}
		// 实测校准:面板内容视口 = props.height − 15(tabs bar+padding 已被 shell 满高 CSS 吸收;
		// 主页的 −100 与辅盘的 −56 折扣都是各自 chrome 的遗产,照抄会在页签底部留等高空白带——用户圈报)。
		const tabHeight = (this.props.height || 760) - 15;
		if(!chartObj){
			return <div style={{ padding: 16, color: 'var(--horosa-text-secondary)' }}>排盘中…</div>;
		}
		// horosa_zeri_render_slice_v1(W3b-Z2):页签受控化 + FreezeSubTab thunk(照 3D 页
		// :498 式样)—— 未激活过的签零构造,激活过的在非激活期跳过 re-render,切回拿本轮
		// 最新 chartObj 立即渲一帧;不卸载不丢滚动。AI 挂载/导出快照走 buildTianxingSnapshot
		// (state:cfg/tree/results)不读面板 DOM,已核;七签均无挂载副作用,无需 eager。
		// kill:horosa.perf.freezeSubTabs(FreezeSubTab 自吃总闸,关=透明直渲)。
		const sideTab = this.state.sideTab;
		return (
			<XQTabs activeKey={sideTab} onChange={this.changeSideTab} tabPosition='top' className="horosa-inspector-tabs horosa-content-tabs">
				<TabPane tab="信息" key="1">
					<FreezeSubTab active={sideTab === '1'}>{()=>(
					<AstroInfo mode="summary" height={tabHeight}
						value={chartObj} fields={fields}
						planetDisplay={this.props.planetDisplay}
						showPlanetHouseInfo={this.props.showPlanetHouseInfo}
						showAstroMeaning={this.props.showAstroMeaning}
						showOnlyRulExaltReception={this.props.showOnlyRulExaltReception}
					/>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="相位" key="2">
					<FreezeSubTab active={sideTab === '2'}>{()=>(
					<AstroAspect
						value={chartObj} height={tabHeight}
						lotsDisplay={this.props.lotsDisplay}
						planetDisplay={this.props.planetDisplay}
						showPlanetHouseInfo={this.props.showPlanetHouseInfo}
						showAstroMeaning={this.props.showAstroMeaning}
					/>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="行星" key="3">
					<FreezeSubTab active={sideTab === '3'}>{()=>(
					<div className="horosa-planet-with-lots" style={{ height: tabHeight }}>
						<AstroPlanet
							value={chartObj}
							fill={true}
							showPlanetHouseInfo={this.props.showPlanetHouseInfo}
							showAstroMeaning={this.props.showAstroMeaning}
						/>
						<div className="horosa-lots-under-planets">
							<div className="horosa-info-card-title">希腊点</div>
							<AstroLots value={chartObj} fill={true} showAstroMeaning={this.props.showAstroMeaning}/>
						</div>
					</div>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="古典" key="4">
					<FreezeSubTab active={sideTab === '4'}>{()=>(
					<div style={{ height: tabHeight, overflowY: 'auto', overflowX: 'auto' }}>
						<AstroInfo mode="classical" height={tabHeight}
							value={chartObj} fields={fields}
							planetDisplay={this.props.planetDisplay}
							showPlanetHouseInfo={this.props.showPlanetHouseInfo}
							showAstroMeaning={this.props.showAstroMeaning}
							showOnlyRulExaltReception={this.props.showOnlyRulExaltReception}
						/>
						<div className="horosa-classical-scroll">
							<div className="horosa-classical-section">
								<span className="horosa-classical-section-zh">衍化</span>
								<span className="horosa-classical-section-en">Derivations</span>
							</div>
							<AstroThemaMundi />
							<AstroDerivedHouses value={chartObj} />
							<AstroEminence value={chartObj} />
							<AstroKlimata value={chartObj} fields={fields} />
						</div>
					</div>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="可能性" key="5">
					<FreezeSubTab active={sideTab === '5'}>{()=>(
					<AstroPredictPlanetSign height={tabHeight}
						value={chartObj} fields={fields}
						planetDisplay={this.props.planetDisplay}
						showPlanetHouseInfo={this.props.showPlanetHouseInfo}
					/>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="格局" key="6">
					<FreezeSubTab active={sideTab === '6'}>{()=>(
					<AstroAnalysisLab
						value={chartObj}
						height={tabHeight}
						voidClassical={this.props.voidClassical}
					/>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="埃及" key="egypt">
					<FreezeSubTab active={sideTab === 'egypt'}>{()=>(
					<AstroEgypt value={chartObj} height={tabHeight} />
					)}</FreezeSubTab>
				</TabPane>
			</XQTabs>
		);
	}

	// 判读树是服务端异步:扫描完成后预取前 N 行(全局可配,缺省 3)存 state,buildAiSnapshot 闭包按需读取
	// (壳在存档 / 刷新请求时现算快照,不必重存);新一轮扫描作废旧批。
	prefetchSnapshotExplains = (rows) => {
		const n = Math.min(readGlobalZeriSnapshotExplainRows(), Array.isArray(rows) ? rows.length : 0);
		const epoch = (this._explainEpoch = (this._explainEpoch || 0) + 1);
		if(!n){ return; }
		Promise.all(rows.slice(0, n).map((r)=>Promise.resolve().then(()=>this.explainInterval(r)).catch(()=>null))).then((list)=>{
			if(this._unmounted || epoch !== this._explainEpoch){ return; }
			this.setState({ snapshotExplains: list });
		});
	};

	explainInterval = async (row) => {
		const { fetchElectionExplain } = require('../../services/electionScan');
		const base = this._scanBase || this.buildScanBase();
		const t = toSlashDate(String(row.pick || `${row.start}:00`));
		return fetchElectionExplain({ ...base, conditions: this._scanTree, t });
	};

	previewChartParams = (row, which) => {
		const geo = this._scanGeo || {};
		const chart = this._scanChart || {};
		const raw = (which === 'end' ? (row.pickEnd || row.end) : (row.pick || row.start)) || row.start;
		const text = raw.length === 16 ? `${raw}:00` : raw;
		return {
			ad: 1,
			date: toSlashDate(datePartOf(text)),
			time: text.slice(11),
			zone: this._scanZone || '+08:00',
			gpsLat: geo.gpsLat, gpsLon: geo.gpsLon,
			lat: geo.gpsLat !== undefined ? convertLatToStr(geo.gpsLat) : null,
			lon: geo.gpsLon !== undefined ? convertLonToStr(geo.gpsLon) : null,
			pos: geo.pos || '',
			hsys: chart.hsys || 0,
			zodiacal: chart.zodiacal || 0,
			siderealAyanamsa: chart.siderealAyanamsa || '',
			tradition: 1, southchart: 0, doubingSu28: 0, strongRecption: 0,
			simpleAsp: 0, virtualPointReceiveAsp: 1, predictive: 0,
			pdaspects: [0, 60, 90, 120, 180], after23NewDay: defaultAfter23NewDay(),   // 日界取全局现值(此前写死 1)
			// 浮窗与扫描同源构参:全局古典口径(界系/三分/交点真平/昼夜缓冲/福点反转/落宫前移…)
			// 与 'user' 档历元两键——此前浮窗只带时地/宫制/黄道,非缺省全局口径下浮窗盘与扫描判定、主盘三者不同形。
			...natalClassicalParams({ ...getClassicalChartGlobals(), siderealAyanamsa: chart.siderealAyanamsa }),
			// 容许度随盘走(宿主 fields):浮窗盘的相位线与壳内盘同一把尺。扫描判定不吃它——
			// 每条扫描条件自带容许度,判读类条件用固定星体表(引擎侧口径,见 election_scan_cores)。
			...chartOrbOverridesFromFields(this.props.fields),
		};
	};

	render(){
		return (
			<div style={{ height: '100%', flex: '1 1 auto', minWidth: 0, width: '100%' }}>
				<DivinationChartShell
					hostState={this.state}   /* 右栏读本页 state;壳的渲染守卫把函数类属性都当没变,要靠这一项知道本页状态变了 */
					title="天星择日"
					kicker="择日搜索"
					pageClass="horosa-zeri-page"
					defaults={this._shellSeed.defaults}
					restoreBaseline={this._shellSeed.restoreBaseline}   /* 载入事盘:事盘里没有的设置键回出厂值,不沿用本机保存的偏好 */
					onUserFieldChange={(patch)=>TIANXING_PAGE_SETTINGS.save(patch)}   /* 壳左栏亲手改黄道 / 宫制 → 落盘 */
					fields={this.props.fields}
					height={this.props.height}
					chartDisplay={this.props.chartDisplay}
					planetDisplay={this.props.planetDisplay}
					lotsDisplay={this.props.lotsDisplay}
					showAstroMeaning={this.props.showAstroMeaning}
					dispatch={this.props.dispatch}
					saveModule="tianxing"
					buildAiSnapshot={(chart, fields, extra) => buildTianxingSnapshot(chart, fields, extra, this.aiSnapshotCtx())}
					renderLeftExtra={(args) => this.renderLeftExtra(args)}
					renderRight={(args) => this.renderRight(args)}
				/>
				<ConditionBuilderModal
					wheelArt={this.props.wheelArt}
					open={this.state.searchOpen}
					onClose={() => this.setState({ searchOpen: false })}
					cfg={this.state.cfg}
					onCfgChange={(cfg) => this.setState({ cfg })}
					tree={this.state.tree}
					onTreeChange={(tree) => this.setState({ tree })}
					onRun={() => this.runSearch()}
					onCancelScan={() => this.cancelScan()}
					onPickInterval={(row, which) => this.useInterval(row, this._patchFields, which)}
					onExplain={this.explainInterval}
					onPreviewParams={this.previewChartParams}
					scanEpoch={this._scanEpoch || 0}
					frozenTree={this._scanUiTree}
					resultsStale={!!(this.state.results && this._scanUiJson && this.currentUiJson() !== this._scanUiJson)}
					previewDisplay={this.getPreviewDisplay()}
					scanning={this.state.scanning}
					progress={this.state.progress}
					results={this.state.results}
					truncated={this.state.truncated}
					scanErr={this.state.scanErr}
					cancelled={this.state.cancelled}
				/>
			</div>
		);
	}
}
