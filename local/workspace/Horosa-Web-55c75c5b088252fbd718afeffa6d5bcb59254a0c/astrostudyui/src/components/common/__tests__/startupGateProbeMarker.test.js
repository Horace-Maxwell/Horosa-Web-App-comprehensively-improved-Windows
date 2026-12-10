const fs = require('fs');
const path = require('path');
const { jsxNodes } = require('../../../utils/__tests__/helpers/jsxProps');

// 启动遮罩(本地后端首个心跳回来前盖全屏)带一个稳定记号;离屏版面探针进页先等它撤掉再量,
// 一直盖着就如实报错 —— 否则量到的是遮罩下面没露出来的页(判据自证假红、正式体检假绿)。
// 记号与探针两头各改一边就断,这里把两头锁在一起。
const MARK = 'data-horosa-startup-gate';

describe('启动遮罩记号 × 离屏探针等它撤掉', ()=>{
	test('遮罩根节点带记号', ()=>{
		const src = fs.readFileSync(path.resolve(__dirname, '../StartupGate.js'), 'utf8');
		const roots = jsxNodes(src, 'div').filter((n)=>/\bhorosa-sg\b/.test(String(n.attrs.className)) && !/horosa-sg-/.test(String(n.attrs.className)));
		expect(roots).toHaveLength(1);
		expect(roots[0].attrs).toHaveProperty(MARK);
		expect(roots[0].attrs.role).toMatch(/status/);
	});

});
