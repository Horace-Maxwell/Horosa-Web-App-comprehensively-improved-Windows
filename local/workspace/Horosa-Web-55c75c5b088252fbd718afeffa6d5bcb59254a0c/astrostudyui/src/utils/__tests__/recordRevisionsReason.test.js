// 记录历史版本可带「为什么留这一版」(应用自己改写前留的那版,如「自动整理前」):库里存下、「历史版本」列表照写、AI 工具照回;
// 普通保存留的版本不带(列表不多出一个括号)。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { pushRecordRevision, listRecordRevisions, __resetRevisionsForTests } from '../recordRevisions';
import RecordRevisionsModal from '../../components/common/RecordRevisionsModal';
import * as localcases from '../localcases';
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { __resetLedgerForTests } from '../aiTools/ledger';

global.React = global.React || React;

let host;
beforeEach(()=>{
	window.localStorage.clear();
	__resetRevisionsForTests();
	__resetToolsForTests(); __resetLedgerForTests(); registerBuiltinTools();
	host = document.createElement('div'); document.body.appendChild(host);
});
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; });

test('带原因的版本:库里存下、列表照写、工具照回;不带原因的不多出括号', async ()=>{
	const saved = localcases.upsertLocalCase({ event: '甲事', caseType: 'horary', divTime: '2026-05-01 10:00:00' });
	const rec = localcases.getLocalCase(saved.cid);
	await pushRecordRevision('case', rec, { force: true, reason: '自动整理前' });
	await pushRecordRevision('case', { ...rec, event: '乙事' }, { force: true });
	const revs = await listRecordRevisions('case', rec.cid);
	expect(revs.map((r)=>r.reason || '')).toEqual(['', '自动整理前']);
	await act(async ()=>{ ReactDOM.render(<RecordRevisionsModal visible storeLabel='case' record={rec} onClose={()=>{}} onRestoreAsCopy={()=>{}} />, host); await new Promise((r)=>setTimeout(r, 0)); });
	const text = document.body.textContent;
	expect((text.match(/\(自动整理前\)/g) || []).length).toBe(1);
	const l = await runTool('list_record_revisions', { recordId: rec.cid }, { origin: 'in-app', requestId: 'rev-reason' });
	expect(l.ok).toBe(true);
	expect(l.data.revisions.map((r)=>r.reason || '')).toEqual(['', '自动整理前']);
});
