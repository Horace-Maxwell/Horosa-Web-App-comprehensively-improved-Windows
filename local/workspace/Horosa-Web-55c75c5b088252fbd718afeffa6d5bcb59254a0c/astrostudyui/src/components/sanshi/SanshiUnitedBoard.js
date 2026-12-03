// [择日概览·三式] 三式合一盘·实例无关共享渲染 —— 从 SanShiUnitedMain 机械迁出
// renderTop/renderMiddle/renderBottom 及五个子绘制(JSX 逐节点不变;this.state/props → props 解构,
// outerDataCache 单槽缓存 → useMemo 同语义)。主页经薄壳传实例态;择日概览浮窗自装 props
// (fetchChart + fetchQimenPan/normalizeKinqimenData + buildLiuRengLayout/buildKeData/buildSanChuan
// 全同源函数,零平行实现)。盘面样式/结构改这里(单源)。
// 工具函数直接从三式页的子模块(./main/*)取,不再经页面门面 —— 页面 import 本组件、本组件不 import 页面,两者不成环。
import React, { Fragment, useMemo, useLayoutEffect, useRef, useState } from 'react';
import { createDeferredResizeObserver } from '../../utils/deferredResizeObserver';
import { leapPrefix } from '../../utils/lunarText';
import styles from './SanShiUnitedMain.less';
import { buildLiuRengHouseTipObj, buildLiuRengShenTipObj } from '../liureng/LRShenJiangDoc';
import { tianJiangShortAttrs } from '../liureng/LRConst';
import { buildQimenXiangTipObj } from '../dunjia/QimenXiangDoc';
import { qimenGlyphScriptAttrs } from '../dunjia/DunJiaCalc';
import { QimenCellOverlay, QimenJianChuMark } from '../dunjia/QimenCellOverlay';
import { sanshiCellGeometry, sanshiSideGeometry, sanshiCenterGeometry, sanshiCenterMetrics, SANSHI_SIDE_UNITS } from '../dunjia/qimenCellLayout';
import { jianChuRing } from '../../utils/jianChu';
import { getDeclaredZoom } from '../../utils/zoomDomain';
import { isMeaningEnabled, wrapWithMeaning } from '../astro/AstroMeaningPopover';
import { safe, clamp } from '../dunjia/qimenPageShared';
import { fmtDirect, fmtSolar, fmtLunar, getChartYue, getOuterChartKey, getGanzhiParts, shortTianJiang, splitGanZhi } from './main/format';
import { buildOuterData, buildShenShaMap, buildPillarFromPan, getOuterLabelLayout, getOuterStarsLayout, padOuterStarsRow } from './main/outerRing';
import { buildSanshiWeakSolid, computeSanshiXun } from './main/liureng';
import { buildOuterBranchMeaningTip, buildOuterHouseMeaningTip, buildOuterStarMeaningTip, toQimenMeaningTip } from './main/meaningTips';
import { LIURENG_RING_LAYOUT, OUTER_RING_LAYOUT, QIMEN_CORNER_PALACES, QIMEN_RING_POSITIONS, WEAK_SOLID_POS } from './main/options';

// 上下信息盒的设计宽(与样式 .topBox / .bottomBox 的 min-width 同值):栏宽放不下时整体等比缩到栏宽,不再撑出横向滚动条。
export const SANSHI_INFO_DESIGN_W = 560;
// 盘面绘制的设计下限:盘边长小于它时按它排版,再整体等比缩小(格内字与格线同比,不会叠成一团)。
export const SANSHI_BOARD_DESIGN_MIN = 360;

// 把子块按设计宽排版、再等比缩到 width:放得下(width ≥ 设计宽或未给 width)时原样返回子块 —— 常规档逐像素不变。
// 缩放用 transform(不改布局域,浮层定位读 rect 照常成立);外框高度 = 子块布局高 × 比例(量自己的子块,子块高不依赖外框 → 无回环)。
function ScaleToWidth({ width, designWidth, children }){
	const innerRef = useRef(null);
	const [innerH, setInnerH] = useState(0);
	const k = width > 0 && width < designWidth ? width / designWidth : 1;
	useLayoutEffect(()=>{
		if(k >= 1){ return undefined; }
		const el = innerRef.current;
		if(!el){ return undefined; }
		const read = ()=>{ const h = el.offsetHeight; setInnerH((prev)=>(Math.abs(prev - h) >= 1 ? h : prev)); };
		read();
		const ro = createDeferredResizeObserver(read);
		if(ro){ ro.observe(el); }
		return ()=>{ if(ro){ ro.disconnect(); } };
	}, [k]);
	if(k >= 1){
		return children;
	}
	return (
		<div className={styles.scaleBox} style={{ width, height: innerH ? innerH * k : undefined }}>
			<div ref={innerRef} style={{ width: designWidth, transform: `scale(${k})`, transformOrigin: '0 0' }}>
				{children}
			</div>
		</div>
	);
}

// props: { chartWrap, dunjia, lrLayout, keData, sanChuan, nongli, liureng, fields, displaySolarTime,
//          outerCoord?, ascRaMode?, showWeakSolid?, showAstroMeaning?, showJianChu?, boardSize?, fitWidth? }
export default function SanshiUnitedBoard(props){
	const { chartWrap, dunjia, lrLayout, keData, sanChuan, nongli, liureng, fields, displaySolarTime,
		showAstroMeaning } = props;
	const outerCoord = props.outerCoord || 'ecliptic';
	const ascRaMode = props.ascRaMode;   // 外圈赤道分宫的上升取法(不传 = 改进 / 真赤经)
	const showWeakSolid = props.showWeakSolid !== undefined ? props.showWeakSolid : true;
	// 十二建星(左栏「十二建星」开):外圈每个地支旁挂它这个月所值的建星,日值那一支加框;不传 = 不出(择日概览浮窗)
	const jianChuGz = dunjia && dunjia.ganzhi;
	const jianChuDate = dunjia && dunjia.dateStr;
	const jianChuZone = dunjia && dunjia.zone;
	const showJianChu = !!props.showJianChu;
	const jianChu = useMemo(()=>(showJianChu ? jianChuRing(jianChuGz, jianChuDate, jianChuZone) : null), [showJianChu, jianChuGz, jianChuDate, jianChuZone]);
	const boardSize = props.boardSize || 720;
	// 主页传中栏可用宽(择日概览浮窗不传 = 不缩)
	const fitWidth = Number(props.fitWidth) || 0;
	const astroChartTop = chartWrap && chartWrap.chart ? chartWrap.chart : null;
	const outerChartKey = getOuterChartKey(chartWrap);
	// 单槽缓存同语义:chartKey/coord 变才重算
	const outerData = useMemo(()=>buildOuterData(astroChartTop, outerCoord, ascRaMode), [outerChartKey, outerCoord, ascRaMode]);

	function renderTop(boardSize){
		// nongli/liureng/dunjia/displaySolarTime 来自组件 props(解构见组件体)
		// fields 由薄壳按主页原分支(hasPlotted?plottedFields:activeFields)算好直供
		const solar = fmtSolar(fields, dunjia, nongli, displaySolarTime);
		const direct = fmtDirect(fields);
		const pillars = [
			{ label: '年', gz: buildPillarFromPan(dunjia, 'year') },
			{ label: '月', gz: buildPillarFromPan(dunjia, 'month') },
			{ label: '日', gz: buildPillarFromPan(dunjia, 'day') },
			{ label: '时', gz: buildPillarFromPan(dunjia, 'time') },
		];
		const chartWrapLocal = chartWrap;
		const astroChart = chartWrapLocal && chartWrapLocal.chart ? chartWrap.chart : null;
		const yuejiang = (liureng && liureng.yue) || getChartYue(astroChart) || '--';
		const nianming = (liureng && liureng.nianMing) || ((dunjia && dunjia.ganzhi && dunjia.ganzhi.year) ? dunjia.ganzhi.year.substring(1, 2) : '--');
		const shenShaMap = buildShenShaMap(dunjia);
		const names = ['驿马', '日德', '幕贵', '日禄', '天马', '破碎'];
		const values = [
			(dunjia && dunjia.yiMa && dunjia.yiMa.yimaZhi) ? dunjia.yiMa.yimaZhi : '—',
			safe(shenShaMap['日德'], '—'),
			safe(shenShaMap['幕贵'], '—'),
			safe(shenShaMap['日禄'], '—'),
			safe(shenShaMap['天马'], '—'),
			safe(shenShaMap['破碎'], '—'),
		];
		const dateText = direct.date || solar.date || '---- -- --';
		const directHm = direct.hm || '--:--';
		const solarHm = solar.hm || '--:--';
		// 闰月:历法服务回的月名不带「闰」(另给 leap),本地历算回的已带 —— 单源 leapPrefix 只在缺时补
		const lunarText = (nongli && (nongli.month || nongli.day) ? `${leapPrefix(nongli)}${safe(nongli.month)}${safe(nongli.day)}` : '') || fmtLunar(nongli) || '农历--';
		return (
			<div className={styles.topBox} style={{ width: boardSize, maxWidth: '100%' }}>
				<div className={styles.topLeft}>
					<div className={styles.datePanel}>
						<div className={styles.dateRow}>
							<div className={styles.dateLabel}>农历</div>
							<div className={styles.dateValue}>
								<span className={styles.dateMainText}>{lunarText}</span>
								<span className={styles.dateMetaText}>
									<span className={styles.dateMetaLabel}>直接时间</span>
									<span className={styles.dateMetaValue}>{directHm}</span>
								</span>
							</div>
						</div>
						<div className={styles.dateRow}>
							<div className={styles.dateLabel}>日期</div>
							<div className={styles.dateValue}>
								<span className={styles.dateMainText}>{dateText}</span>
								<span className={styles.dateMetaText}>
									<span className={styles.dateMetaLabel}>真太阳时</span>
									<span className={styles.dateMetaValue}>{solarHm}</span>
								</span>
							</div>
						</div>
					</div>

					<div className={styles.pillarArea}>
						<div className={styles.pillarLeft}>
							<div className={styles.pillarBlocks}>
								{pillars.map((item)=>{
									const parts = getGanzhiParts(item.gz);
									return (
										<div className={styles.pillarBox} key={`pillar_${item.label}`}>
											<div className={styles.pillarGan}>{parts.gan}</div>
											<div className={styles.pillarZhi}>{parts.zhi}</div>
										</div>
									);
								})}
							</div>
							<div className={styles.pillarTags}>
								{pillars.map((item)=>(
									<div key={`ptag_${item.label}`} className={styles.pillarTagDot}>{item.label}</div>
								))}
							</div>
						</div>
						<div className={styles.metaPairWrap}>
							<div className={styles.metaPair}>
								<div className={styles.metaTitle}>月将</div>
								<div className={styles.metaValue}>{yuejiang}</div>
							</div>
							<div className={styles.metaPair}>
								<div className={styles.metaTitle}>年命</div>
								<div className={styles.metaValue}>{nianming}</div>
							</div>
						</div>
					</div>
				</div>
				<div className={styles.ssBox}>
					<div className={styles.ssCol}>
						{names.map((n)=>(
							<div className={styles.ssItem} key={`ssn_${n}`}>{n}</div>
						))}
					</div>
					<div className={styles.ssCol}>
						{values.map((v, idx)=>(
							<div className={styles.ssValue} key={`ssv_${names[idx]}`}>{v}</div>
						))}
					</div>
				</div>
			</div>
		);
	}

	function renderOuterMarks(outerData, midFont, boardSize){
		// 外圈文字按盘面尺寸连续缩放，避免在小窗口被最小字号“卡住”。
		const scale = clamp((boardSize || 600) / 600, 0.62, 1.35);
		const houseFont = clamp(Math.round(18 * scale), 10, 34);
		const branchFont = clamp(Math.round(17 * scale), 9, 32);
		const starFont = clamp(Math.round(16 * scale), 9, 30);
		const showMeaning = isMeaningEnabled(showAstroMeaning);
		// 七政四余式「虚实」红绿点(八字源:四柱地支定实/四柱旬空推虚);仅 showWeakSolid 开启时算,默认显示。
		const weakSolidMap = showWeakSolid ? buildSanshiWeakSolid(dunjia) : null;
		return OUTER_RING_LAYOUT.map((item)=>{
			const houses = outerData.housesByBranch[item.branch] || [];
			const stars = outerData.starsByBranch[item.branch] || [];
			const starsFull = outerData.starsByBranchFull && outerData.starsByBranchFull[item.branch]
				? outerData.starsByBranchFull[item.branch]
				: [];
			const starsMeta = outerData.starsByBranchMeta && Array.isArray(outerData.starsByBranchMeta[item.branch]) && outerData.starsByBranchMeta[item.branch].length
				? outerData.starsByBranchMeta[item.branch]
				: stars.map((txt, idx)=>({
					shortTxt: txt,
					fullTxt: starsFull[idx] || txt,
					objId: null,
				}));
			const starsLayout = getOuterStarsLayout(item.branch, starFont);
			const starRows = [];
			for(let i=0; i<starsMeta.length; i += starsLayout.perRow){
				const row = starsMeta.slice(i, i + starsLayout.perRow);
				const paddedRow = padOuterStarsRow(row, starsLayout.perRow, starsLayout.rowJustify);
				starRows.push(paddedRow);
			}
			const houseTxt = houses.length ? houses.join('/') : '';
			const houseMeaning = buildOuterHouseMeaningTip(houses);
			const labelLayout = getOuterLabelLayout(item.branch, houseFont);
			const branchMeaning = buildOuterBranchMeaningTip(item.branch);
			return (
				<div
					key={`outer_${item.branch}`}
					className={`${styles.outerCell} ${styles[`outerCell_${item.side}`]}`}
					style={{
						left: `${item.x0}%`,
						top: `${item.y0}%`,
						width: `${item.x1 - item.x0}%`,
						height: `${item.y1 - item.y0}%`,
					}}
				>
					{wrapWithMeaning(
						<span
							className={`${styles.outerLabel} ${styles.outerHouse}`}
							data-meaning-placement="top"
							style={{
								fontSize: houseFont,
								lineHeight: `${houseFont}px`,
								...labelLayout.house,
							}}
						>
							{houseTxt}
						</span>,
						showMeaning,
						houseMeaning
					)}
					{jianChu && jianChu.byZhi[item.branch] ? (()=>{
						// 建星挂在地支同一行、朝地支锚定角的反方向长(地支靠右锚 → 建星在左,靠左锚 → 在右)。四边一律横排:
						// 左右两边的星体是竖着一列排在地支上 / 下方的,竖挂会挤进星体列;地支那一行只有地支,横着放不占星体的地方
						const anchor = labelLayout.branch || {};
						const before = anchor.right !== undefined;
						const mark = <QimenJianChuMark item={jianChu.byZhi[item.branch]} fontSize={Math.max(9, Math.round(branchFont * 0.88))} />;
						return (
							<span className={`${styles.outerLabel} ${styles.outerBranchGroup}`} style={{ ...anchor }}>
								{before ? mark : null}
								{wrapWithMeaning(
									<span
										className={styles.outerBranch}
										data-meaning-placement="top"
										style={{ fontSize: branchFont, lineHeight: `${branchFont}px` }}
									>
										{item.branch}
									</span>,
									showMeaning,
									branchMeaning
								)}
								{before ? null : mark}
							</span>
						);
					})() : wrapWithMeaning(
						<span
							className={`${styles.outerLabel} ${styles.outerBranch}`}
							data-meaning-placement="top"
							style={{
								fontSize: branchFont,
								lineHeight: `${branchFont}px`,
								...labelLayout.branch,
							}}
						>
							{item.branch}
						</span>,
						showMeaning,
						branchMeaning
					)}
						{(()=>{
							// 虚实红绿点:贴该地支宫格「朝盘心」一侧逐宫定位(WEAK_SOLID_POS);红=虚/绿=实,色同七政四余。
							const ws = weakSolidMap && weakSolidMap[item.branch];
							if(!ws || (!ws.weak && !ws.solid)){ return null; }
							const dotR = clamp(Math.round(4.5 * scale), 4, 8);
							const dots = [];
							if(ws.solid){ dots.push({ k: 'solid', c: 'var(--moira-green, #008000)', t: `实${ws.solidPillars.join('')}` }); }
							if(ws.weak){ dots.push({ k: 'weak', c: 'var(--moira-red, #ff0000)', t: `虚${ws.weakPillars.join('')}` }); }
							return (
								<span className={styles.outerWeakSolid} style={WEAK_SOLID_POS[item.branch] || { top: 2, right: 3 }} title={dots.map((d)=>d.t).join(' ')}>
									{dots.map((d)=>(<i key={d.k} className={styles.outerWeakSolidDot} style={{ width: dotR, height: dotR, background: d.c }} />))}
								</span>
							);
						})()}
						{starsMeta.length ? (
							<div
								className={styles.outerStars}
								style={{
									fontSize: starFont,
									lineHeight: `${Math.round(starFont * 1.12)}px`,
									...starsLayout.style,
								}}
							>
								{starRows.map((row, idx)=>(
									<div
										key={`outer_star_row_${item.branch}_${idx}`}
										className={styles.outerStarsRow}
										style={{ justifyContent: starsLayout.rowJustify }}
									>
											{row.map((star, rowIdx)=>(
												star
													? (
														<span key={`outer_star_wrap_${item.branch}_${idx}_${rowIdx}`}>
															{wrapWithMeaning(
																<span
																	className={styles.outerStarItem}
																	data-meaning-placement="top"
																	style={{ fontSize: starFont, lineHeight: `${Math.round(starFont * 1.12)}px` }}
																>
																	{safe(star.shortTxt, '')}
																</span>,
																showMeaning,
																buildOuterStarMeaningTip(star)
															)}
														</span>
													)
													: (
														<span
															key={`outer_star_pad_${item.branch}_${idx}_${rowIdx}`}
															className={`${styles.outerStarItem} ${styles.outerStarPlaceholder}`}
															style={{ fontSize: starFont, lineHeight: `${Math.round(starFont * 1.12)}px` }}
														>
															占位
														</span>
													)
											))}
										</div>
									))}
							</div>
						) : null}
					</div>
			);
		});
	}

	function renderLiuRengMarks(layout, midFont, boardSize){
		if(!layout || !layout.downZi || !layout.upZi || !layout.houseTianJiang){
			return null;
		}
		const showMeaning = isMeaningEnabled(showAstroMeaning);
		const scale = clamp((boardSize || 600) / 600, 0.62, 1.35);
		return layout.downZi.map((branch, idx)=>{
			const pos = LIURENG_RING_LAYOUT[branch];
			if(!pos){
				return null;
			}
			const up = layout.upZi[idx] || '';
			const jiang = layout.houseTianJiang[idx] || '';
			const god = shortTianJiang(layout.houseTianJiang[idx] || '');
			const godAttrs = tianJiangShortAttrs(layout.houseTianJiang[idx] || '');
			const shenTip = buildLiuRengShenTipObj(up);
			const jiangTip = buildLiuRengHouseTipObj(jiang, up, branch);
			const isCardinal = pos.kind === 'cardinal';
			// 六壬圈字体随盘面连续缩放：四正位略大于角位。
			const font = isCardinal
				? clamp(Math.round(20 * scale), 10, 36)
				: clamp(Math.round(18 * scale), 9, 34);
			if(!isCardinal){
				const leftNum = parseFloat(`${pos.left}`) || 50;
				const topNum = parseFloat(`${pos.top}`) || 50;
				const dx = leftNum - 50;
				const dy = topNum - 50;
				const len = Math.sqrt(dx * dx + dy * dy) || 1;
				const ux = dx / len;
				const uy = dy / len;
				// 角三角：地支远离中心，神将靠近中心；使用径向分离保证可读。
				// outerShift 由 3.1 调小到 2.0(仅此一处改动):重心到两条直角边各约 3.7%,
				// 原值外推后只剩 0.6%≈4.7px,而角位字半宽约 10.5px ⇒ 字压出外框(用户实圈)。
				// 调小后余量 1.7%≈13.2px,字不再压框;与神将的分离仍有 4.5%≈35px(字宽 21px)，不叠字。
				const outerShift = 2.0;
				const innerShift = 2.5;
				const ziLeft = `${leftNum + (ux * outerShift)}%`;
				const ziTop = `${topNum + (uy * outerShift)}%`;
				const godLeft = `${leftNum - (ux * innerShift)}%`;
				const godTop = `${topNum - (uy * innerShift)}%`;
				return [
					<Fragment key={`lr_zi_wrap_${branch}_${idx}`}>
						{wrapWithMeaning(
							<div
								className={`${styles.lrMark} ${styles.lrMarkZiItem}`}
								data-meaning-placement="top"
								style={{
									left: ziLeft,
									top: ziTop,
									fontSize: font,
									lineHeight: `${font}px`,
									transform: 'translate(-50%, -50%)',
								}}
							>
								{up}
							</div>,
							showMeaning,
							shenTip
						)}
					</Fragment>,
					<Fragment key={`lr_god_wrap_${branch}_${idx}`}>
						{wrapWithMeaning(
							<div
								className={`${styles.lrMark} ${styles.lrMarkGodItem}`}
								data-meaning-placement="top"
								style={{
									left: godLeft,
									top: godTop,
									fontSize: font,
									lineHeight: `${font}px`,
									transform: 'translate(-50%, -50%)',
								}}
								{...godAttrs}
							>
								{god}
							</div>,
							showMeaning,
							jiangTip
						)}
					</Fragment>,
				];
			}
			const leftNum = parseFloat(`${pos.left}`) || 50;
			const topNum = parseFloat(`${pos.top}`) || 50;
			const dx = leftNum - 50;
			const dy = topNum - 50;
			const len = Math.sqrt(dx * dx + dy * dy) || 1;
			const ux = dx / len;
			const uy = dy / len;
			const tx = -uy;
			const ty = ux;
			// 规则：地支始终远离中心，神将始终靠近中心；二者分开独立定位。
			const outerShift = isCardinal
				? Math.max(12, Math.round(font * 0.66))
				: Math.max(12, Math.round(font * 0.68));
			const innerShift = isCardinal
				? Math.max(10, Math.round(font * 0.54))
				: Math.max(9, Math.round(font * 0.54));
			const tangentShift = isCardinal ? 0 : Math.max(6, Math.round(font * 0.38));
			const ziShiftX = Math.round((ux * outerShift) + (tx * tangentShift));
			const ziShiftY = Math.round((uy * outerShift) + (ty * tangentShift));
			const godShiftX = Math.round((-ux * innerShift) - (tx * tangentShift));
			const godShiftY = Math.round((-uy * innerShift) - (ty * tangentShift));
			const ziTransform = `translate(calc(-50% + ${ziShiftX}px), calc(-50% + ${ziShiftY}px))`;
			const godTransform = `translate(calc(-50% + ${godShiftX}px), calc(-50% + ${godShiftY}px))`;
			return [
				<Fragment key={`lr_zi_wrap_${branch}_${idx}`}>
					{wrapWithMeaning(
						<div
							className={`${styles.lrMark} ${styles.lrMarkZiItem}`}
							data-meaning-placement="top"
							style={{
								left: pos.left,
								top: pos.top,
								fontSize: font,
								lineHeight: `${font}px`,
								transform: ziTransform,
							}}
						>
							{up}
						</div>,
						showMeaning,
						shenTip
					)}
				</Fragment>,
				<Fragment key={`lr_god_wrap_${branch}_${idx}`}>
					{wrapWithMeaning(
						<div
							className={`${styles.lrMark} ${styles.lrMarkGodItem}`}
							data-meaning-placement="top"
							style={{
								left: pos.left,
								top: pos.top,
								fontSize: font,
								lineHeight: `${font}px`,
								transform: godTransform,
							}}
							{...godAttrs}
						>
							{god}
						</div>,
						showMeaning,
						jiangTip
					)}
				</Fragment>,
			];
		});
	}

	function renderQimenBlock(palaceNum, qimenMap, midFont, boardSize, shrink = 1){
		const cell = qimenMap[palaceNum] || {};
		const pos = QIMEN_RING_POSITIONS[palaceNum];
		if(!pos){
			return null;
		}
		// 以宫格可用空间为准缩放，优先避免门框压住四角干神星。
		const size = boardSize || 600;
		const qScale = clamp(size / 600, 0.62, 1.28);
		const ringCellPx = size * 0.111;
		const qimenFont = clamp(Math.round(19 * qScale), 10, 28);
		const doorMaxByCell = Math.round(ringCellPx * 0.34);
		const doorSize = clamp(Math.round(22 * qScale), 9, doorMaxByCell);
		const doorFont = clamp(Math.round(doorSize * 0.68), 8, Math.max(8, doorSize - 4));
		const doorBorder = clamp(Math.round(1.1 * qScale * 10) / 10, 0.8, 1.6);
		const isCorner = QIMEN_CORNER_PALACES.has(palaceNum);
		const showMeaning = isMeaningEnabled(showAstroMeaning);
		const tianGanTip = toQimenMeaningTip(buildQimenXiangTipObj('stem', safe(cell.tianGan, '')));
		const godTip = toQimenMeaningTip(buildQimenXiangTipObj('god', safe(cell.god, '')));
		const diGanTip = toQimenMeaningTip(buildQimenXiangTipObj('stem', safe(cell.diGan, '')));
		const starTip = toQimenMeaningTip(buildQimenXiangTipObj('star', safe(cell.tianXing, '')));
		const doorTip = toQimenMeaningTip(buildQimenXiangTipObj('door', safe(cell.door, '')));
		return (
			<div
				key={`qm_${palaceNum}`}
				className={`${styles.qmBlock}${isCorner ? ` ${styles.qmBlockCorner}` : ''}`}
				style={{ left: pos.left, top: pos.top }}
			>
				<div className={styles.qmRingCell} />
				{wrapWithMeaning(
					<div className={styles.qmTianGan} data-meaning-placement="top" style={{ fontSize: qimenFont, lineHeight: `${qimenFont}px` }}>{safe(cell.tianGan, ' ')}</div>,
					showMeaning,
					tianGanTip
				)}
				{wrapWithMeaning(
					<div className={styles.qmGod} data-meaning-placement="top" style={{ fontSize: qimenFont, lineHeight: `${qimenFont}px` }}>{safe(cell.god, ' ')}</div>,
					showMeaning,
					godTip
				)}
				{wrapWithMeaning(
					<div className={styles.qmDiGan} data-meaning-placement="top" style={{ fontSize: qimenFont, lineHeight: `${qimenFont}px` }}>{safe(cell.diGan, ' ')}</div>,
					showMeaning,
					diGanTip
				)}
				{wrapWithMeaning(
					<div className={styles.qmStar} data-meaning-placement="top" {...qimenGlyphScriptAttrs('star', cell.tianXing)} style={{ fontSize: qimenFont, lineHeight: `${qimenFont}px`, ...(cell.isJinhan && cell.jinhanStarJi ? { color: cell.jinhanStarJi === '吉' ? '#c41e28' : (cell.jinhanStarJi === '凶' ? 'var(--horosa-text, #1f1f1f)' : 'var(--horosa-muted, #8c8c8c)') } : {}) }}>{safe(cell.tianXing, ' ')}</div>,
					showMeaning,
					starTip
				)}
				{wrapWithMeaning(
					<div
						className={styles.qmDoorBox}
						data-meaning-placement="top"
						style={{ width: doorSize, height: doorSize, borderWidth: doorBorder }}
					>
						<div className={styles.qmDoor} {...qimenGlyphScriptAttrs('door', cell.door)} style={{ fontSize: doorFont, lineHeight: `${doorFont}px` }}>{safe(cell.door, ' ')}</div>
					</div>,
					showMeaning,
					doorTip
				)}
				{/* 格内只放寄干(紧跟所寄的天 / 地盘干)与天禽(九星上方):落位与字号走两盘共用的空位算法(qimenCellLayout),
				    放不下按次序退档 / 收起(进 title,右栏卡片有全文),不按固定字号硬塞;暗干与推演标记在格旁空格(renderQimenSide) */}
				<QimenCellOverlay
					cell={cell}
					geometry={sanshiCellGeometry({ cellPx: size * (isCorner ? 0.112 : 0.11), mainFont: qimenFont, doorSize, cell, scale: getDeclaredZoom() * shrink })}
				/>
			</div>
		);
	}

	// 格旁空格(奇门环上每宫顺时针一侧那一格,本来空着):放这一宫的暗干(前缀小「暗」)与推演标记 —— 「上挂下注」在三式盘上的写法
	function renderQimenSide(palaceNum, qimenMap, boardSize, shrink = 1){
		const cell = qimenMap[palaceNum];
		const unit = SANSHI_SIDE_UNITS[palaceNum];
		const tags = cell && Array.isArray(cell.tuiYanTags) ? cell.tuiYanTags.filter(Boolean) : [];
		if(!cell || !unit || (!cell.anGan && !tags.length)){
			return null;
		}
		const U = (boardSize || 600) / 9;
		return (
			<div
				key={`qm_side_${palaceNum}`}
				className={styles.qmSide}
				data-qimen-side={palaceNum}
				style={{ left: `${(unit[0] * 100) / 9}%`, top: `${(unit[1] * 100) / 9}%`, width: `${100 / 9}%`, height: `${100 / 9}%` }}
			>
				<QimenCellOverlay cell={cell} geometry={sanshiSideGeometry({ unitPx: U, scale: getDeclaredZoom() * shrink, cell })} />
			</div>
		);
	}

	function renderCenterBlock(midFont, boardSize, qimenCenterCell, shrink = 1){
		const keRaw = keData && Array.isArray(keData.raw) ? keData.raw : [];
		const layout = lrLayout || {};
		const upZi = Array.isArray(layout.upZi) ? layout.upZi : [];
		const downZi = Array.isArray(layout.downZi) ? layout.downZi : [];
		const getDiByUp = (up)=>{
			const idx = upZi.indexOf(`${up || ''}`);
			if(idx < 0){
				return '';
			}
			return downZi[idx] || '';
		};
		// 中宫四课按用户习惯固定为：从左到右 四、三、二、一。
		const keOrder = [
			{ idx: 3, label: '四课' },
			{ idx: 2, label: '三课' },
			{ idx: 1, label: '二课' },
			{ idx: 0, label: '一课' },
		];
		const keCols = keOrder.map((one)=>{
			const item = keRaw[one.idx] || [];
			const zhi = safe(item[1], '—');
			const godRaw = safe(item[0], '');
			const di = getDiByUp(zhi);
			return {
				label: one.label,
				// 两层天干上下位置互换（上层取 item[1]，下层取 item[2]）。
				main1: zhi,
				main2: safe(item[2], '—'),
				god: shortTianJiang(godRaw),
				godAttrs: tianJiangShortAttrs(godRaw),
				shenTip: buildLiuRengShenTipObj(zhi),
				jiangTip: buildLiuRengHouseTipObj(godRaw, zhi, di || zhi),
			};
		});
		const chuan = sanChuan;
		const chuanLabels = ['初传', '中传', '末传'];
		const chuanRows = [0, 1, 2].map((idx)=>{
			const gz = chuan && chuan.cuang ? safe(chuan.cuang[idx], '') : '';
			const parsed = splitGanZhi(gz);
			const godRaw = chuan && chuan.tianJiang ? safe(chuan.tianJiang[idx], '') : '';
			const di = getDiByUp(parsed.zhi);
			return {
				label: chuanLabels[idx],
				gan: parsed.gan,
				zhi: parsed.zhi,
				god: shortTianJiang(godRaw),
				godAttrs: tianJiangShortAttrs(godRaw),
				shenTip: buildLiuRengShenTipObj(parsed.zhi),
				jiangTip: buildLiuRengHouseTipObj(godRaw, parsed.zhi, di || parsed.zhi),
			};
		});
		const showMeaning = isMeaningEnabled(showAstroMeaning);
		// 目标：四课(3行) + 三传(3行) 统一字号，并占中宫约85%可用高度，避免缩放时过挤(尺寸推导与盘心附注的几何共用一份)。
		const { linePx, sectionH, txtSize, edgePad } = sanshiCenterMetrics(boardSize);
		return (
			<div key="qm_center" className={`${styles.qmBlock} ${styles.qmCenter}`} style={{ left: '50%', top: '50%' }}>
				<div
					className={styles.centerKe}
					style={{
						fontSize: txtSize,
						lineHeight: `${linePx}px`,
						top: edgePad,
						height: sectionH,
					}}
				>
					{keCols.map((col, idx)=>(
						<div key={`ke_col_${idx}`} className={styles.centerKeCol} style={{ height: sectionH }}>
							{wrapWithMeaning(
								<div className={styles.centerKeGray} data-meaning-placement="top" {...col.godAttrs}>{col.god}</div>,
								showMeaning,
								col.jiangTip
							)}
							{wrapWithMeaning(
								<div className={styles.centerKeMain} data-meaning-placement="top">{col.main1}</div>,
								showMeaning,
								col.shenTip
							)}
							<div className={styles.centerKeMain}>{col.main2}</div>
						</div>
					))}
				</div>
				<div
					className={styles.centerChuan}
					style={{
						fontSize: txtSize,
						lineHeight: `${linePx}px`,
						bottom: edgePad,
						height: sectionH,
					}}
				>
					{chuanRows.map((row, idx)=>(
						<div key={`chuan_row_${idx}`} className={styles.centerChuanRow}>
							<span className={styles.centerChuanGray}>{row.gan || ''}</span>
							{wrapWithMeaning(
								<span className={styles.centerChuanMain} data-meaning-placement="top">{row.zhi}</span>,
								showMeaning,
								row.shenTip
							)}
							{wrapWithMeaning(
								<span className={styles.centerChuanGray} data-meaning-placement="top" {...row.godAttrs}>{row.god}</span>,
								showMeaning,
								row.jiangTip
							)}
						</div>
					))}
				</div>
				{/* 奇门中五宫在这张盘上没有自己的格子:排入中五宫的暗干(与落到中宫的推演标记)放在盘心空着的右上 / 左下两块,
				    与格旁空格同一个展示件、同一套「放不下才收起」的规则 */}
				{qimenCenterCell && (qimenCenterCell.anGan || (Array.isArray(qimenCenterCell.tuiYanTags) && qimenCenterCell.tuiYanTags.some(Boolean))) ? (
					<QimenCellOverlay cell={qimenCenterCell} geometry={sanshiCenterGeometry({ boardSize, scale: getDeclaredZoom() * shrink })} />
				) : null}
			</div>
		);
	}

	function renderBoardSvg(){
		return (
			<svg className={styles.boardSvg} viewBox="0 0 1000 1000" preserveAspectRatio="none">
				<rect x="0" y="0" width="1000" height="1000" className={styles.fillOuterRing} />
				<rect x="111" y="111" width="778" height="778" className={styles.fillQimenRing} />
				<rect x="222" y="222" width="556" height="556" className={styles.fillLiurengRing} />
				<rect x="333.33" y="333.33" width="333.34" height="333.34" className={styles.fillCenter} />

				<rect x="1" y="1" width="998" height="998" className={styles.strokeMain} />
				<line x1="333.33" y1="0" x2="333.33" y2="1000" className={styles.strokeMain} />
				<line x1="666.67" y1="0" x2="666.67" y2="1000" className={styles.strokeMain} />
				<line x1="0" y1="333.33" x2="1000" y2="333.33" className={styles.strokeMain} />
				<line x1="0" y1="666.67" x2="1000" y2="666.67" className={styles.strokeMain} />

				<rect x="111" y="111" width="778" height="778" className={styles.strokeSub} />
				<rect x="222" y="222" width="556" height="556" className={styles.strokeSub} />
				<rect x="333.33" y="333.33" width="333.34" height="333.34" className={styles.strokeSub} />

					<line x1="0" y1="0" x2="111" y2="111" className={styles.strokeMain} />
					<line x1="1000" y1="0" x2="889" y2="111" className={styles.strokeMain} />
					<line x1="0" y1="1000" x2="111" y2="889" className={styles.strokeMain} />
					<line x1="1000" y1="1000" x2="889" y2="889" className={styles.strokeMain} />

					<line x1="111" y1="111" x2="222" y2="222" className={styles.strokeMain} />
					<line x1="889" y1="111" x2="778" y2="222" className={styles.strokeMain} />
					<line x1="111" y1="889" x2="222" y2="778" className={styles.strokeMain} />
					<line x1="889" y1="889" x2="778" y2="778" className={styles.strokeMain} />

					<line x1="222" y1="222" x2="333.33" y2="333.33" className={styles.strokeMain} />
					<line x1="778" y1="222" x2="666.67" y2="333.33" className={styles.strokeMain} />
					<line x1="222" y1="778" x2="333.33" y2="666.67" className={styles.strokeMain} />
					<line x1="778" y1="778" x2="666.67" y2="666.67" className={styles.strokeMain} />

				<line x1="333.33" y1="222" x2="333.33" y2="333.33" className={styles.strokeSub} />
				<line x1="666.67" y1="222" x2="666.67" y2="333.33" className={styles.strokeSub} />

				<line x1="333.33" y1="666.67" x2="333.33" y2="778" className={styles.strokeSub} />
				<line x1="666.67" y1="666.67" x2="666.67" y2="778" className={styles.strokeSub} />

				<line x1="222" y1="333.33" x2="333.33" y2="333.33" className={styles.strokeSub} />
				<line x1="222" y1="666.67" x2="333.33" y2="666.67" className={styles.strokeSub} />

				<line x1="666.67" y1="333.33" x2="778" y2="333.33" className={styles.strokeSub} />
				<line x1="666.67" y1="666.67" x2="778" y2="666.67" className={styles.strokeSub} />
			</svg>
		);
	}

	function renderMiddle(shownSize){
		// 盘边长 < 设计下限时按下限排版、整体等比缩回 shownSize;否则原样(常规档零变化)
		const boardSize = Math.max(shownSize, SANSHI_BOARD_DESIGN_MIN);
		const shrink = shownSize < boardSize ? shownSize / boardSize : 1;
		const chartWrapLocal = chartWrap;
		const astroChart = chartWrapLocal && chartWrapLocal.chart ? chartWrap.chart : null;
		const outerChartKey = getOuterChartKey(chartWrap);
		// outerData 缓存改由组件体 useMemo(chartKey+coord)承担 —— 语义同单槽缓存
		const midFont = Math.max(10, Math.round(boardSize * 0.018));
		const qimenMap = {};
		if(dunjia && dunjia.cells){
			dunjia.cells.forEach((c)=>{
				qimenMap[c.palaceNum] = c;
			});
		}
		const qmBlocks = [1, 2, 3, 4, 6, 7, 8, 9].map((num)=>renderQimenBlock(num, qimenMap, midFont, boardSize, shrink));
		const qmSides = [1, 2, 3, 4, 6, 7, 8, 9].map((num)=>renderQimenSide(num, qimenMap, boardSize, shrink));
		return (
			<div className={styles.middleWrap} style={shrink < 1 ? { width: shownSize, height: shownSize, maxWidth: '100%', overflow: 'hidden' } : { width: boardSize, maxWidth: '100%' }}>
				<div className={styles.middleBoard} style={shrink < 1 ? { width: boardSize, height: boardSize, transform: `scale(${shrink})`, transformOrigin: '0 0' } : { width: boardSize, height: boardSize }}>
					{renderBoardSvg()}
					<div className={styles.boardLayer}>
						{renderOuterMarks(outerData, midFont, boardSize)}
						{renderLiuRengMarks(lrLayout, midFont, boardSize)}
						{qmBlocks}
						{qmSides}
						{renderCenterBlock(midFont, boardSize, qimenMap[5], shrink)}
					</div>
				</div>
			</div>
		);
	}

	function renderBottom(boardSize){
		const pan = dunjia;
		// 旬字段统一走 computeSanshiXun(与概览/快照单一来源):本旬=日柱旬 / 旬仪=时柱旬首+六仪 /
		// 旬空=日空 / 时空=时柱旬空。避免 normalizeKinqimenData 把 xunShou/fuTou 覆盖成六仪、及繁简键失配。
		const { benXun: xun, xunYi: futo, riKong: kong, shiKong: shikong } = computeSanshiXun(pan);
		const dunType = safe(pan && pan.yinYangDun, '—');
		const dunJu = pan && pan.juShu !== undefined && pan.juShu !== null ? `${pan.juShu}局` : '—';
		return (
			<div className={styles.bottomBox} style={{ width: boardSize, maxWidth: '100%' }}>
				<div className={styles.bottomGrid}>
					<div className={styles.bottomCell}><span>本旬</span><b>{xun}</b></div>
					<div className={styles.bottomCell}><span>旬仪</span><b>{futo}</b></div>
					<div className={styles.bottomCell}><span>旬空</span><b>{kong}</b></div>
					<div className={styles.bottomCell}><span>时空</span><b>{shikong}</b></div>
					{/* 四柱空亡(左栏「四柱空亡」开)与封局印记(左栏「封局」)此前页面零消费 */}
					{pan && pan.allKong ? (
						<div className={styles.bottomCell}><span>四柱空</span><b>{`${safe(pan.allKong.年空, '—')}·${safe(pan.allKong.月空, '—')}·${safe(pan.allKong.日空, '—')}·${safe(pan.allKong.时空, '—')}`}</b></div>
					) : null}
				</div>
				<div className={styles.bottomRight}>
					<div>{dunType}</div>
					<div>{dunJu}</div>
					{pan && pan.fengJu ? <div title="奇门封局(左栏「封局」=已封局)">封局</div> : null}
				</div>
			</div>
		);
	}
	return (
		// fitContent(概览浮窗用):boardStack 的 height:100%+overflow:hidden 是主页定高栏语境;
		// 自然流容器里会压缩内容并裁掉底条(真机实抓 stack 853/内容 885)——内联覆盖,主页不传=零回归。
		<div className={styles.boardStack} style={props.fitContent ? { height: 'auto', overflow: 'visible' } : undefined}>
			<ScaleToWidth width={fitWidth} designWidth={SANSHI_INFO_DESIGN_W}>{renderTop(boardSize)}</ScaleToWidth>
			{renderMiddle(boardSize)}
			<ScaleToWidth width={fitWidth} designWidth={SANSHI_INFO_DESIGN_W}>{renderBottom(boardSize)}</ScaleToWidth>
		</div>
	);
}
