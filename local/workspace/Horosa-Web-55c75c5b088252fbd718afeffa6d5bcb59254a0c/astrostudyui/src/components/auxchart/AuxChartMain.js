import { Component } from 'react';
import { warmGermanyMidpoint } from '../germany/AstroMidpoint';
import { stepPrefetchEnabled } from '../../utils/perfFlags';
import { registerStepPrefetcher } from '../../utils/stepPrefetch';
import { FreezeSubTab } from '../comp/FreezeInactive';
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { XQTabs as Tabs } from '../xq-ui';
import QuickDockBar from '../common/QuickDockBar';
import { randomStr } from '../../utils/helper';
import AstroGermany from '../germany/AstroGermany';
import HellenAstroMain from '../hellenastro/HellenAstroMain';
import Dwadasamsa12Main from '../hellenastro/Dwadasamsa12Main';
import LocAstroMain from '../loc/LocAstroMain';
import OtherBuMain from '../otherbu/OtherBuMain';
import AstroHarmonicLab from './AstroHarmonicLab';
import AstroDraconicLab from './AstroDraconicLab';
import AstroTransformLab from './AstroTransformLab';
import AstroZodiacLab from './AstroZodiacLab';
import AstroRelocationLab from './AstroRelocationLab';
import HoraryMain from '../horary/HoraryMain';
import ElectionMain from '../election/ElectionMain';
import MundaneMain from '../mundane/MundaneMain';
// 🔴 共享真值源 import 绝不许进条件编译块:消费点(AUX_TABS)在块外,该块一旦被剔除
// 就成了悬空自由变量→模块顶层 ReferenceError→辅盘页干净安装必炸(v3.6.0 实案)。
import { AUX_SUBTABS, rememberSubTab } from '../../constants/SubTabRegistry';
import BabylonMain from '../babylon/BabylonMain';
// 最小尺寸是屏幕可读意图(物理 px),壳缩放 z 下按 1/z 折算成布局 px;z=1 恒等。
import { visualFloorPx } from '../../utils/zoomDomain';

const TabPane = Tabs.TabPane;
// 合法子页签集合的单一真值源在 constants/SubTabRegistry(导航层同源,防「切回来被打回首档」)。
const AUX_TABS = AUX_SUBTABS;

const AUX_NOT_NATAL_TABS = ['horary', 'election', 'mundane', 'otherbu'];

class AuxChartMain extends Component{
	// 渲染守卫:宿主无关 dispatch 不再全树重渲(nextState 引用变照常放行;
	// 开关 horosa.perf.chartSCU,语义详 chartUpdateGuard.wrapperPropsEqual)。
	shouldComponentUpdate(nextProps, nextState){
		if(nextState !== this.state){
			return true;
		}
		return !wrapperPropsEqual(this.props, nextProps);
	}


	constructor(props) {
		super(props);

		const subtab = this.props.currentSubTab ? this.props.currentSubTab : 'germanytech';
		const tab = AUX_TABS.indexOf(subtab) >= 0 ? subtab : 'germanytech';
		rememberSubTab('auxchart', tab, AUX_TABS);
		this.state = {
			divId: 'div_' + randomStr(8),
			currentTab: tab,
			hook:{
				germanytech:{
					fun: null
				},
				hellenastro:{
					fun: null
				},
				dwadasamsa:{
					fun: null
				},
				locastro:{
					fun: null
				},
				relocation:{
					fun: null
				},
				harmonic:{
					fun: null
				},
				draconic:{
					fun: null
				},
				otherbu:{
					fun: null
				},
				horary:{
					fun: null
				},
				election:{
					fun: null
				},
				mundane:{
					fun: null
				},
				babylon:{
					fun: null
				},
				transformchart:{
					fun: null
				},
				zodiacsystems:{
					fun: null
				},
			},
		};

		this.changeTab = this.changeTab.bind(this);
		this.findTab = this.findTab.bind(this);
		this.callCurrentHook = this.callCurrentHook.bind(this);
		this.renderQuickDock = this.renderQuickDock.bind(this);

		if(this.props.hook){
			this.props.hook.fun = (fields, chartObj)=>{
				this.callCurrentHook(fields, chartObj);
			};
			// PERF-R9 Ship 7:辅盘默认子页=量化盘(germanytech),其 /germany/midpoint 只吃
			// fields + 存储流派,与主 /chart 无关 —— 在 /chart 返回之前并行发出。
			// 只在当前真在 germanytech 子页时发(其余子页发它=白打网络)。
			// 闸:horosa.perf.prewarmRequests(关=此函数不被调用,逐字节旧序)。
			this.props.hook.prewarmRequests = (flds)=>{
				if(this.findTab() !== 'germanytech'){
					return;
				}
				try{
					warmGermanyMidpoint(flds || this.props.fields);
				}catch(e){ /* 预热失败无害 */ }
			};
			// horosa_prefetch_registry_v1(PERF-R9 Ship 7):/germany/midpoint 是确定性纯计算
			// (同 生辰+流派/容许度 恒同中点盘)→ 登记步进预取,落 requestDedupe L1/L2。
			// 🔴 登记在组件内:目标子页由 this.state.currentTab 决定,模块级无从判断。
			if(stepPrefetchEnabled()){
				registerStepPrefetcher('auxchart', (steppedFields)=>{
					if(this.findTab() !== 'germanytech' || !steppedFields){
						return [];
					}
					return [{
						name: 'germany:midpoint',
						path: '/germany/midpoint',
						run: ()=> warmGermanyMidpoint(steppedFields),
					}];
				});
			}
		}
	}


	findTab(){
		const tab = this.state.currentTab ? this.state.currentTab : 'germanytech';
		return AUX_TABS.indexOf(tab) >= 0 ? tab : 'germanytech';
	}

	callCurrentHook(fields, chartObj){
		const tab = this.findTab();
		const hook = this.state.hook[tab];
		if(hook && hook.fun){
			hook.fun(fields || this.props.fields, chartObj || this.props.chart);
		}
	}

	changeTab(key){
		rememberSubTab('auxchart', key, AUX_TABS);
		this.setState({
			currentTab: key,
		}, ()=>{
			this.callCurrentHook(this.props.fields, this.props.chart);
			if(this.props.dispatch){
				this.props.dispatch({
					type: 'astro/save',
					payload: {
						currentSubTab: key,
					}
				});
			}
		});
	}

	// 外部（如从事件盘列表 applyCase 还原卜卦/择日案例）改动 currentSubTab 时，切到对应子盘。
	componentDidUpdate(prevProps){
		if(prevProps.currentSubTab !== this.props.currentSubTab){
			const key = this.props.currentSubTab;
			if(AUX_TABS.indexOf(key) >= 0 && key !== this.state.currentTab){
				rememberSubTab('auxchart', key, AUX_TABS);
				this.setState({ currentTab: key }, ()=>{
					this.callCurrentHook(this.props.fields, this.props.chart);
				});
			}
		}
	}

	// 快捷栏契约:原 11 键=右侧 Tabs 的静态镜像(目录化),全部撤除;辅盘无独立起盘/保存,只留 AI。
	//   卜卦 / 择日 / 世俗 / 骰子这几页按此刻(或自选时刻)起盘,不是当前命盘:底栏不出「当前盘 ▾」
	renderQuickDock(){
		return (
			<QuickDockBar
				page="auxchart"
				className="horosa-aux-quick-dock"
				hasResult={!!this.props.chart}
				chip={AUX_NOT_NATAL_TABS.indexOf(this.state.currentTab) < 0}
				note={()=>{ if(this.props.dispatch){ this.props.dispatch({ type: 'astro/openDrawer', payload: { key: 'memo' } }); } }} dispatch={this.props.dispatch}
			/>
		);
	}

	render(){
		let height = this.props.height ? this.props.height : 760;
		height = height - 20;
		const childHeight = Math.max(height - 36, visualFloorPx(560));
		const tab = this.findTab();

		// horosa_freeze_subtabs_v1(PERF-R9 Ship 6):每个子盘各包一层 FreezeSubTab(函数式 children;v3.14.0 新增的变换盘 / 黄道制同款)。
		// 未激活过 → 连元素都不建;激活过后切走 → 冻结(DOM/实例/state 全留,不卸载不重取);
		// 切回 → sCU 返 true,拿本轮最新 props 立刻渲一帧,零陈旧零闪烁。
		return (
			<div id={this.state.divId} className="horosa-auxchart-page">
				<div className="horosa-auxchart-layout">
					<Tabs
						defaultActiveKey={tab} tabPosition='right'
						activeKey={tab}
						onChange={this.changeTab}
						className="xq-tabs-rail horosa-auxchart-tabs"
						style={{ height: '100%' }}
					>
						<TabPane tab="量化盘" key="germanytech">
							<FreezeSubTab active={tab === 'germanytech'}>{()=>(
							<AstroGermany
								onChange={this.props.onChange}
								fields={this.props.fields}
								fieldsAry={this.props.fieldsAry}
								height={childHeight}
								chart={this.props.chart}
								wheelArt={this.props.wheelArt}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showAstroMeaning={this.props.showAstroMeaning}
								hook={this.state.hook.germanytech}
								dispatch={this.props.dispatch}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="十三分盘" key="hellenastro">
							<FreezeSubTab active={tab === 'hellenastro'}>{()=>(
							<HellenAstroMain
								planetListStyle={this.props.planetListStyle}   /* 行星列表密度透传 */
								voidClassical={this.props.voidClassical}   /* 宿主链补传:此前断在辅盘,空亡古典义 / 仅本垣擢升互容 两档在派生盘页恒按关(会话态键,无 localStorage 兜底) */
								showOnlyRulExaltReception={this.props.showOnlyRulExaltReception}
								value={this.props.chart}
								onChange={this.props.onChange}
								tripSystem={this.props.tripSystem}
								fields={this.props.fields}
								fieldsAry={this.props.fieldsAry}
								height={childHeight}
								chartStyle={this.props.chartStyle}
								wheelArt={this.props.wheelArt}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showPlanetHouseInfo={this.props.showPlanetHouseInfo}
								showAstroMeaning={this.props.showAstroMeaning}
								hook={this.state.hook.hellenastro}
								dispatch={this.props.dispatch}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="十二分盘" key="dwadasamsa">
							<FreezeSubTab active={tab === 'dwadasamsa'}>{()=>(
							<Dwadasamsa12Main
								planetListStyle={this.props.planetListStyle}   /* 行星列表密度透传 */
								voidClassical={this.props.voidClassical}   /* 宿主链补传:此前断在辅盘,空亡古典义 / 仅本垣擢升互容 两档在派生盘页恒按关(会话态键,无 localStorage 兜底) */
								showOnlyRulExaltReception={this.props.showOnlyRulExaltReception}
								onChange={this.props.onChange}
								tripSystem={this.props.tripSystem}
								fields={this.props.fields}
								fieldsAry={this.props.fieldsAry}
								height={childHeight}
								chartStyle={this.props.chartStyle}
								wheelArt={this.props.wheelArt}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showPlanetHouseInfo={this.props.showPlanetHouseInfo}
								showAstroMeaning={this.props.showAstroMeaning}
								hook={this.state.hook.dwadasamsa}
								dispatch={this.props.dispatch}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="占星地图" key="locastro">
							<FreezeSubTab active={tab === 'locastro'}>{()=>(
							<LocAstroMain
								value={this.props.chart}
								onChange={this.props.onChange}
								fields={this.props.fields}
								fieldsAry={this.props.fieldsAry}
								height={childHeight}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								hook={this.state.hook.locastro}
								dispatch={this.props.dispatch}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="重置盘" key="relocation">
							<FreezeSubTab active={tab === 'relocation'}>{()=>(
							<AstroRelocationLab
								value={this.props.chart}
								fields={this.props.fields}
								voidClassical={this.props.voidClassical}   /* 宿主链补传:此前断在辅盘,空亡古典义 / 仅本垣擢升互容 两档在派生盘页恒按关(会话态键,无 localStorage 兜底) */
								showOnlyRulExaltReception={this.props.showOnlyRulExaltReception}
								height={childHeight}
								chartStyle={this.props.chartStyle}
								wheelArt={this.props.wheelArt}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showPlanetHouseInfo={this.props.showPlanetHouseInfo}
								showAstroMeaning={this.props.showAstroMeaning}
								dispatch={this.props.dispatch}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="调波盘" key="harmonic">
							<FreezeSubTab active={tab === 'harmonic'}>{()=>(
							<AstroHarmonicLab
								value={this.props.chart}
								fields={this.props.fields}   /* 派生快照 meta 源:缺 fields → 挂载健康核对恒 unknown(换本命也不告警) */
								height={childHeight}
								chartStyle={this.props.chartStyle}
								wheelArt={this.props.wheelArt}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showAstroMeaning={this.props.showAstroMeaning}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="龙盘" key="draconic">
							<FreezeSubTab active={tab === 'draconic'}>{()=>(
							<AstroDraconicLab
								value={this.props.chart}
								fields={this.props.fields}   /* 同上:派生快照 meta 源 */
								height={childHeight}
								chartStyle={this.props.chartStyle}
								wheelArt={this.props.wheelArt}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showAstroMeaning={this.props.showAstroMeaning}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="骰子" key="otherbu">
							<FreezeSubTab active={tab === 'otherbu'}>{()=>(
							<OtherBuMain
								wheelArt={this.props.wheelArt}
								height={childHeight}
								fields={this.props.fields}
								fieldsAry={this.props.fieldsAry}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showAstroMeaning={this.props.showAstroMeaning}
								hook={this.state.hook.otherbu}
								dispatch={this.props.dispatch}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="卜卦盘" key="horary">
							<FreezeSubTab active={tab === 'horary'}>{()=>(
							<HoraryMain
								wheelArt={this.props.wheelArt}   /* 盘面美术 / 外环样式随「设置→星盘设置」全局变更(壳内订阅同步) */
								chartStyle={this.props.chartStyle}
								fields={this.props.fields}
								fieldsAry={this.props.fieldsAry}
								height={childHeight}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showAstroMeaning={this.props.showAstroMeaning}
								hook={this.state.hook.horary}
								dispatch={this.props.dispatch}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="择日盘" key="election">
							<FreezeSubTab active={tab === 'election'}>{()=>(
							<ElectionMain
								wheelArt={this.props.wheelArt}   /* 盘面美术 / 外环样式随「设置→星盘设置」全局变更(壳内订阅同步) */
								chartStyle={this.props.chartStyle}
								fields={this.props.fields}
								fieldsAry={this.props.fieldsAry}
								height={childHeight}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showAstroMeaning={this.props.showAstroMeaning}
								hook={this.state.hook.election}
								dispatch={this.props.dispatch}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="世俗盘" key="mundane">
							<FreezeSubTab active={tab === 'mundane'}>{()=>(
							<MundaneMain
								wheelArt={this.props.wheelArt}   /* 盘面美术 / 外环样式随「设置→星盘设置」全局变更(壳内订阅同步) */
								chartStyle={this.props.chartStyle}
								fields={this.props.fields}
								fieldsAry={this.props.fieldsAry}
								height={childHeight}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showAstroMeaning={this.props.showAstroMeaning}
								hook={this.state.hook.mundane}
								dispatch={this.props.dispatch}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="巴比伦" key="babylon">
							<FreezeSubTab active={tab === 'babylon'}>{()=>(
							<BabylonMain
								fields={this.props.fields}
								fieldsAry={this.props.fieldsAry}
								height={childHeight}
								chart={this.props.chart}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showAstroMeaning={this.props.showAstroMeaning}
								hook={this.state.hook.babylon}
								dispatch={this.props.dispatch}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="变换盘" key="transformchart">
							<FreezeSubTab active={tab === 'transformchart'}>{()=>(
							<AstroTransformLab
								value={this.props.chart}
								fields={this.props.fields}   /* 同上:派生快照 meta 源 */
								height={childHeight}
								chartStyle={this.props.chartStyle}
								wheelArt={this.props.wheelArt}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showAstroMeaning={this.props.showAstroMeaning}
							/>
							)}</FreezeSubTab>
						</TabPane>

						<TabPane tab="黄道制" key="zodiacsystems">
							<FreezeSubTab active={tab === 'zodiacsystems'}>{()=>(
							<AstroZodiacLab
								value={this.props.chart}
								fields={this.props.fields}   /* 同上:派生快照 meta 源 */
								height={childHeight}
								chartStyle={this.props.chartStyle}
								wheelArt={this.props.wheelArt}
								chartDisplay={this.props.chartDisplay}
								planetDisplay={this.props.planetDisplay}
								lotsDisplay={this.props.lotsDisplay}
								showAstroMeaning={this.props.showAstroMeaning}
							/>
							)}</FreezeSubTab>
						</TabPane>
					</Tabs>
					{this.renderQuickDock()}
				</div>
			</div>
		);
	}
}

export default AuxChartMain;
