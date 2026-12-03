// 卜卦「判读参数」与择日「流派口径」的半宽下拉:收起态只露剥括号的短名,悬停要看得到完整标签
// (选项带 title = 完整标签;收起态那一格的 title 取它)。
import { HORARY_PARAM_SPEC } from '../../../divination/horary/horarySchools';
import { ELECTION_PARAM_SPEC } from '../../../divination/election/electionParams';
import { shortOptionLabel } from '../../../utils/shortOptionLabel';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
const ReactDOMServer = require('react-dom/server');

const decode = (s)=>s.replace(/&quot;/g, '"').replace(/&#x27;/g, '\'').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const selectedTitles = (html)=>[...html.matchAll(/class="ant-select-selection-item" title="([^"]*)"/g)].map((m)=>decode(m[1]));
// 取一项「短名 ≠ 完整标签」的选项(带括号补充说明的那种)
const pickLong = (specs, accept)=>{
	for(const sp of specs){
		if(!accept(sp)){ continue; }
		const o = (sp.options || []).find((x)=>x.value !== '' && shortOptionLabel(x.label) !== x.label);
		if(o){ return { sp, o }; }
	}
	return null;
};

test('卜卦判读参数:选了带括号说明的档,收起态悬停给完整标签', ()=>{
	const HoraryMain = require('../HoraryMain').default;
	const hit = pickLong(HORARY_PARAM_SPEC, (sp)=>sp.scope === 'horary' && sp.type !== 'switch');
	expect(hit).toBeTruthy();
	const page = new HoraryMain({});
	const el = page.renderAdvanced({ extra: { horaryOverrides: { [hit.sp.key]: hit.o.value } }, setExtra: ()=>{}, fields: {}, patchFields: ()=>{} });
	const titles = selectedTitles(ReactDOMServer.renderToStaticMarkup(el));
	expect(titles).toContain(hit.o.label);
	expect(titles).not.toContain(shortOptionLabel(hit.o.label));
});

test('择日流派口径:选了带括号说明的档,收起态悬停给完整标签;「随流派」档给出随的是哪一档', ()=>{
	const ElectionMain = require('../../election/ElectionMain').default;
	const hit = pickLong(ELECTION_PARAM_SPEC, ()=>true);
	expect(hit).toBeTruthy();
	const page = new ElectionMain({});
	const html = ReactDOMServer.renderToStaticMarkup(page.renderCalibreSection({ electionParams: { [hit.sp.key]: hit.o.value } }, ()=>{}));
	const titles = selectedTitles(html);
	expect(titles).toContain(hit.o.label);
	expect(titles.filter((t)=>t.startsWith('随流派（')).length).toBe(ELECTION_PARAM_SPEC.length - 1);
});
