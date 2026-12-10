import fs from 'fs';
import path from 'path';
import vm from 'vm';
import crypto from 'crypto';
import { renderArmillary, ARMILLARY_VIEW } from '../startupArmillary';

// horosa_launcher_armillary_v1(Windows overlay 用例):Windows 桌面壳的启动窗口(desktop_installer_bundle/electron/loading.html)
// 与主界面的启动等待层必须是同一架浑天仪、同一组色值、同样的四步 —— 壳在后端就绪之前就把窗口切进主界面,
// 两处先后出现在同一个窗口里,长得不一样用户看到的就是「画面跳了」。
// 同目录的 startupArmillaryParity.test.js 按另一种仓库布局找壳页面,在本仓库里找不到、恒走空分支;这一份按本仓库布局对拍。
// 壳目录不在(产品源被单独拿出去用)时同样跳过。
const REPO_ROOT = path.resolve(__dirname, '../../../../../../../..');
const SHELL_DIR = path.join(REPO_ROOT, 'desktop_installer_bundle', 'electron');
const present = fs.existsSync(path.join(SHELL_DIR, 'launcher-armillary.js'));
const read = (p)=>fs.readFileSync(p, 'utf8');

function loadShellEngine(){
	const sandbox = { window: {} };
	vm.runInNewContext(read(path.join(SHELL_DIR, 'launcher-armillary.js')), sandbox);
	return sandbox.window.HorosaArmillary;
}

describe('Windows 壳启动窗口 = 主界面启动等待层', ()=>{
	it('同参数画出逐字节相同的浑天仪(暗 / 亮两套环色 + 缺省)', ()=>{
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
		expect(sha(path.join(SHELL_DIR, 'horosa-glyph-mask.png'))).toBe(sha(path.join(__dirname, '../../../assets/horosa-glyph-mask.png')));
	});

	it('两处用同一组色值与同样的四步(壳两页都画这架仪器)', ()=>{
		if(!present){ return; }
		const gate = read(path.join(__dirname, '../StartupGate.js'));
		const loading = read(path.join(SHELL_DIR, 'loading.html'));
		const progress = read(path.join(SHELL_DIR, 'update-progress.html'));
		// 启动等待层的色值(--sg-*)→ 壳页面的同义变量
		const pairs = [
			['--sg-bg', '--bg'], ['--sg-fg', '--fg'], ['--sg-mut', '--mut'], ['--sg-acc', '--acc'], ['--sg-acc-text', '--acc-text'],
			['--sg-trk', '--arm-trk'], ['--sg-prog', '--arm-prog'], ['--sg-cap', '--arm-cap'], ['--sg-glyph', '--arm-glyph'],
		];
		const values = (src, name)=>{
			const out = [];
			const re = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{3,8})`, 'g');
			let m = re.exec(src);
			while(m){ out.push(m[1].toLowerCase()); m = re.exec(src); }
			return out;
		};
		pairs.forEach(([sg, lx])=>{
			const want = values(gate, sg);
			expect(want.length).toBe(2);   // 亮 / 暗各一处:取不到值 = 本用例的判据失效,不许静默通过
			expect(values(loading, lx)).toEqual(want);
		});
		['--bg', '--fg', '--mut', '--acc-text', '--arm-trk', '--arm-prog', '--arm-cap', '--arm-glyph'].forEach((name)=>{
			expect(values(progress, name)).toEqual(values(loading, name));
		});
		// 仪器环色(画进 SVG 的那两个):等待层 PALETTE 常量 → 壳页面 --arm-rn / --arm-rf
		const pal = /dark:\s*\{\s*rn:\s*'(#[0-9a-f]{6})',\s*rf:\s*'(#[0-9a-f]{6})'\s*\},\s*light:\s*\{\s*rn:\s*'(#[0-9a-f]{6})',\s*rf:\s*'(#[0-9a-f]{6})'/.exec(gate);
		expect(pal).toBeTruthy();
		[loading, progress].forEach((page)=>{
			expect(values(page, '--arm-rn')).toEqual([pal[3], pal[1]]);
			expect(values(page, '--arm-rf')).toEqual([pal[4], pal[2]]);
		});
		const steps = /const STEP_NAMES = \[([^\]]+)\];/.exec(gate);
		expect(steps).toBeTruthy();
		const names = steps[1].split(',').map((s)=>s.trim().replace(/^'|'$/g, ''));
		expect(names.length).toBe(4);
		names.forEach((name)=>{ expect(loading).toContain(`<span class="step-name">${name}</span>`); });
		// 「请稍候」「日常启动 / 正在打开星阙」「版本更新 / 正在恢复启动」两处同一句
		['请稍候', '日常启动', '正在打开星阙', '版本更新', '正在恢复启动', '只做检查，不改动你的命盘、事盘和设置。'].forEach((line)=>{
			expect(gate).toContain(line);
			expect(loading).toContain(line);
		});
	});

	it('壳的提示 / 确认对话框与安装提示窗也是这一套(同一架仪器、同一组色值)', ()=>{
		if(!present){ return; }
		const dialogPage = path.join(SHELL_DIR, 'shell-dialog.html');
		if(!fs.existsSync(dialogPage)){ return; }
		const loading = read(path.join(SHELL_DIR, 'loading.html'));
		const dialog = read(dialogPage);
		const values = (src, name)=>{
			const out = [];
			const re = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{3,8})`, 'g');
			let m = re.exec(src);
			while(m){ out.push(m[1].toLowerCase()); m = re.exec(src); }
			return out;
		};
		['--bg', '--fg', '--mut', '--acc', '--acc-text', '--arm-rn', '--arm-rf', '--arm-trk', '--arm-prog', '--arm-cap', '--arm-glyph'].forEach((name)=>{
			const want = values(loading, name);
			expect(want.length).toBe(2);   // 亮 / 暗各一处
			expect(values(dialog, name)).toEqual(want);
		});
		expect(dialog).toContain('<script src="./launcher-armillary.js"></script>');
		expect(dialog).toContain('./horosa-glyph-mask.png');
		// 安装提示窗(系统 PowerShell 画的小窗,恒为暗色):底、字、进度条用启动窗口暗色那一组
		const splash = read(path.join(SHELL_DIR, 'update-splash.js'));
		const dark = (name)=>values(loading, name)[1];
		[dark('--bg'), dark('--fg'), dark('--mut'), dark('--acc'), dark('--arm-trk')].forEach((hex)=>{
			expect(splash).toContain(`'${hex}'`);
		});
	});
});
