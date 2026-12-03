import * as d3 from 'd3';
import { leapPrefix } from '../../utils/lunarText';
import DateTime from '../comp/DateTime';
import * as AstroConst from '../../constants/AstroConst';
import { drawTextH, } from '../graph/GraphHelper';
import Gua from '../gua/Gua';
import TextTable from '../graph/TextTable';
import { randYao, setupYao, HourZi, getXunEmpty} from '../gua/GuaConst';
import { LIUYAO_PRESETS } from '../gua/liuyaoSchools';
import { fitSvgDesignBox, fitSvgTextWidth } from '../../utils/svgDesignBox';

// 主盘绘制坐标的设计下限:盘比它小(放大档 / 窄中栏)时按 viewBox 整体等比缩小,而不是在三百来 px 里硬排四宫格(列宽成负数 → 爻线不画、字互叠)
export const GZ_DESIGN_MIN_W = 720;
export const GZ_DESIGN_MIN_H = 660;

// 缺省爻:color 按访问时读当前调色板(切明暗重画即新色),显式赋值仍优先(实例字段烘焙根治)
function defaultYao(){
	return { value: -1, change: false, get color(){ return this._colorOverride !== undefined ? this._colorOverride : AstroConst.AstroColor.Stroke; }, set color(v){ this._colorOverride = v; }, god: null, name: null, nameColor: null };
}

// 六爻取农历时用的时间算法 → 盘头称呼(与农历换算同口径:2 春分定卯时按直接时间)
export function gzTimeLabel(fields){
	const raw = fields && fields.timeAlg ? fields.timeAlg.value : 0;
	const n = Number(raw);
	if(n === 1 || n === 2){ return '直接时间'; }
	if(n === 3){ return '平太阳时'; }
	return '真太阳时';
}

class GZChart {
	// bgColor / color 按访问时读当前调色板(切明暗后重画即新色);显式赋值仍优先 —— 构造期 this.x = AstroColor.y 会把旧主题的色存进实例
	get bgColor(){ return this._bgColorOverride !== undefined ? this._bgColorOverride : AstroConst.AstroColor.Fill; }
	set bgColor(v){ this._bgColorOverride = v; }
	get color(){ return this._colorOverride !== undefined ? this._colorOverride : AstroConst.AstroColor.Stroke; }
	set color(v){ this._colorOverride = v; }
	constructor(options){
		this.chartId = options.id;
		this.chartObj = options.chartObj;
		this.fields = options.fields;
		this.tooltipId = options.tooltipId;
		this.nongli = options.nongli;
		this.analysis = options.analysis; // 六爻断盘(伏神/流派)

		this.margin = 20;
		this.svgTopgroup = null;
		this.svg = null;

		this.fontSize = 20;

		this.guas = [];
		this.hasDrawGua = false;

		if(options.yao){
			this.yao = options.yao;
		}else{
			this.yao = [defaultYao(), defaultYao(), defaultYao(), defaultYao(), defaultYao(), defaultYao()];
			for(let i=0; i<this.yao.length; i++){
				let ryao = randYao();
				this.yao[i].value = ryao.value;
				this.yao[i].change = ryao.change;
			}
		}

		this.showYaoName = false;
		if(this.yao[0].name){
			this.showYaoName = true;
		}

	}

	set chart(chartobj){
		this.chartObj = chartobj;
	}

	draw(){
		if(this.chartObj === undefined || this.chartObj === null){
			return null;
		}
		let svgdom = document.getElementById(this.chartId); 
		if(svgdom === undefined || svgdom === null){
			return null;
		}
		if(svgdom.clientWidth === 0 || svgdom.clientHeight === 0){
			return null;
		}
		const { width, height } = fitSvgDesignBox(svgdom, GZ_DESIGN_MIN_W, GZ_DESIGN_MIN_H);

		let realW = width - this.margin * 2;
		let realH = height - this.margin * 2;

		// 主题令牌每次绘制现取:AstroColor 是随 data-horosa-appearance 热替的活绑定(见 app.js setColorTheme)。
		// 构造期缓存会令「亮↔暗切换后」中盘停在旧主题色(用户实测:切主题中盘不重适配)——故绘制时重读。

		this.hasDrawGua = false;
		let svgid = '#' + this.chartId;
		this.svg = d3.select(svgid);
		this.svg.html('');
		this.svg.attr('stroke', this.color).attr("stroke-width", 1);
	
		this.svgTopgroup = this.svg.append('g');
		this.svgTopgroup.append('rect')
			.attr('fill', this.bgColor)
			.attr('stroke', this.color)
			.attr('x', this.margin)
			.attr('y', this.margin)
			.attr('width', realW).attr('height', realH);

		let titleH = this.analysis ? 76 : 50; // 有断盘多留一行画「流派/卦序/用神/卦身」
		let w = realW/2;
		let h = (realH-titleH)/2;
		let cords = [];
		cords[0] = {x: this.margin, y: this.margin+titleH, w: w, h: h};
		cords[1] = {x: this.margin+w, y: this.margin+titleH, w: w, h: h};
		cords[2] = {x: this.margin, y: this.margin+titleH+h, w: w, h: h};
		cords[3] = {x: this.margin+w, y: this.margin+titleH+h, w: w, h: h};

		let titleords = {x: this.margin, y: this.margin, w: realW, h: titleH};
		if(this.yao[0].name){
			this.showYaoName = true;
		}else{
			this.showYaoName = false;
		}

		this.drawGua1(cords[0]); // 本卦(左上)
		this.drawGua2(cords[1]); // 之卦(右上)
		this.drawFushen(cords[2]); // 伏神=本宫首卦(左下,第二行第一列)
		this.drawGua3(cords[3]); // 互卦(右下)
		// 旬空已移至右栏「装卦」页;此处不再画

		this.drawTitle(titleords);
	}

	drawGua1(cord){
		let w = cord.w/2;
		let h = cord.h/2;
		let x = cord.x + w/2;
		let y = cord.y + h/2;

		if(this.showYaoName){
			w = cord.w*2/3;
			x = cord.x + w/6;
		}

		let yao = this.yao;

		let opt = {
			x: x,
			y: y,
			width: w,
			height: h,
			owner: this.svgTopgroup,
			yao: yao,
			showName: this.showYaoName,
		};

		let guasvg = new Gua(opt);
		this.guas[0] = guasvg;
		this.guas[0].draw();

		let gua = guasvg.getGua();
		if(gua){
			this.hasDrawGua = true;
			let marg = 3;
			let len = gua.name.length * (this.fontSize + marg);
			let orgx = guasvg.yaoX;
			x = orgx + guasvg.yaoWidth/2 - len/2;
			y = y + h + this.margin/2;
			let data = gua.name.split('');
			drawTextH(this.svgTopgroup, data, x, y, len, this.fontSize+marg, marg, this.color);

			len = 2 * (this.fontSize + marg);
			x = orgx + guasvg.yaoWidth/2 - len/2 + marg;
			y = cord.y + cord.h/4 - this.fontSize*2;
			data = ['本', '卦'];
			drawTextH(this.svgTopgroup, data, x, y, len, this.fontSize+marg, marg, this.color);
		}
	}

	drawGua2(cord){
		let w = cord.w/2;
		let h = cord.h/2;
		let x = cord.x + w/2;
		let y = cord.y + h/2;

		if(this.showYaoName){
			w = cord.w*2/3;
			x = cord.x + w/6;
		}

		let byao = this.yao;

		let yao = [];
		let hasChange = false;
		for(let i=0; i<byao.length; i++){
			let obj = {
				...byao[i],
			};
			if(obj.change){
				hasChange = true;
				obj.value = obj.value === 1 ? 0 : 1;
				obj.change = false;
				obj.nameColor = AstroConst.AstroColor['Purple Clouds'] || '#800080';
			}
			yao[i] = obj;
		}
		if(hasChange === false){
			return;
		}
		let guahouse = null;
		if(this.guas[0] && this.guas[0].getGua()){
			guahouse = this.guas[0].getGua().house;
		}
		setupYao(yao, guahouse);
		let orgyao = this.yao;
		for(let i=0; i<orgyao.length; i++){
			yao[i].god = orgyao[i].god;
		}

		let opt = {
			x: x,
			y: y,
			width: w,
			height: h,
			owner: this.svgTopgroup,
			yao: yao,
			showName: this.showYaoName,
		};

		let guasvg = new Gua(opt);
		this.guas[1] = guasvg;
		this.guas[1].draw();

		let gua = guasvg.getGua();
		if(gua){
			let marg = 3;
			let len = gua.name.length * (this.fontSize + marg);
			let orgx = guasvg.yaoX;
			x = orgx + guasvg.yaoWidth/2 - len/2;
			y = y + h + this.margin/2;
			let data = gua.name.split('');
			drawTextH(this.svgTopgroup, data, x, y, len, this.fontSize+marg, marg, this.color);

			len = 2 * (this.fontSize + marg);
			x = orgx + guasvg.yaoWidth/2 - len/2 + marg;
			y = cord.y + cord.h/4 - this.fontSize*2;
			data = ['之', '卦'];
			drawTextH(this.svgTopgroup, data, x, y, len, this.fontSize+marg, marg, this.color);
		}

	}

	drawGua3(cord){
		let w = cord.w/2;
		let h = cord.h/2;
		let x = cord.x + w/2;
		let y = cord.y + h/2;

		if(this.showYaoName){
			w = cord.w*2/3;
			x = cord.x + w/6;
		}

		let byao = this.yao;

		let yao = [];
		for(let i=1; i<4; i++){
			let obj = {
				...byao[i],
				change: false,
			};
			yao.push(obj);
		}
		for(let i=2; i<5; i++){
			let obj = {
				...byao[i],
				change: false,
			};
			yao.push(obj);
		}
		let guahouse = null;
		if(this.guas[0] && this.guas[0].getGua()){
			guahouse = this.guas[0].getGua().house;
		}
		setupYao(yao, guahouse);
		let orgyao = this.yao;
		for(let i=0; i<orgyao.length; i++){
			yao[i].god = orgyao[i].god;
		}

		let opt = {
			x: x,
			y: y,
			width: w,
			height: h,
			owner: this.svgTopgroup,
			yao: yao,
			showName: this.showYaoName,
		};

		let guasvg = new Gua(opt);
		this.guas[2] = guasvg;
		this.guas[2].draw();

		let gua = guasvg.getGua();
		if(gua){
			let marg = 3;
			let len = gua.name.length * (this.fontSize + marg);
			let orgx = guasvg.yaoX;
			x = orgx + guasvg.yaoWidth/2 - len/2;
			y = y + h + this.margin/2;
			let data = gua.name.split('');
			drawTextH(this.svgTopgroup, data, x, y, len, this.fontSize+marg, marg, this.color);

			len = 2 * (this.fontSize + marg);
			x = orgx + guasvg.yaoWidth/2 - len/2 + marg;
			y = cord.y + cord.h/4 - this.fontSize*2;
			data = ['互', '卦'];
			drawTextH(this.svgTopgroup, data, x, y, len, this.fontSize+marg, marg, this.color);
		}

	}

	drawFushen(cord){
		// 伏神 = 本宫首卦(八纯卦)同位爻:house.value 重复成6位,六亲按本宫(=自身)
		let benGua = (this.guas[0] && this.guas[0].getGua()) ? this.guas[0].getGua() : null;
		if(!benGua || !benGua.house || !benGua.house.value){
			return;
		}
		let house = benGua.house;
		let w = cord.w/2;
		let h = cord.h/2;
		let x = cord.x + w/2;
		let y = cord.y + h/2;
		if(this.showYaoName){
			w = cord.w*2/3;
			x = cord.x + w/6;
		}
		let hv = house.value.concat(house.value);
		let yao = hv.map((v)=>({ value: v, change: false }));
		setupYao(yao, house);

		let opt = {
			x: x,
			y: y,
			width: w,
			height: h,
			owner: this.svgTopgroup,
			yao: yao,
			showName: this.showYaoName,
		};
		let guasvg = new Gua(opt);
		this.guas[4] = guasvg;
		guasvg.draw();

		let gua = guasvg.getGua();
		if(gua){
			let marg = 3;
			let len = gua.name.length * (this.fontSize + marg);
			let orgx = guasvg.yaoX;
			x = orgx + guasvg.yaoWidth/2 - len/2;
			y = y + h + this.margin/2;
			let data = gua.name.split('');
			drawTextH(this.svgTopgroup, data, x, y, len, this.fontSize+marg, marg, this.color);

			len = 2 * (this.fontSize + marg);
			x = orgx + guasvg.yaoWidth/2 - len/2 + marg;
			y = cord.y + cord.h/4 - this.fontSize*2;
			data = ['伏', '神'];
			drawTextH(this.svgTopgroup, data, x, y, len, this.fontSize+marg, marg, this.color);
		}
	}

	drawGua4(cord){
		if(this.nongli === undefined || this.nongli === null){
			return;
		}

		let month = this.nongli.monthGanZi;
		let day = this.nongli.dayGanZi;
		let mxunempty = getXunEmpty(month.substr(0, 1), month.substr(1, 1));
		let dxunempty = getXunEmpty(day.substr(0, 1), day.substr(1, 1));
		let xuns = [{
			key: '月空',
			value: mxunempty,
		},{
			key: '日空',
			value: dxunempty,
		}];


		let w = (cord.w - this.margin) / 3;
		let h = (cord.h - this.margin*2) / 2;
		let x = cord.x + this.margin/2;
		let y = cord.y + this.margin/2;
		let opt = {
			chartObj: this.chartObj,
			x: x,
			y: y,
			width: w - this.margin/2,
			height: h,
			owner: this.svgTopgroup,
			title: '旬空',
			gods: xuns,
		};
		let xun = new TextTable(opt);
		xun.draw();

	}

	drawTitle(cord){
		if(this.hasDrawGua === false){
			return;
		}
		let txt = '';
		let bztxt = null;
		let nltxt = null;
		if(this.nongli){
			let leap = leapPrefix(this.nongli);
			nltxt = '农历：' + this.nongli.year + '年 ' + this.nongli.monthGanZi + '月 ' 
				+ this.nongli.dayGanZi + '日 '+ this.nongli.time + '时';
			// 起卦时刻的称呼随所用时间算法(取农历时按它换算;春分定卯时按直接时间);此前写死「真太阳时」
			txt = gzTimeLabel(this.fields) + ':' + this.nongli.birth+ '（' + leap + this.nongli.month + this.nongli.day + '）';

			let bz = this.nongli.bazi;

			bztxt = nltxt + '； 八字：' + bz.year.ganzi + '年 ' + bz.month.ganzi + '月 '
				+ bz.day.ganzi + '日 '+ bz.time.ganzi + '时';
		}else{
			// 还没定卦(随机翻动中):按本盘时区的此刻显示(此前取本机钟面,不在东八区的电脑上与盘面时刻差几个小时)
			const zone = this.fields && this.fields.zone ? this.fields.zone.value : undefined;
			const nowDt = DateTime.nowForChart(zone);
			let zi = HourZi[nowDt.hour];
			txt = '起卦时间：' + nowDt.format('YYYY-MM-DD HH:mm') + ' ' + zi + '时';
		}
		
		let marg = 2;
		let fontsz = 15
		let len = (txt.length-9) * fontsz;
		if(len > cord.w){
			len = cord.w;
			fontsz = cord.w / (txt.length-9);
		}
		let h = fontsz + marg*2;
		// 盘顶信息区对齐档:center 居中(默认=现状)/right 靠右缘
		const alignRight = this.analysis && this.analysis.settings && this.analysis.settings.titleAlign === 'right';
		let x = alignRight ? (cord.x + cord.w - len) : (cord.x + cord.w/2 - len/2);
		let y = cord.y + cord.h/4;
		let data = [txt];
		// 盘头三行是单行长串:实测长度超出盘宽时缩字号(放得下时不动)—— 居中 / 靠右的长串此前在窄盘里两端被 svg 裁掉
		const fitLast = ()=>{
			const top = this.svgTopgroup && this.svgTopgroup.node ? this.svgTopgroup.node() : null;
			const g = top ? top.lastChild : null;
			const t = g && g.querySelector ? g.querySelector('text') : null;
			fitSvgTextWidth(t, cord.w - 8, 8);
		};
		drawTextH(this.svgTopgroup, data, x, y, len, h, marg, this.color);
		fitLast();

		if(bztxt){
			y = y + h + marg;
			data = [bztxt];
			drawTextH(this.svgTopgroup, data, x, y, len, h, marg, this.color);
			fitLast();
		}

		// 流派 / 卦序 / 用神 / 卦身(盘内一行,随设置变)
		let a = this.analysis;
		if(a){
			let parts = [];
			let sc = a.settings && a.settings.school;
			let lbl = (LIUYAO_PRESETS[sc] && LIUYAO_PRESETS[sc].label) || (sc === 'custom' ? '自定义' : sc) || '';
			if(lbl){ parts.push('流派:' + lbl); }
			if(a.palaceType){ parts.push(a.palaceType.palace + '宫·' + a.palaceType.type); }
			if(a.yongShen){
				let yloc = (a.yongShen.located && a.yongShen.located.yong && a.yongShen.located.yong.candidates && a.yongShen.located.yong.candidates.length)
					? a.yongShen.located.yong.candidates.map((c)=>c.pos + '爻').join('/') : '不上卦';
				parts.push('用神:' + a.yongShen.yong + '(' + yloc + ')');
			}
			if(a.guaShen){ parts.push('卦身:' + a.guaShen.body + (a.guaShen.onChart ? '' : '伏')); }
			if(parts.length){
				y = y + h + marg;
				let str = parts.join('  ');
				let slen = cord.w;
				drawTextH(this.svgTopgroup, [str], cord.x + cord.w/2 - slen/2, y, slen, h, marg, this.color);
				fitLast();
			}
			// slen=cord.w 满宽行,右对齐与居中同席位——对齐档只作用于上两行短文本(满宽行天然两档同观)。
		}
	}

}

export default GZChart;
