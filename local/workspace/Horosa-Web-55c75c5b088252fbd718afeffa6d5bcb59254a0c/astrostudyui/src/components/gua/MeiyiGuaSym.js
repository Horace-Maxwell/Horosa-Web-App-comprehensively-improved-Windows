import { Component } from 'react';
import { Row, Col } from 'antd';
import * as Constants from '../../utils/constants';
import request from '../../utils/request';
import { randomNum, littleEndian } from '../../utils/helper';
import { Gua8, getGua8, } from '../gua/GuaConst';
import GuaSym from './GuaSym';
import GuaChartDiv from './GuaChartDiv';
import { XQSelect as Select } from '../xq-ui';

import { getLayoutViewportHeight } from '../../utils/shellZoom';   // 版面尺寸一律读布局域(壳缩放下 documentElement.client* 恒为物理域)
const { Option } = Select;

export default class MeiyiGuaSym extends Component{
    constructor(props) {
		super(props);

        this.state = {
            gua: null,
            guaMap: null,
        }

        this.genGua8Dom = this.genGua8Dom.bind(this);
        this.changeGua = this.changeGua.bind(this);

        this.requestGuaDescReturn = this.requestGuaDescReturn.bind(this);
		this.requestGuaDesc = this.requestGuaDesc.bind(this);

    }

	async requestGuaDescReturn(){
		let desc = null;
		let gua = this.state.gua;

		if(gua){
			let params = {
				name: [gua],
			};
			
			const descdata = await request(`${Constants.ServerRoot}/gua/meiyi`, {
				body: JSON.stringify(params),
			});
	
			const descresult = descdata && descdata[Constants.ResultKey];

			desc = descresult ? descresult[gua] : null;
 		}

		return desc;
	}

	async requestGuaDesc(){
		// 请求代次:只认最后一次取卦辞(连换卦时,上一卦的卦辞晚回不得盖掉当前卦)
		const seq = (this._descReqSeq = (this._descReqSeq || 0) + 1);
		let desc = await this.requestGuaDescReturn();
		if(seq !== this._descReqSeq || this.unmounted){ return; }
		this.setState({
			guaMap: desc,
		}, ()=>{
           if(this.props.onChange){
                this.props.onChange(desc);
            }
        });
	}

    changeGua(val, options){
        let rec = options.props.record;
        let st = this.state;
        if(st.gua && st.gua === rec.name){
            if(this.props.onChange){
                this.props.onChange(rec);
            }            
        }else{
            this.setState({
                gua: val,
            }, ()=>{
                this.requestGuaDesc();
            });    
        }
    }

    genGua8Dom(){
        let ops = Gua8.map((item, idx)=>{
            return (
                <Option key={`s1-${idx}`} value={item.name} record={item}>{item.name}&nbsp;--&nbsp;{item.abrname}</Option>
            )
        });
        let dom = (
            <Select style={{width: '100%'}} onChange={this.changeGua} value={this.state.gua || undefined} size='small' placeholder={this.props.placeholder || '选一卦'} aria-label={this.props.placeholder || '选一卦'}>
                {ops}
            </Select>
        );
        return dom;
    }

    componentWillUnmount(){
        this.unmounted = true;
    }

    componentDidMount(){
        let val = this.props.value;
        let st = this.state;
        if(val && st.gua === null){
            this.setState({
                gua: val.name,
                guaMap: val,
            });
        }
    }

    render(){
        let height = this.props.height ? this.props.height : getLayoutViewportHeight() - 50;

        let gua8dom = this.genGua8Dom();


        let val = this.state.guaMap;
        if(this.props.newValue && this.props.value){
            val = this.props.value;
            setTimeout(() => {
                let gua = null;
                let guamap = null;
                if(val){
                    guamap = val;
                    gua = getGua8(guamap.name);
                }
                // 🔒 防崩:getGua8 对未登记名返 undefined → gua.name 抛 TypeError(setTimeout 内,React 边界捕不到)。缺即跳过。
                if(!gua){ return; }
                let st = this.state;
                st.gua = gua.name;
                st.guaMap = guamap;
                if(this.props.onChange){
                    this.props.onChange(guamap);
                }
            }, 100);
        }

        const fill = !!this.props.fill;
        const FILL_COL = { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 };
        return (
            <div style={fill ? FILL_COL : undefined}>
                <Row gutter={8} style={fill ? { flex: 'none' } : undefined}>
                    <Col span={18}>
                        {gua8dom}
                    </Col>
                    <Col span={6}>
                        {val ? <GuaChartDiv value={val} height={30} width={40} /> : null}
                    </Col>
                </Row>
                <div style={fill ? { flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column' } : undefined}>
                    <GuaSym value={val} height={height} fill={fill} />
                </div>
            </div>
        )
    }

}
