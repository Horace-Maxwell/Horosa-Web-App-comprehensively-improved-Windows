/**
 * 壳更新台账 → 人话(Horosa_Desktop_Installer/web/shell_history.js):偏好设置与诊断中心共用这一份。
 * 守三件事:重开结果只认壳真写的那个值;同一次更新记了两条「完成」时合成一条;
 * 「已下载好」不许说成重开就装(要在主窗口点「重启更新」才装)。
 */
const path = require('path');

// horosa_win_shell_layout_v1(Windows 侧移植适配):这份台账翻译器是 Tauri 壳「偏好设置 / 诊断中心」两页共用的脚本,
// Windows 壳(Electron)没有这两页,也就没有这个文件。只在 Tauri 壳源缺席时跳过;壳源在场(macOS)逐字照跑。
const HISTORY_FILE = path.resolve(__dirname, '../../../../../Horosa_Desktop_Installer/web/shell_history.js');
const HAS_TAURI_WEB = require('fs').existsSync(HISTORY_FILE);
const History = HAS_TAURI_WEB ? require(HISTORY_FILE) : null;

(HAS_TAURI_WEB ? describe : describe.skip)('shell_history', () => {
	test('重开结果:只认 helper 写的 auto_relaunch_confirmed;pending_manual 不给说法', () => {
		expect(History.RELAUNCH.auto_relaunch_confirmed).toBe('已自动重开');
		expect(History.RELAUNCH.pending_manual).toBeUndefined();
		const rows = [{ event: 'install_confirmed', to: '3.17.0', ts: 10, relaunchStatus: 'pending_manual' }];
		expect(History.describe(rows[0], rows).detail).toBe('');
	});

	test('同一目标版本连着两条「完成」→ 合成一条:时刻取早的,有一条确认重开就算确认', () => {
		const rows = History.displayRows([
			{ event: 'staged_ready', from: '3.16.0', to: '3.17.0', ts: 1 },
			{ event: 'install_confirmed', to: '3.17.0', ts: 20, relaunchStatus: 'pending_manual' },
			{ event: 'install_confirmed', to: '3.17.0', ts: 30, relaunchStatus: 'auto_relaunch_confirmed' },
			{ event: 'check_failed', ts: 40 },
			{ event: 'install_confirmed', to: '3.18.0', ts: 50 },
		]);
		const done = rows.filter((r) => r.event === 'install_confirmed');
		expect(done).toHaveLength(2);
		expect(done[0]).toMatchObject({ to: '3.17.0', ts: 20, relaunchStatus: 'auto_relaunch_confirmed' });
		expect(History.describe(done[0], rows).text).toBe('更新完成 3.16.0 → 3.17.0');
		expect(History.describe(done[0], rows).detail).toBe('已自动重开');
		expect(done[1].to).toBe('3.18.0');
	});

	test('displayRows 不改原台账', () => {
		const src = [
			{ event: 'install_confirmed', to: '1.0.1', ts: 5 },
			{ event: 'install_confirmed', to: '1.0.1', ts: 3, relaunchStatus: 'auto_relaunch_confirmed' },
		];
		const snapshot = JSON.stringify(src);
		History.displayRows(src);
		expect(JSON.stringify(src)).toBe(snapshot);
	});

	test('「已下载好」写明要在主窗口点「重启更新」才装', () => {
		const d = History.describe({ event: 'staged_ready', to: '3.17.0' }, []);
		expect(d.text).toBe('新版本 3.17.0 已下载好');
		expect(d.detail).toContain('重启更新');
		expect(d.detail).not.toContain('重开星阙时安装');
	});

	test('下载没成功不承诺自动重试', () => {
		const d = History.describe({ event: 'download_error' }, []);
		expect(d.detail).not.toMatch(/自动再试/);
	});
});
