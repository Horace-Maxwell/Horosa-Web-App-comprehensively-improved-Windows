// 同主一星 / 「综合」兜底 / 法 E 拆不开 —— 真后端真时刻(:8899 在线才跑,离线 skip)。
// 四张伦敦(51n30 0w07)UTC 盘,经典主流档(Regiomontanus、托勒密界经典传本、Ptolemy 三分、福点不反转):
//   A 2026-03-01 08:30 问疾病:命主 = 6 宫主 = 金星;
//   B 2026-05-02 03:00 问事业:命主 = 10 宫主 = 木星(月亮天蝎落陷);
//   C 2026-03-01 23:00 综合:命主火星,月亮只对冲入相火星;
//   D 2026-04-01 02:00 问财物 + 法 E:命主 = 2 宫主 = 土星,2 宫头 almuten 也是土星。
import http from 'http';
import { runHorary, __resetHoraryMemoForTest } from '../horaryEngine';
import { horaryJudgeOpts } from '../horarySchools';
import { buildHorarySnapshot } from '../horarySnapshot';

function probeAlive(){
	return new Promise((resolve) => {
		const req = http.request({ host: '127.0.0.1', port: 8899, path: '/healthz', method: 'GET', timeout: 2500 }, (res) => { resolve(res.statusCode === 200); res.resume(); });
		req.on('error', () => resolve(false));
		req.on('timeout', () => { req.destroy(); resolve(false); });
		req.end();
	});
}
function fetchChart(date, time){
	const body = JSON.stringify({ date, time, zone: '+00:00', lat: '51n30', lon: '0w07', hsys: 2, zodiacal: 0, tradition: 1, termsVariant: 2, triplicity: 'Ptolemaic', lotReversal: 0 });
	return new Promise((resolve) => {
		const req = http.request({ host: '127.0.0.1', port: 8899, path: '/', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }, timeout: 30000 }, (res) => {
			let buf = '';
			res.on('data', (d) => { buf += d; });
			res.on('end', () => { try{ resolve(JSON.parse(buf)); }catch(e){ resolve(null); } });
		});
		req.on('error', () => resolve(null));
		req.on('timeout', () => { req.destroy(); resolve(null); });
		req.write(body); req.end();
	});
}
const judge = (R, cat, overrides) => { __resetHoraryMemoForTest(); return runHorary(R, cat, horaryJudgeOpts('classical', overrides || null, null)); };
const texts = (v) => v.positive.concat(v.negative).map((x) => x.text);
const dupes = (arr) => arr.filter((x, i) => arr.indexOf(x) !== i);

describe('同主一星等(真后端真时刻)', () => {
	const C = {};
	beforeAll(async () => {
		if(!(await probeAlive())){
			// eslint-disable-next-line no-console
			console.warn('[horarySharedRulerRealCharts] :8899 不在线,真盘用例跳过');
			return;
		}
		const pick = async (k, d, t) => { const R = await fetchChart(d, t); if(R && R.chart){ C[k] = R; } };
		await pick('A', '2026/03/01', '08:30:00');
		await pick('B', '2026/05/02', '03:00:00');
		await pick('C', '2026/03/01', '23:00:00');
		await pick('D', '2026/04/01', '02:00:00');
	}, 120000);

	it('A 问疾病(金星兼任):legacy / v2 证词不成对重复,三分按职位数(金星两份 + 月亮),恒星只一行', () => {
		if(!C.A) return;
		const j = judge(C.A, 'health');
		expect([j.significators.querentKey, j.significators.quesitedKey]).toEqual(['venus', 'venus']);
		expect(dupes(texts(j.verdict))).toEqual([]);
		expect([j.thirds.count, j.thirds.total, j.thirds.fraction, j.thirds.sharedStar, j.thirds.stars]).toEqual([3, 3, 'all', true, 2]);
		expect([j.verdict.posScore, j.verdict.negScore, j.verdict.leaning]).toEqual([4, 5, 'even']);
		const v2 = judge(C.A, 'health', { verdictProfile: 'v2' });
		expect(dupes(texts(v2.verdict))).toEqual([]);
		expect(dupes(j.fixedStars.map((s) => `${s.star}@${s.pointLon}`))).toEqual([]);
		expect(j.fixedStars.some((s) => s.point === '命主/事项·金星')).toBe(true);
		expect(buildHorarySnapshot(j, C.A, {})).not.toMatch(/命主·金星：[^\n]*；事项·金星：/);
	});

	it('A 法 D:三分的不同星是月亮与金星,月亮升格跳过、不对月亮说「命主星无力」', () => {
		if(!C.A) return;
		const j = judge(C.A, 'health', { onePlanetBoth: 'D' });
		expect(j.significators.querentKey).toBe('moon');
		expect(j.thirds.safe.concat(j.thirds.unsafe).sort()).toEqual(['moon', 'venus']);
		expect(j.moonPromotion.promote).toBe(false);
		expect(j.moonPromotion.reasons).not.toContain('命主星无力（落陷/游走）');
	});

	it('B 问事业(木星兼 1 / 10 宫):木星状态只计一次;三分木星安全(两份)、月亮落陷 → 2/3,legacy 4:3 势均', () => {
		if(!C.B) return;
		const j = judge(C.B, 'career');
		expect([j.significators.querentKey, j.significators.quesitedKey]).toEqual(['jupiter', 'jupiter']);
		expect(dupes(texts(j.verdict))).toEqual([]);
		expect([j.thirds.safe, j.thirds.unsafe, j.thirds.count, j.thirds.fraction]).toEqual([['jupiter'], ['moon'], 2, '2/3']);
		expect([j.verdict.posScore, j.verdict.negScore, j.verdict.leaning]).toEqual([4, 3, 'even']);
	});

	it('C 综合:月亮只入相命主星火星 → 不把火星选成事项主,不报同主一星', () => {
		if(!C.C) return;
		const j = judge(C.C, 'general');
		expect(j.significators.querentKey).toBe('mars');
		expect(j.significators.quesitedKey).not.toBe('mars');
		expect(j.significators.sharedRuler).toBe(null);
		expect(j.moonPromotion.reasons).not.toContain('同主一星');
	});

	it('D 问财物 + 法 E:宫头 almuten 即共用星土星 → 注记写未能拆分,按不特别处置', () => {
		if(!C.D) return;
		const j = judge(C.D, 'wealth', { onePlanetBoth: 'E' });
		expect([j.significators.querentKey, j.significators.quesitedKey]).toEqual(['saturn', 'saturn']);
		expect(j.almuten.quesitedCusp.winners).toEqual(['saturn']);
		expect(j.significators.sharedRuler.note).toBe('同主一星（法E）未能拆分：宫头 almuten 即共用星 土星，按不特别处置。');
	});
});
