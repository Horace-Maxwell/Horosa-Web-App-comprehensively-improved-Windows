// 挂载齿轮的下拉回显值与存值不同时(displayValue:刻家把存着的「阴盘·时间起局」回显成「拆补」),
// 点回显着的那一档 antd 不发 onChange —— 曾因此选不下去、存值一直是阴盘·时间起局。现在 onSelect 补发。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';

const selects = [];
jest.mock('../../xq-ui', ()=>{
	const R = require('react');
	const actual = jest.requireActual('../../xq-ui');
	const XQSelect = (props)=>{ selects.push(props); return R.createElement('div', null, props.children); };
	XQSelect.Option = ({ children })=>R.createElement('span', null, children);
	return { ...actual, XQSelect };
});
import TechniqueSettingsFields from '../TechniqueSettingsFields';

global.React = React;

it('刻家:点回显着的「拆补」把存值改成拆补;点存值本身(同值)不重复发', async ()=>{
	const host = document.createElement('div');
	const onChange = jest.fn();
	await act(async ()=>{ ReactDOM.render(<TechniqueSettingsFields schemaKey="qimen" draft={{ paiPanType: 4, qijuMethod: 'yinpan_time' }} baseline={{}} onChange={onChange} />, host); });
	const qiju = selects.filter((p)=>p.value === 'chaibu' && typeof p.onSelect === 'function').pop();
	expect(qiju).toBeTruthy();
	qiju.onSelect('chaibu');
	expect(onChange).toHaveBeenCalledWith('qijuMethod', 'chaibu');
	onChange.mockClear();
	qiju.onSelect('zhirun');   // 别的档走 onChange,这里不补发
	expect(onChange).not.toHaveBeenCalled();
	ReactDOM.unmountComponentAtNode(host);
});
