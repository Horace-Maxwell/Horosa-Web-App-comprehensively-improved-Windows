// 择日左栏「用事类型」下拉(33 项 + 6 组标题):可键入筛选、面板加高。
// 筛选走 XQSelect 缺省的单源比对(utils/scriptMode.scriptFilterBy,界面简繁兼容),按 label 比:
// 打用事名只出那一项,打组名整组出 —— 不能按 value(英文代码)比,也不能因组内有一项命中就把整组都放出来。
import { XQSelect } from '../../xq-ui';
import { ELECTION_TOPICS, ELECTION_TOPIC_GROUPS } from '../ElectionMain';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
const ElectionMain = require('../ElectionMain').default;

function findEl(el, pred){
	if(!el || typeof el !== 'object'){ return null; }
	if(Array.isArray(el)){ for(const c of el){ const hit = findEl(c, pred); if(hit){ return hit; } } return null; }
	if(el.props && pred(el)){ return el; }
	return el.props ? findEl(el.props.children, pred) : null;
}
function topicSelect(){
	const page = new ElectionMain({});
	const left = page.renderLeftExtra({ extra: { topicId: 'marriage' }, setExtra: ()=>{}, fields: {}, chart: null, setTime: ()=>{}, patchFields: ()=>{} });
	return findEl(left, (e)=>e.type === XQSelect && e.props.value === 'marriage');
}
// rc-select 的组筛选:组名命中 → 整组;否则组内逐项筛
function filterTree(sel, input){
	const f = XQSelect.render(sel.props, null).props.filterOption;
	const out = [];
	[].concat(sel.props.children).forEach((g)=>{
		const opts = [].concat(g.props.children).filter(Boolean).map((o)=>({ value: o.props.value, label: o.props.label, children: o.props.children }));
		const group = { label: g.props.label, options: opts };
		if(f(input, group)){ out.push(...opts.map((o)=>o.value)); return; }
		opts.forEach((o)=>{ if(f(input, o)){ out.push(o.value); } });
	});
	return out;
}

describe('择日用事类型下拉', ()=>{
	test('可键入筛选、面板约 400 高;33 项 6 组全在', ()=>{
		const sel = topicSelect();
		expect(sel).toBeTruthy();
		expect([sel.props.showSearch, sel.props.listHeight, sel.props.optionFilterProp]).toEqual([true, 400, 'label']);
		expect(sel.props.filterOption).toBeUndefined();   // 用 XQSelect 缺省的单源比对
		const groups = [].concat(sel.props.children);
		expect(groups.map((g)=>g.props.label)).toEqual(ELECTION_TOPIC_GROUPS.map((g)=>g.label));
		expect(filterTree(sel, '').sort()).toEqual(ELECTION_TOPICS.map((t)=>t.value).sort());
	});
	test('打用事名只出那一项;打组名整组出;英文代码不算命中', ()=>{
		const sel = topicSelect();
		expect(filterTree(sel, '手术')).toEqual(['surgery']);
		expect(filterTree(sel, '理发')).toEqual(['haircut']);
		expect(filterTree(sel, '护符')).toEqual(ELECTION_TOPIC_GROUPS.find((g)=>g.label === '术法护符').values);   // 组名「术法护符」命中 → 整组
		expect(filterTree(sel, '医疗身体')).toEqual(ELECTION_TOPIC_GROUPS.find((g)=>g.label === '医疗身体').values);
		expect(filterTree(sel, 'surgery')).toEqual([]);
	});
	test('有可访问名(读屏念「用事类型」);筛选无结果时空态写中文「没有这个用事」', ()=>{
		const sel = topicSelect();
		expect([sel.props['aria-label'], sel.props.notFoundContent]).toEqual(['用事类型', '没有这个用事']);
		const ReactDOMServer = require('react-dom/server');
		const html = ReactDOMServer.renderToStaticMarkup(sel);
		expect(html).toMatch(/<input[^>]*aria-label="用事类型"/);
	});
});
