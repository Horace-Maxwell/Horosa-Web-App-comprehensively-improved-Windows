import * as forge from 'node-forge';
import { Component, } from 'react';
import * as ReactQuillModule from 'react-quill';
import 'react-quill/dist/quill.snow.css';
// 🔒 react-quill 1.3.5 是 CJS 老包;prod 构建 default interop 可能解析成 undefined →
//   <ReactQuill/> 报 "Element type is invalid: got undefined"。取 default||本体,两种 interop 都稳。
const ReactQuill = (ReactQuillModule && ReactQuillModule.default) || ReactQuillModule;
import styles from '../css/styles.less';


class RichEditor extends Component{

	constructor(props){
		super(props);

		this.state = {

		};

		this.onChange = this.onChange.bind(this);
	}

	onChange(val){
		if(this.props.onChange){
			this.props.onChange(val);
		}
	}

	componentDidMount(){

	}


	render(){
		let height = this.props.height ? this.props.height : 400;
		let readonly = this.props.readOnly ? true : false;
		let val = this.props.value ? this.props.value : '';

		// 外框一圈主题边线;工具条与正文上下排,正文占满剩下的高度、自己滚(此前外框是 3px 立体凹边、正文高 = 外框高 − 20,
		// 没扣掉 42px 的工具条 → 正文溢出外框,下面多出一个空框;工具条边线是写死的浅灰,暗色下很扎眼)
		return (
			<div className={`horosa-rich-editor ${styles.scrollbar}`} style={{height: height}}>
				<ReactQuill
					theme="snow" 
					readOnly={readonly}
					placeholder={this.props.placeholder}
					value={val}
					onChange={this.onChange}
				/>
			</div>
		);
	}
}


export default RichEditor;
