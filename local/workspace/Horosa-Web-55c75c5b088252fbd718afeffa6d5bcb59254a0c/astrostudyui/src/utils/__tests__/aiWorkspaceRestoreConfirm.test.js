// AI 分析页「恢复 AI 工作区」确认框:破坏性替换 —— 默认聚焦「取消」(回车不直接替换)、确认钮标危险色;
// 说明分条写,「几本书没带正文」单独一条;取消什么都不动。
jest.mock('../aiAnalysisExport', ()=>({
	parseWorkspaceBackupBlob: jest.fn(async ()=>({ snapshotVersion: 1, stores: { materials: [{ id: 'm1', name: '书', fileHash: 'fh', bodyOmitted: true }, { id: 'm2', name: '笔记' }], conversations: [] } })),
	base64ToBlob: jest.fn(), exportConversationByFormat: jest.fn(), saveBlobToBrowser: jest.fn(),
}));
import { Modal } from 'antd';
import { restoreWorkspaceBackup, workspaceRestoreNotes } from '../../components/aianalysis/main/conversationActions';

describe('恢复 AI 工作区的确认框', ()=>{
	test('🔴 默认聚焦「取消」、确认钮标危险色;取消不动库', async ()=>{
		const spy = jest.spyOn(Modal, 'confirm').mockImplementation((cfg)=>{ setTimeout(()=>cfg.onCancel(), 0); return { destroy(){} }; });
		const loadWorkspace = jest.fn(async ()=>{});
		try{
			await restoreWorkspaceBackup({ loadWorkspace, resetConversationDraft: jest.fn() }, new Blob(['x']));
			const cfg = spy.mock.calls[0][0];
			expect(cfg.autoFocusButton).toBe('cancel');
			expect(cfg.okButtonProps).toEqual({ danger: true });
			expect(cfg.okText).toBe('确认恢复');
			expect(loadWorkspace).not.toHaveBeenCalled();
		}finally{ spy.mockRestore(); }
	});
	test('说明分条:没带正文的书单独一条;句子里不混半角冒号 / 分号 / 问号', ()=>{
		const notes = workspaceRestoreNotes({ present: ['materials', 'conversations'], absent: ['templates'], total: 2, bookBodiesOmitted: 1, unified: true });
		expect(notes).toHaveLength(5);
		expect(notes.filter((t)=>/本书没带正文/.test(t))).toHaveLength(1);
		expect(notes.find((t)=>/本书没带正文/.test(t))).toMatch(/^这份备份里有 1 本书没带正文/);
		notes.forEach((t)=>{ expect(t).not.toMatch(/[:;?]/); });
		expect(notes.some((t)=>/^替换前会先做内存快照/.test(t))).toBe(true);   // 快照只在内存里(不落盘):照实写「内存」
		expect(workspaceRestoreNotes({ present: ['materials'], absent: [], total: 1 }).some((t)=>/没带正文|全量备份包/.test(t))).toBe(false);
	});
});
