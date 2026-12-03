// 「AI导出设置」弹窗关了再开:开着即时落盘不得先把上一次关时的旧设置写回存储(弹窗关着时别处改过的设置会被短暂盖掉、
// 跨窗收到旧值)。重开那一拍之后的每一次落盘都必须是这一次打开时读到的新设置。
const mockSaves = [];
jest.mock('../../../utils/aiExport', ()=>{
	const actual = jest.requireActual('../../../utils/aiExport');
	return { ...actual, saveAIExportSettings: (s)=>{ mockSaves.push(JSON.parse(JSON.stringify(s))); return actual.saveAIExportSettings(s); } };
});
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import AIExportSettingsModal from '../AIExportSettingsModal';
import { loadAIExportSettings } from '../../../utils/aiExport';

const actualSave = jest.requireActual('../../../utils/aiExport').saveAIExportSettings;
if(!window.matchMedia){
	window.matchMedia = (q)=>({ matches: false, media: q, onchange: null, addListener: ()=>{}, removeListener: ()=>{}, addEventListener: ()=>{}, removeEventListener: ()=>{}, dispatchEvent: ()=>false });
}

let host;
beforeEach(()=>{ window.localStorage.clear(); mockSaves.length = 0; host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; });

const render = (open, openSeq)=>act(()=>{ ReactDOM.render(<AIExportSettingsModal open={open} openSeq={openSeq} onClose={()=>{}} />, host); });

test('重开:弹窗关着时别处改了设置,再打开后每一次落盘都是新设置(不先写回旧的)', ()=>{
	actualSave({ ...loadAIExportSettings(), prefs: { ...loadAIExportSettings().prefs, format: 'v2', legend: false } });
	render(true, 1);
	render(false, 1);
	actualSave({ ...loadAIExportSettings(), prefs: { ...loadAIExportSettings().prefs, format: 'v1', legend: true } });   // 关着时别处改的
	mockSaves.length = 0;
	render(true, 2);
	expect(mockSaves.length).toBeGreaterThan(0);
	expect(mockSaves.map((s)=>`${s.prefs.format}/${s.prefs.legend}`)).toEqual(mockSaves.map(()=>'v1/true'));
	expect(loadAIExportSettings().prefs).toMatchObject({ format: 'v1', legend: true });
});
