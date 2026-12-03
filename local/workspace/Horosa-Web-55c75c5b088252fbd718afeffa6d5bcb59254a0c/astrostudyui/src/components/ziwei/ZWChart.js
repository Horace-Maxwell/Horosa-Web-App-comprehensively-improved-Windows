import * as d3 from 'd3';
import ZWHouse from './ZWHouse';
import ZWHouseSangHe from './ZWHouseSangHe';
import ZWCenterHouse from './ZWCenterHouse';
import ZWIndicator from './ZWIndicator';
import * as ZWConst from '../../constants/ZWConst';
import * as ZiWeiHelper from './ZiWeiHelper';
import { addDisplayYears } from '../../utils/dateStrSafe';
import { fitSvgDesignBox } from '../../utils/svgDesignBox';

// 紫微盘绘制坐标的设计下限(CSS px)。宫内星列按宫宽切、四化徽 / 小星字号随列宽变(实测最小字:520 → 2.3 px、640 → 5.7、
// 734 → 7.9、774 → 10.4):设计尺寸要让「按设计尺寸画、不缩」时最小字已 ≥ 9 px —— 否则放大档盘一放得下就按像素画、字仍不到 9 px,
// 盘面最小字视觉下限(utils/chartTextFloor)够不着它。780 时最小字 ≈ 10.4;1.8 档反推最小渲染宽 ≈ 0.48 × 780,中栏不够时工作区加宽。
// 盘 ≥ 780 时不写 viewBox、按像素画(1 档常规窗口盘宽 ~976,一字不变)。
export const ZW_DESIGN_MIN = 780;
import { ZWEngineOptions } from './ziweiOptions';   // 手册补齐:活盘太极点

class ZWChart {
	constructor(chartid, chartObj, fields, tooltipId, onTipClick, onCenterInfoClick, onTaijiChange){
		this.fields = fields;
		this.onTaijiChange = onTaijiChange;   // 活盘太极点改了(点宫立极 / 复位):宿主据此重存 AI 快照
		this.chartId = chartid;
		this.chartObj = chartObj;
		this.dirIndex = null;
		this.margin = 20;
		this.houses = [];
		this.svgTopgroup = null;
		this.svg = null;
		this.flyHouse = null;
		this.luckMingIndex = null;
		this.zwindicator = new ZWIndicator({
			zwchart: this,
		});
		this.tooltipId = tooltipId;
		this.onTipClick = onTipClick;
		this.onCenterInfoClick = onCenterInfoClick;

		this.rules = null;
	}

	set chart(chartobj){
		// 换了一张盘(生辰或命宫不同):活盘太极点按宫序记的,沿用到新盘上就指错宫 —— 复位并告诉宿主(快照里不再写)
		const prev = this.chartObj;
		if(this.taijiIdx != null && prev && chartobj && (prev.birth !== chartobj.birth || prev.lifeHouseIndex !== chartobj.lifeHouseIndex)){
			this.taijiIdx = null;
			if(typeof this.onTaijiChange === 'function'){ try{ this.onTaijiChange(''); }catch(e){ /* 宿主回调失败不影响盘面 */ } }
		}
		this.chartObj = chartobj;
		for(let i=0; i<12; i++){
			this.chartObj.houses[i].years = [];
		}
		// 宫内流年标注:生年支所在宫为 1 岁,其后逐宫顺行。年份与右栏运限同一单源(生年干支年基准、显示年算术),
		// 宫按地支找(宫序不等于地支序),不拿地支序号当宫下标。
		const yearzi = this.chartObj.yearZi;
		const yearidx = ZiWeiHelper.getHouseZiIndex(yearzi);
		const baseY = ZiWeiHelper.ziweiBirthYearOf(this.chartObj);
		const houseByZhiIdx = {};
		this.chartObj.houses.forEach((h, hi)=>{
			// 地支取干支串的末一字(策天 / 演禽借盘缺宫干时只有一个地支字)
			const z = h && h.ganzi ? ZiWeiHelper.getHouseZiIndex(`${h.ganzi}`.charAt(`${h.ganzi}`.length - 1)) : -1;
			if(z >= 0){ houseByZhiIdx[z] = hi; }
		});
		if(yearidx >= 0){
			for(let i=0; i<100; i++){
				const hi = houseByZhiIdx[(yearidx + i) % 12];
				const house = hi !== undefined ? this.chartObj.houses[hi] : null;
				if(!house){ continue; }
				house.years.push({
					year: addDisplayYears(baseY, i),
					age: i + 1,
				});
			}
		}
		// 换了一张盘:上一张盘点宫留下的「某年某岁斗君为」一并清掉
		// 换了盘对象:上一次点宫留下的「某年某岁斗君为」不再作数(它随点宫时的大限 / 流年算);
		// 换了一张盘(生辰或命宫不同)时点选的飞化宫也一并清掉
		if(prev !== chartobj){
			this.yearDoujun = null;
			// 点选的飞化宫:换了一张盘(生辰 / 命宫不同),或新盘里已没有这个宫干支(换年界 / 流派后宫干变了)就清掉;
			// 同一张盘只是重排(换四化流派 / 亮度)且宫还在 → 留着,点过的飞化不因无关改档消失
			const fg = this.flyHouse && this.flyHouse.ganzi;
			const stillThere = !!fg && !!chartobj && Array.isArray(chartobj.houses) && chartobj.houses.some((h)=>h && h.ganzi === fg);
			const sameChart = !!prev && !!chartobj && prev.birth === chartobj.birth && prev.lifeHouseIndex === chartobj.lifeHouseIndex;
			if(!sameChart || !stillThere){ this.flyHouse = null; }
		}
	}

	set dirHouseIndex(idx){
		this.dirIndex = idx;
	}


	get zwhouses(){
		return this.houses;
	}



	clickHouse(house){
		// 活盘(WP-3):huoPan 模式下点宫=设该宫为太极点(新命宫),再点原太极点则复位;星曜地支不动、仅宫名重排。
		// 单击双义:翻完太极点不提前 return,落穿飞化 toggle——落太极点即续飞化(宫底色三态/
		// 飞化染色/三合虚线/斗君文案不再被连坐);同宫再点=太极点与飞化宫双清,对称。末尾单次 draw。
		if(ZWEngineOptions.huoPan){
			const idx = house && house.houseChart ? house.houseChart.houseIndex : null;
			if(idx !== null && idx !== undefined){
				this.taijiIdx = (this.taijiIdx === idx) ? null : idx;
				if(typeof this.onTaijiChange === 'function'){
					const hs = this.chartObj && Array.isArray(this.chartObj.houses) ? this.chartObj.houses : [];
					try{ this.onTaijiChange(this.taijiIdx === null ? '' : `${(hs[this.taijiIdx] || {}).name || ''}`); }catch(e){ /* 宿主回调失败不影响盘面 */ }
				}
			}
		}
		if(this.flyHouse){
			if(this.flyHouse.ganzi === house.ganzi){
				this.flyHouse = null;
			}else{
				this.flyHouse = house;
			}
		}else{
			this.flyHouse = house;
		}

		let ytxt = house.houseChart.yearText;
		this.yearDoujun = null;   // 取消飞化宫 / 该宫没有流年标注时不留上一次的斗君行
		if(ytxt && this.flyHouse){
			let yearzi = house.ganzi.substr(1, 1);
			let zidou = this.chartObj.zidou;
			let doujun = ZiWeiHelper.getDouJun(zidou, yearzi);
			this.yearDoujun = ytxt + '斗君为：' + doujun;	
		}

		this.draw();
		// 键盘点宫:重画后焦点回到同一宫(重画会换掉宫的节点)
		if(this.kbRefocus){ this.kbRefocus = false; this.focusHouse(this.kbFocusIdx); }
	}

	// 方向键:按宫格在盘上的版面位置找那个方向上最近的宫(沿方向距离 + 两倍横偏),到边不绕回。
	// 十二宫围成一圈,按地支序走的话底行按「→」反而往左,所以按屏幕方向判
	focusDirection(idx, dir){
		const hs = (this.houses || []).filter((h)=>h && h.kbNode && h.houseIndex !== undefined && h.houseIndex !== null && h.houseIndex >= 0 && h.houseIndex < 12);
		const cur = hs.find((h)=>h.houseIndex === idx);
		if(!cur){ return; }
		const dx = { left: -1, right: 1, up: 0, down: 0 }[dir];
		const dy = { left: 0, right: 0, up: -1, down: 1 }[dir];
		if(dx === undefined){ return; }
		const cx = (h)=>Number(h.x) + Number(h.width) / 2;
		const cy = (h)=>Number(h.y) + Number(h.height) / 2;
		// 先在同一行(左右)/ 同一列(上下)里找最近的宫 —— 隔着中宫也直接跳到对面那一宫(上下本来如此,左右同样);
		// 同行 / 同列里没有,才按「沿方向的距离 + 横向偏移」取最近的(斜着走)
		const half = (dx ? Number(cur.height) : Number(cur.width)) / 2;
		let best = null;
		let bestScore = Infinity;
		let aligned = null;
		let alignedAlong = Infinity;
		hs.forEach((h)=>{
			if(h === cur){ return; }
			const vx = cx(h) - cx(cur);
			const vy = cy(h) - cy(cur);
			const along = vx * dx + vy * dy;
			if(!(along > 1)){ return; }
			const across = Math.abs(vx * dy) + Math.abs(vy * dx);
			if(across < half && along < alignedAlong){ alignedAlong = along; aligned = h; }
			const score = along + across * 2;
			if(score < bestScore){ bestScore = score; best = h; }
		});
		const target = aligned || best;
		if(target){ this.focusHouse(target.houseIndex); }
	}

	// 键盘换宫:当前宫成为整盘唯一的 Tab 停顿并取得焦点
	focusHouse(idx){
		this.kbFocusIdx = idx;
		(this.houses || []).forEach((h)=>{
			if(!h || !h.kbNode || h.houseIndex === undefined || h.houseIndex === null){ return; }
			h.kbNode.setAttribute('tabindex', h.houseIndex === idx ? '0' : '-1');
			if(h.houseIndex === idx && typeof h.kbNode.focus === 'function'){ h.kbNode.focus(); }
		});
	}

	draw(){
		if(this.chartObj === undefined || this.chartObj === null ||
			this.chartObj.houses === undefined || this.chartObj.houses === null){
			return null;
		}
		let svgdom = document.getElementById(this.chartId); 
		if(svgdom === undefined || svgdom === null){
			return null;
		}
		if(svgdom.clientWidth === 0 || svgdom.clientHeight === 0){
			return null;
		}
		// 盘小于设计下限(放大档 / 择日窄栏)时按下限绘制、viewBox 整体等比缩回 —— 宫内星列按像素切,窄盘里四化徽宽度会算成负数
		const { width, height } = fitSvgDesignBox(svgdom, ZW_DESIGN_MIN, ZW_DESIGN_MIN);

		let realW = width - this.margin * 2;
		let realH = height - this.margin * 2;
		let houseW = realW / 4;
		let houseH = realH / 4;

		let svgid = '#' + this.chartId;
		this.svg = d3.select(svgid);
		this.svg.html('');
		this.svg.attr('stroke', ZWConst.ZWColor.HouseLineStroke).attr("stroke-width", this.kinastroBorrowed ? 1.55 : 1.35);
	
		this.svgTopgroup = this.svg.append('g');
		let x = this.margin;
		let y = this.margin;
		let aryXY = [];
		aryXY[0] = {x:x + 2*houseW, y:y + 3*houseH};
		aryXY[1] = {x:x + houseW, y:y + 3*houseH};
		aryXY[2] = {x:x, y:y + 3*houseH};
		aryXY[3] = {x:x, y:y + 2*houseH};
		aryXY[4] = {x:x, y:y + houseH};
		aryXY[5] = {x:x, y:y};
		aryXY[6] = {x:x + houseW, y:y};
		aryXY[7] = {x:x + 2*houseW, y:y};
		aryXY[8] = {x:x + 3*houseW, y:y};
		aryXY[9] = {x:x + 3*houseW, y:y + houseH};
		aryXY[10] = {x:x + 3*houseW, y:y + 2*houseH};
		aryXY[11] = {x:x + 3*houseW, y:y + 3*houseH};
		aryXY[12] = {x:x + houseW, y:y + houseH};

		for(let i=0; i<12; i++){
			x = aryXY[i].x;
			y = aryXY[i].y;
			let houseobj = {
				...this.chartObj.houses[i],
			};
			let dirname = null;
			let yeartxt = null;
			if(this.dirIndex !== undefined && this.dirIndex !== null){
				let delta = this.dirIndex - i;
				if(delta > 0){
					let idx = delta;
					dirname = ZWConst.ZWHouses[idx];
				}else if(delta === 0){
					dirname = ZWConst.ZWHouses[0];
				}else{
					let idx = delta + 12;
					dirname = ZWConst.ZWHouses[idx];
				}
				let startAge = this.chartObj.houses[this.dirIndex].direction[0];
				let endAge = this.chartObj.houses[this.dirIndex].direction[1];
				for(let j=0; j<houseobj.years.length; j++){
					let fy = houseobj.years[j];
					if(fy.age >= startAge && fy.age <= endAge){
						yeartxt = fy.year + '年' + fy.age + '岁';
						break;
					}
				}
			}
			let opt = {
				owner: this.svgTopgroup,
				x: x,
				y: y,
				width: houseW,
				height: houseH,
				houseObj: houseobj,
				dirname: dirname,
				yearText: yeartxt,
				chartObj: this.chartObj,
				zwchart: this,
				dirIndex: this.dirIndex,
				houseIndex: i,
				luckMingIndex: this.luckMingIndex,
				luckSihuaLayers: this.luckSihuaLayers,
				luckShowZihua: this.luckShowZihua,
				luckLabelLayers: this.luckLabelLayers,
				divTooltip: d3.select('#' + this.tooltipId),
				divTooltipId: this.tooltipId,
				rules: this.rules,
				onTipClick: this.onTipClick,
				onCenterInfoClick: this.onCenterInfoClick,
				kinastroBorrowed: this.kinastroBorrowed,
			};
			if(this.flyHouse){
				opt.flyGanzi = this.flyHouse.ganzi;
			}
			let house = null;
			if(ZWConst.ZWChart.chart === ZWConst.ZWChart_SangHe){
				house = new ZWHouseSangHe(opt);
			}else{
				house = new ZWHouse(opt);
			}
			house.draw();
			this.houses[i] = house;
		}

		let opt = {
			owner: this.svgTopgroup,
			x: aryXY[12].x,
			y: aryXY[12].y,
			width: houseW*2,
			height: houseH*2,
			chartObj: this.chartObj,
			zwchart: this,
			dirIndex: this.dirIndex,
			fields: this.fields,
			yearDoujun: this.yearDoujun,
			divTooltip: d3.select('#' + this.tooltipId),
				divTooltipId: this.tooltipId,
				rules: this.rules,
				onTipClick: this.onTipClick,
				onCenterInfoClick: this.onCenterInfoClick,
			};
		let cenhouse = new ZWCenterHouse(opt);
		cenhouse.draw();
		this.houses[12] = cenhouse;
	}
}

export default ZWChart;
