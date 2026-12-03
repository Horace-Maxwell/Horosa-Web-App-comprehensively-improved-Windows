// 典籍句读情况:书库四种 reading_status 全登记,界面与 AI 工具同一份;没有一种落到「加了句读」的缺省句
import { dianjiReadingStatusText } from '../dianjiText';

it('四种状态各有自己的说法,白文 / 影印本不说「加了句读」', ()=>{
	const s = ['machine-punctuated-initial', 'source-punctuation-reflowed', 'source-unpunctuated', 'scan-only'];
	const ui = s.map((k)=>dianjiReadingStatusText(k));
	expect(new Set(ui).size).toBe(4);
	expect(dianjiReadingStatusText('source-unpunctuated')).toMatch(/白文/);
	expect(dianjiReadingStatusText('scan-only')).toMatch(/影印/);
	[...ui, ...s.map((k)=>dianjiReadingStatusText(k, true))].forEach((t)=>expect(t).not.toMatch(/^阅读层在底本上加了句读/));
	expect(dianjiReadingStatusText('what')).toMatch(/没有登记/);
});
