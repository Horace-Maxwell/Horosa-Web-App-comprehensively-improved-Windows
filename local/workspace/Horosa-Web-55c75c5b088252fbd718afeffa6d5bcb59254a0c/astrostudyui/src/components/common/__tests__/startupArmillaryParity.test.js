import fs from 'fs';
import path from 'path';
import vm from 'vm';
import crypto from 'crypto';
import { renderArmillary, ARMILLARY_VIEW } from '../startupArmillary';

// 启动等待层与壳启动窗口必须是同一架浑天仪:壳那份是独立静态文件(Horosa_Desktop_Installer/web/launcher_armillary.js),
// 前端这份是打包进主界面的模块,两边 import 不到同一个文件 —— 用对拍守住「单一画法」:同样的参数必须画出逐字节相同的 SVG。
// 壳启动窗口只闪约半秒,之后十秒左右由启动等待层顶着(壳提前导航进主界面),两边长得不一样用户就会看到「画面跳了」。
const ROOT = path.resolve(__dirname, '../../../../../..');
const SHELL_WEB = path.join(ROOT, 'Horosa_Desktop_Installer', 'web');
const present = fs.existsSync(path.join(SHELL_WEB, 'launcher_armillary.js'));

function loadShellEngine(){
	const sandbox = { window: {} };
	vm.runInNewContext(fs.readFileSync(path.join(SHELL_WEB, 'launcher_armillary.js'), 'utf8'), sandbox);
	return sandbox.window.HorosaArmillary;
}

describe('启动等待层浑天仪 = 壳启动窗口浑天仪', ()=>{
	it('同参数画出逐字节相同的 SVG(暗 / 亮两套环色)', ()=>{
		if(!present){ return; }
		const shell = loadShellEngine();
		[
			{ uid: 'lx', palette: { rn: '#c7a26a', rf: '#3a3022' } },
			{ uid: 'sg', palette: { rn: '#8a6a3c', rf: '#ddd0b6' } },
			{},
		].forEach((opts)=>{
			expect(renderArmillary(opts)).toBe(shell.render(opts));
		});
		expect(ARMILLARY_VIEW).toEqual(shell.VIEW);
	});

	it('正中星阙标志用的是同一张蒙版图', ()=>{
		if(!present){ return; }
		const sha = (p)=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
		expect(sha(path.join(__dirname, '../../../assets/horosa-glyph-mask.png'))).toBe(sha(path.join(SHELL_WEB, 'horosa-glyph-mask.png')));
	});
});
