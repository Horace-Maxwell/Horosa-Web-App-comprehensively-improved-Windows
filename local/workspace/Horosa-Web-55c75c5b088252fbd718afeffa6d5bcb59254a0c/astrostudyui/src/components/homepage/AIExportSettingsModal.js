// 页头「AI导出设置」弹窗:从 PageHeader 按职责拆出并懒加载 —— 连带 utils/aiExport 整套导出链(各技法快照选项 / 段清单 /
// 导出格式),首帧用不到,静态引着就整套进首屏(首屏字节预算 ⑥ / 首屏静态图合同 firstScreenStaticGraph)。
// 页头只留「开没开」与「第几次打开」两个状态;本件第一次打开时才载入,之后常驻(收起动画照常)。
// 行为与拆出前逐项相同:每次打开按当前设置与所在技法重新初始化、记下打开时的快照(取消 / 关闭回滚);
// 弹窗开着时每次改动即时落盘(导出实时预览);「保存设置」提示已保存。
import React from 'react';
import { message } from 'antd';
import {
	loadAIExportSettings,
	saveAIExportSettings,
	listAIExportTechniqueSettings,
	listAIExportTechniqueSettingGroups,
	getSectionGroupsForTechnique,
	getCurrentAIExportContext,
	getAIExportEffectiveSectionsForTechnique,
	AI_EXPORT_SETTINGS_VERSION,
} from '../../utils/aiExport';
import { XQButton, XQCheckItem, XQModal, XQSelect, XQSettingGroup, XQSettingRow, XQSwitch, XQToolbar } from '../xq-ui';
import styles from './PageHeader.less';

const Option = XQSelect.Option;

export default function AIExportSettingsModal({ open, openSeq, onClose, onAfterClose, wrapClassName }){
	const aiSettingVisible = !!open;
	// 拆出前这里是页头的显隐状态:弹窗内只会把它置关(取消 / 保存),置关 = 交还页头
	const setAiSettingVisible = (next)=>{ if(!next && typeof onClose === 'function'){ onClose(); } };
	// useState 实参每次渲染都急切求值:listAIExportTechniqueSettings 遍历全部技法并解析快照缓存,
	//   页头无 memo 且订阅整状态 → 任意盘面状态变化都白跑一遍。改惰性初始化(只在首帧算一次,返回值不变)。
	const [aiSettingData, setAiSettingData] = React.useState(()=>loadAIExportSettings());
	const aiSettingDataRef = React.useRef(aiSettingData);
	const aiSettingOpenedRef = React.useRef(null);   // 打开弹窗时的设置快照(取消回滚用)
	const awaitingInitDataRef = React.useRef(null);   // 这一次打开的初始化值,落到 state 之前不即时落盘
	// 技法清单遍历全部技法并解析快照缓存:不在挂上时急切求值,由每次打开的初始化(下方 useLayoutEffect,绘制前)算一次
	const [aiSettingTechs, setAiSettingTechs] = React.useState(()=>[]);
	const [aiSettingKey, setAiSettingKey] = React.useState('astrochart');

	// 分组只在弹窗打开时按 aiSettingTechs 算一次(此前 render 里直接调 listAIExportTechniqueSettingGroups(),
	//   弹窗开过一次后每次渲染都重算整套快照选项);数据真值仍是 aiSettingTechs。
	const aiSettingGroups = React.useMemo(()=>(aiSettingVisible ? listAIExportTechniqueSettingGroups(aiSettingTechs) : []), [aiSettingVisible, aiSettingTechs]);
	const currentSettingTech = aiSettingTechs.find((item)=>item.key === aiSettingKey) || null;
	const currentSettingOptions = currentSettingTech && currentSettingTech.options ? currentSettingTech.options : [];
	const currentSettingSupportsPlanetInfo = !!(currentSettingTech && currentSettingTech.supportsPlanetInfo);
	const currentSettingSupportsAstroMeaning = !!(currentSettingTech && currentSettingTech.supportsAstroMeaning);
	const currentSettingMeaningTitle = currentSettingTech && currentSettingTech.astroMeaningTitle
		? currentSettingTech.astroMeaningTitle
		: '占星注释（仅AI导出）：';
	const currentSettingMeaningCheckbox = currentSettingTech && currentSettingTech.astroMeaningCheckbox
		? currentSettingTech.astroMeaningCheckbox
		: '在对应分段输出星/宫/座/相/希腊点释义';
	const currentSettingSelected = (()=>{
		const sections = aiSettingData && aiSettingData.sections ? aiSettingData.sections : {};
		if(Array.isArray(sections[aiSettingKey])){
			return sections[aiSettingKey];
		}
		// 未自定义基底=有效段(剔默认关段),与挂载侧面板同源(AIAnalysisMain 同款)。
		// 否则默认关段谎报已勾,且用户取消任一普通段保存后默认关段被静默转显式开(机制第四点破口)。
		const effective = getAIExportEffectiveSectionsForTechnique(aiSettingKey, aiSettingData);
		if(Array.isArray(effective) && effective.length){
			return effective;
		}
		return currentSettingOptions.slice(0);
	})();
	const currentSettingPlanetInfo = (()=>{
		const map = aiSettingData && aiSettingData.planetInfo ? aiSettingData.planetInfo : {};
		const one = map && map[aiSettingKey] ? map[aiSettingKey] : null;
		if(!one){
			return {
				showHouse: 1,
				showRuler: 1,
			};
		}
		return {
			showHouse: one && (one.showHouse === 1 || one.showHouse === true) ? 1 : 0,
			showRuler: one && (one.showRuler === 1 || one.showRuler === true) ? 1 : 0,
		};
	})();
	const currentSettingAstroMeaning = (()=>{
		const map = aiSettingData && aiSettingData.astroMeaning ? aiSettingData.astroMeaning : {};
		const one = map && map[aiSettingKey] ? map[aiSettingKey] : null;
		return {
			enabled: one && (one.enabled === 1 || one.enabled === true) ? 1 : 0,
		};
	})();

	// 每次打开:按当前设置与所在技法重新初始化(拆出前 = 页头的 openAIExportSettings,逐行同)
	function initAIExportSettings(){
		const settings = loadAIExportSettings();
		const techs = listAIExportTechniqueSettings();
		const current = getCurrentAIExportContext();
		let key = techs.length ? techs[0].key : 'astrochart';
		if(current && current.key){
			const found = techs.find((item)=>item.key === current.key);
			if(found){
				key = found.key;
			}
		}
		awaitingInitDataRef.current = settings;   // 这一次打开的初始化值:落定之前不即时落盘(见下方落盘 effect)
		setAiSettingData(settings);
		setAiSettingTechs(techs);
		setAiSettingKey(key);
		// 记住打开时的设置:弹窗内每次改动即时落盘(下方 effect,供导出实时预览),
		// 「取消 / 关闭」须回滚到打开时的快照,否则以为放弃的改动已生效、「保存设置」形同虚设。
		try{ aiSettingOpenedRef.current = JSON.parse(JSON.stringify(settings)); }catch(e){ aiSettingOpenedRef.current = settings; }
	}

	function onAISettingCancel(){
		const snap = aiSettingOpenedRef.current;
		if(snap){
			const restored = saveAIExportSettings(snap);
			aiSettingDataRef.current = restored;
			setAiSettingData(restored);
		}
		setAiSettingVisible(false);
	}

	function onAISettingSave(){
		const saved = saveAIExportSettings(aiSettingDataRef.current);
		aiSettingDataRef.current = saved;
		setAiSettingData(saved);
		setAiSettingVisible(false);
		message.success('AI导出设置已保存');
	}

	function onAISettingOptionsChange(vals){
		const arr = Array.isArray(vals) ? vals.map((item)=>`${item}`) : [];
		setAiSettingData((prev)=>{
			const sections = {
				...(prev && prev.sections ? prev.sections : {}),
				[aiSettingKey]: arr,
			};
			const next = {
				...(prev || {}),
				version: AI_EXPORT_SETTINGS_VERSION,
				sections,
			};
			aiSettingDataRef.current = next;
			return next;
		});
	}

	function onAISettingToggleOption(item){
		const key = `${item}`;
		const selected = currentSettingSelected.indexOf(key) >= 0;
		const next = selected
			? currentSettingSelected.filter((rec)=>rec !== key)
			: currentSettingSelected.concat([key]);
		onAISettingOptionsChange(next);
	}

	// 全局导出偏好(格式 v1/v2 · PDF/Word 附页面截图):非 per-technique,随设置对象整体保存。
	function onAISettingPrefChange(patch){
		setAiSettingData((prev)=>{
			const next = {
				...(prev || {}),
				version: AI_EXPORT_SETTINGS_VERSION,
				prefs: { ...((prev && prev.prefs) || {}), ...(patch || {}) },
			};
			aiSettingDataRef.current = next;
			return next;
		});
	}

	function onAISettingSelectAll(){
		onAISettingOptionsChange(currentSettingOptions.slice(0));
	}

	function onAISettingClear(){
		onAISettingOptionsChange([]);
	}

	function onAISettingResetDefault(){
		setAiSettingData((prev)=>{
			const sections = {
				...(prev && prev.sections ? prev.sections : {}),
			};
			const planetInfo = {
				...(prev && prev.planetInfo ? prev.planetInfo : {}),
			};
			const astroMeaning = {
				...(prev && prev.astroMeaning ? prev.astroMeaning : {}),
			};
			delete sections[aiSettingKey];
			delete planetInfo[aiSettingKey];
			delete astroMeaning[aiSettingKey];
			const next = {
				...(prev || {}),
				version: AI_EXPORT_SETTINGS_VERSION,
				sections,
				planetInfo,
				astroMeaning,
			};
			aiSettingDataRef.current = next;
			return next;
		});
	}

	function onAISettingPlanetInfoChange(field, checked){
		setAiSettingData((prev)=>{
			const current = prev && prev.planetInfo && prev.planetInfo[aiSettingKey]
				? prev.planetInfo[aiSettingKey]
				: { showHouse: 1, showRuler: 1 };
			const nextOne = {
				showHouse: current.showHouse === 1 || current.showHouse === true ? 1 : 0,
				showRuler: current.showRuler === 1 || current.showRuler === true ? 1 : 0,
			};
			nextOne[field] = checked ? 1 : 0;
			const next = {
				...(prev || {}),
				version: AI_EXPORT_SETTINGS_VERSION,
				sections: {
					...(prev && prev.sections ? prev.sections : {}),
				},
				planetInfo: {
					...(prev && prev.planetInfo ? prev.planetInfo : {}),
					[aiSettingKey]: nextOne,
				},
				astroMeaning: {
					...(prev && prev.astroMeaning ? prev.astroMeaning : {}),
				},
			};
			aiSettingDataRef.current = next;
			return next;
		});
	}

	function onAISettingAstroMeaningChange(checked){
		setAiSettingData((prev)=>{
			const next = {
				...(prev || {}),
				version: AI_EXPORT_SETTINGS_VERSION,
				sections: {
					...(prev && prev.sections ? prev.sections : {}),
				},
				planetInfo: {
					...(prev && prev.planetInfo ? prev.planetInfo : {}),
				},
				astroMeaning: {
					...(prev && prev.astroMeaning ? prev.astroMeaning : {}),
					[aiSettingKey]: {
						enabled: checked ? 1 : 0,
					},
				},
			};
			aiSettingDataRef.current = next;
			return next;
		});
	}

	React.useEffect(()=>{
		aiSettingDataRef.current = aiSettingData;
	}, [aiSettingData]);

	// 开着即时落盘。重开那一拍:开着的这次渲染用的还是上一次关时的数据,初始化(layout effect 里 setState)触发同步重渲之前,
	// React 会先冲掉这一次的 passive effect —— 不拦就先把旧设置写回存储一次(弹窗关着时别处改过的设置被短暂盖掉、跨窗收到旧值)。
	// 等这一次打开的初始化值(awaitingInitDataRef)真正落到 state 上再开始落盘
	React.useEffect(()=>{
		if(!aiSettingVisible){
			return;
		}
		if(awaitingInitDataRef.current){
			if(aiSettingData !== awaitingInitDataRef.current){ return; }
			awaitingInitDataRef.current = null;
		}
		saveAIExportSettings(aiSettingData);
	}, [aiSettingData, aiSettingVisible]);

	// 每次打开(openSeq 递增)在绘制前初始化:第一次打开时本件刚挂上,同样走这里。初始化函数经 ref 取最新一份(只按开 / 第几次开触发)
	const initRef = React.useRef(initAIExportSettings);
	initRef.current = initAIExportSettings;
	React.useLayoutEffect(()=>{
		if(open){ initRef.current(); }
	}, [open, openSeq]);

	return (
		<XQModal
			title="AI导出设置"
			open={aiSettingVisible}
			afterClose={onAfterClose}   /* 关完把焦点交回打开它的「设置」按钮(页头给) */
			wrapClassName={wrapClassName}   /* 页头据此认「正在收起的是这一个弹窗」 */
			onCancel={onAISettingCancel}
			width={640}
			footer={(
				<XQToolbar className={styles.aiSettingFooter}>
					<XQButton size="small" onClick={onAISettingCancel}>取消</XQButton>
					<XQButton size="small" variant="primary" onClick={onAISettingSave}>保存设置</XQButton>
				</XQToolbar>
			)}
		>
			{/* 与星盘设置抽屉同一套设置语法:组卡 + 行(文字在左、开关在右)+ 勾选格 */}
			<div className={`horosa-setting-body ${styles.aiSettingModal}`}>
				<XQSettingGroup title="通用（全部技法）">
					<XQSettingRow
						label="新版导出格式 v2（表格化排版）"
						hint="关闭 = 经典 v1 格式"
						control={(
							<XQSwitch
								size="small"
								checked={(aiSettingData && aiSettingData.prefs && aiSettingData.prefs.format) === 'v2'}
								onChange={(on)=>onAISettingPrefChange({ format: on ? 'v2' : 'v1' })}
							/>
						)}
					/>
					<XQSettingRow
						label="PDF/Word 附当前页面截图"
						hint="导出 PDF、Word 时把当前页面的截图附在正文前"
						control={(
							<XQSwitch
								size="small"
								checked={!(aiSettingData && aiSettingData.prefs && aiSettingData.prefs.attachScreenshot === false)}
								onChange={(on)=>onAISettingPrefChange({ attachScreenshot: !!on })}
							/>
						)}
					/>
					{/* 图例只在 v2 格式下拼装:v1 时整行置灰并注明,免「开了不带图例」的哑弹。 */}
					<XQSettingRow
						data-ai-export-legend="1"
						label="附「图例」术语速查"
						badge={(aiSettingData && aiSettingData.prefs && aiSettingData.prefs.format) !== 'v2' ? '仅 v2 格式' : null}
						hint="紫微 / 八字 / 星盘的术语对照;随新版 v2 格式拼装,经典 v1 格式不带图例"
						disabled={(aiSettingData && aiSettingData.prefs && aiSettingData.prefs.format) !== 'v2'}
						control={(
							<XQSwitch
								size="small"
								disabled={(aiSettingData && aiSettingData.prefs && aiSettingData.prefs.format) !== 'v2'}
								checked={!!(aiSettingData && aiSettingData.prefs && aiSettingData.prefs.legend === true)}
								onChange={(on)=>onAISettingPrefChange({ legend: !!on })}
							/>
						)}
					/>
					{/* 命主实况:当前命盘本人填写的问卷与断事日志等,缺省不附;只附在这张命盘本人的导出上 */}
					<XQSettingRow
						data-ai-export-subject-facts="1"
						label="附「命主实况」"
						hint="当前载入的是已存命盘时,把你为这张盘填写的「命主实况」附在导出末尾;卜卦、择日、占卜术数等导出不附"
						control={(
							<XQSwitch
								size="small"
								checked={!!(aiSettingData && aiSettingData.prefs && aiSettingData.prefs.subjectFacts === true)}
								onChange={()=>onAISettingPrefChange({ subjectFacts: !(aiSettingData && aiSettingData.prefs && aiSettingData.prefs.subjectFacts === true) })}
							/>
						)}
					/>
				</XQSettingGroup>
				<XQSettingGroup
					title="导出分段"
					hint={currentSettingOptions.length ? `${currentSettingOptions.filter((item)=>currentSettingSelected.indexOf(item) >= 0).length} / ${currentSettingOptions.length}` : null}
					extra={(
						<React.Fragment>
							<button type="button" className="xq-setting-group-action" onClick={onAISettingSelectAll}>全选</button>
							<button type="button" className="xq-setting-group-action" onClick={onAISettingClear}>清空</button>
							<button type="button" className="xq-setting-group-action" onClick={onAISettingResetDefault}>恢复默认</button>
						</React.Fragment>
					)}
				>
					<XQSettingRow
						label="选择技法"
						hint="每个技法各记一份勾选"
						control={(
							<XQSelect
								size='small'
								style={{width: 280}}
								value={aiSettingKey}
								showSearch
								optionFilterProp='children'
								onChange={(val)=>setAiSettingKey(val)}
							>
								{/* 73 项按术数域分组(+搜索);数据仍以 aiSettingTechs 为真值,分组只是展示。 */}
								{aiSettingGroups.map((group)=>(
									<XQSelect.OptGroup key={group.title} label={group.title}>
										{group.items.map((item)=>(
											<Option key={item.key} value={item.key}>{item.label}</Option>
										))}
									</XQSelect.OptGroup>
								))}
							</XQSelect>
						)}
					/>
					{currentSettingOptions.length ? (()=>{
						// 厚技法(印占/三式)段清单按 tab 语义两级分组渲染;无规则技法平铺现状。纯展示层,存储零变更。
						const sectionGroups = getSectionGroupsForTechnique(aiSettingKey, currentSettingOptions);
						const renderChecks = (items)=>(
							<div className="xq-setting-checks">
								{items.map((item)=>(
									<XQCheckItem
										key={item}
										compact
										checked={currentSettingSelected.indexOf(item) >= 0}
										onClick={()=>onAISettingToggleOption(item)}
									>
										{item}
									</XQCheckItem>
								))}
							</div>
						);
						return (
							<div className={styles.aiSettingChecks}>
								{!sectionGroups ? (
									<div className="xq-setting-block">{renderChecks(currentSettingOptions)}</div>
								) : sectionGroups.map((group)=>(
									<div key={group.title} className="xq-setting-block">
										<div className="xq-setting-subtitle">{group.title}</div>
										{renderChecks(group.items)}
									</div>
								))}
							</div>
						);
					})() : (
						<div className="xq-setting-note">当前技法暂未检测到可选分段，请先在该技法完成一次排盘后再设置。</div>
					)}
				</XQSettingGroup>
				{currentSettingSupportsPlanetInfo ? (
					<XQSettingGroup title="星曜后天信息">
						<XQSettingRow
							label="显示星曜宫位"
							control={(
								<XQSwitch
									size="small"
									checked={currentSettingPlanetInfo.showHouse === 1}
									onChange={(on)=>onAISettingPlanetInfoChange('showHouse', !!on)}
								/>
							)}
						/>
						<XQSettingRow
							label="显示星曜主宰宫"
							control={(
								<XQSwitch
									size="small"
									checked={currentSettingPlanetInfo.showRuler === 1}
									onChange={(on)=>onAISettingPlanetInfoChange('showRuler', !!on)}
								/>
							)}
						/>
					</XQSettingGroup>
				) : null}
				{currentSettingSupportsAstroMeaning ? (
					<XQSettingGroup title={currentSettingMeaningTitle}>
						<XQSettingRow
							label={currentSettingMeaningCheckbox}
							control={(
								<XQSwitch
									size="small"
									checked={currentSettingAstroMeaning.enabled === 1}
									onChange={(on)=>onAISettingAstroMeaningChange(!!on)}
								/>
							)}
						/>
					</XQSettingGroup>
				) : null}
			</div>
		</XQModal>
	);
}
