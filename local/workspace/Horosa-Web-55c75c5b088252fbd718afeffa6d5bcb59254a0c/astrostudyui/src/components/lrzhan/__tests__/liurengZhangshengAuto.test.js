// 六壬「十二长生」下拉的「自动(随日干五行)」档:首项即自动、选中时标出此刻随日干取到的五行;
// 选自动 = 解除手选锁定并按当前课的日干立刻回算(与起课时同一取法);选具体五行 = 锁定。与金口诀同类下拉一致。
import { inputPanelMethods } from '../main/inputPanel';
import { inputMethods } from '../main/inputs';
import * as LRConst from '../../liureng/LRConst';
import React from 'react';

// 拆出的方法模块不自己 import React(应用里由打包注入全局),测试里补上
global.React = React;

const fake = (state)=>{
	const self = { state: { ...state }, snapshots: [] };
	self.setState = (patch, cb)=>{ self.state = { ...self.state, ...patch }; if(cb){ cb(); } };
	self.saveLiuRengAISnapshot = (params, liureng, runyear, wx)=>{ self.snapshots.push(wx); };
	return self;
};

test('下拉首项是「自动（随日干五行）」,其后五行各档 —— 档名与金口诀页同一写法(「木·甲乙寅卯」);收起时不带此刻五行(没起课时也不会显示一个并不存在的日干五行)', ()=>{
	const textOf = (o)=>[].concat(o.props.children).join('');
	for(const state of [{ wuxing: '土', liureng: null }, { wuxing: '木', liureng: { nongli: { dayGanZi: '甲子' } } }]){
		const opts = inputPanelMethods.genWuXingDoms.call({ state });
		expect(opts[0].props.value).toBe('auto');
		expect(textOf(opts[0])).toBe('自动（随日干五行）');
		expect(opts[0].props.label).toBe('自动');   // 收起时只显示「自动」两个字:不带此刻五行,窄栏 / 放大档里也不被截断
		expect(opts.slice(1, 6).map((o)=>o.props.value)).toEqual(LRConst.WuXing.map((w)=>w.elem));
		expect(opts.slice(1, 6).map(textOf)).toEqual(LRConst.WuXing.map((w)=>`${w.elem}·${w.ganzi}`));
		// 其后十干长生一组:自动·十干 + 甲…癸(阳顺阴逆)
		expect(opts.slice(6).map((o)=>o.props.value)).toEqual(['auto_gan', '甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸']);
		expect(textOf(opts[6])).toBe('自动（随日干·十干长生）');
		expect(textOf(opts[8])).toBe('十干·乙（阴逆）');
	}
});

test('选「自动·十干」:解除锁定,按当前课日干本身取十干长生并重存快照;再选「自动」回到日干五行', ()=>{
	const self = fake({ wuxing: '火', wuxingUserSet: true, liureng: { nongli: { dayGanZi: '乙丑' } } });
	inputMethods.onWuXingChange.call(self, 'auto_gan');
	expect(self.state.wuxingUserSet).toBe(false);
	expect(self.state.wuxingAutoGan).toBe(true);
	expect(self.state.wuxing).toBe('乙');
	inputMethods.onWuXingChange.call(self, 'auto');
	expect(self.state.wuxingAutoGan).toBe(false);
	expect(self.state.wuxing).toBe('木');
	expect(self.snapshots).toEqual(['乙', '木']);
});

test('选「自动」:解除锁定,按当前课日干回算五行并重存快照', ()=>{
	const self = fake({ wuxing: '火', wuxingUserSet: true, liureng: { nongli: { dayGanZi: '庚申' } } });
	inputMethods.onWuXingChange.call(self, 'auto');
	expect(self.state.wuxingUserSet).toBe(false);
	expect(self.state.wuxing).toBe(LRConst.GanZiWuXing['庚']);
	expect(self.snapshots).toEqual([LRConst.GanZiWuXing['庚']]);
});

test('选具体五行:锁定,此后起课不再随日干', ()=>{
	const self = fake({ wuxing: '金', wuxingUserSet: false, liureng: { nongli: { dayGanZi: '庚申' } } });
	inputMethods.onWuXingChange.call(self, '水');
	expect(self.state).toMatchObject({ wuxing: '水', wuxingUserSet: true });
});

test('还没起课(没有日干)时选「自动」:解除锁定、五行先留原值,下一次起课按日干取', ()=>{
	const self = fake({ wuxing: '土', wuxingUserSet: true, liureng: null });
	inputMethods.onWuXingChange.call(self, 'auto');
	expect(self.state).toMatchObject({ wuxing: '土', wuxingUserSet: false });
});
