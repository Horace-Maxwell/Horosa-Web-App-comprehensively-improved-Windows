// 启动窗口:用户点的按钮自己失败了,一定要在底栏亮出来。
// 出错面板在场时底栏不重复右栏已写的原因;但「重建本机组件」这类按钮的失败右栏里没有 ——
// 原先只进折叠的过程记录,看着像点了没反应。
// 载真页面(index.html 正文)+ 真脚本(错误文案 / 桥 / 仪器 / app.js),桥换成假的。
import fs from 'fs';
import path from 'path';

const WEB = path.resolve(__dirname, '../../../../../Horosa_Desktop_Installer/web');
const read = (f)=>fs.readFileSync(path.join(WEB, f), 'utf8');
// horosa_win_shell_layout_v1(Windows 侧移植适配):载的是 Tauri 壳的启动窗口(web/index.html + app.js),Windows 壳(Electron)没有这些文件。
// Electron 侧启动窗口的同类合同在 desktop_installer_bundle/scripts/e2e_loading_screen.cjs(出错两栏 / 首选动作 / 按钮经桥到主进程)。
// 只在 Tauri 壳源缺席时跳过;壳源在场(macOS)逐字照跑。
const HAS_TAURI_WEB = fs.existsSync(path.join(WEB, 'index.html'));

function boot(invoke){
	const html = read('index.html');
	const body = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>'));
	document.body.innerHTML = body.slice(body.indexOf('>') + 1).replace(/<script[\s\S]*?<\/script>/g, '');
	window.__TAURI_INTERNALS__ = { invoke };
	['shell_errors.js', 'shell_bridge.js', 'launcher_armillary.js', 'app.js'].forEach((f)=>{
		// eslint-disable-next-line no-new-func
		new Function(read(f)).call(window);
	});
}

const flush = async ()=>{ for(let i = 0; i < 6; i += 1){ await Promise.resolve(); } };
const notice = ()=>document.getElementById('noticeLine');

beforeAll(()=>{
	if(!window.matchMedia){ window.matchMedia = ()=>({ matches: false, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){} }); }
});

(HAS_TAURI_WEB ? test : test.skip)('出错面板上点「重建本机组件」失败:底栏亮出「操作失败」(红色),不是只进过程记录', async ()=>{
	const invoke = jest.fn((cmd)=>(cmd === 'trigger_runtime_repair_command' ? Promise.reject(new Error('本机组件目录没有写权限')) : Promise.resolve(null)));
	boot(invoke);
	window.__horosaError({ badge: '需要处理', title: '本机服务没有起来', summary: '端口被占用', detail: '', recommendation: '重建本机组件', recoveryKind: 'runtime_failed', primaryAction: 'repair_runtime', secondaryActions: ['reveal_data'], rawError: 'port busy' });
	await flush();
	// 进出错态时原因写在右栏,底栏不重复
	expect(notice().classList.contains('hidden')).toBe(true);
	document.getElementById('recoveryPrimaryBtn').click();
	await flush();
	expect(invoke).toHaveBeenCalledWith('trigger_runtime_repair_command', undefined);
	expect(notice().classList.contains('hidden')).toBe(false);
	expect(notice().textContent).toContain('操作失败');
	expect(notice().textContent).toContain('写权限');
	expect(notice().classList.contains('lx-notice--error')).toBe(true);
});
