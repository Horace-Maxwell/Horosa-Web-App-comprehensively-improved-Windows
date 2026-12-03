// 界面切到繁体时,卜卦完成段与判读参数里的「汇集」作「匯集」(聚集义),不作「彙集」(彙 = 词汇 / 汇编一类)。
import { toHant } from '../../../utils/scriptConvert/hantConverter';
import { analyzePerfection } from '../../engine/perfection';
import { buildFacts } from '../../engine/chartFacts';
import { HORARY_PARAM_SPEC } from '../horarySchools';

function slot(){ return { Applicative: [], Separative: [], Exact: [], None: [], Obvious: [] }; }
const SIGNS12 = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];
const RULERS = { Aries: 'Mars', Taurus: 'Venus', Gemini: 'Mercury', Cancer: 'Moon', Leo: 'Sun', Virgo: 'Mercury', Libra: 'Venus', Scorpio: 'Mars', Sagittarius: 'Jupiter', Capricorn: 'Saturn', Aquarius: 'Saturn', Pisces: 'Jupiter' };
const signAt = (lon)=>SIGNS12[Math.floor((((lon % 360) + 360) % 360) / 30)];
// 金星、水星各以主相位入相较重的土星 = 光线汇集
function collectionChart(){
	const asc = 45;
	const P = (id, lon, house, speed)=>({ id, type: 'Planet', lon, sign: signAt(lon), signlon: lon % 30, house, lonspeed: speed, movedir: 'Direct', selfDignity: [] });
	const objs = [
		{ id: 'Asc', type: 'Angle', lon: asc, sign: signAt(asc), signlon: asc % 30 },
		{ id: 'MC', type: 'Angle', lon: (asc + 270) % 360, sign: signAt(asc + 270), signlon: (asc + 270) % 30 },
		P('Sun', 100, 'House3', 0.98), P('Moon', 185, 'House6', 13.2), P('Mercury', 95, 'House3', 1.4),
		P('Venus', 60, 'House1', 1.1), P('Mars', 15, 'House12', 0.6), P('Jupiter', 130, 'House4', 0.08), P('Saturn', 183, 'House6', 0.03),
	];
	const houses = SIGNS12.map((_s, i)=>{ const lon = (asc + i * 30) % 360; const sg = signAt(lon); return { id: 'House' + (i + 1), lon, sign: sg, signlon: lon % 30, ruler: RULERS[sg], planets: [] }; });
	const na = { Sun: slot(), Moon: slot(), Mercury: slot(), Venus: slot(), Mars: slot(), Jupiter: slot(), Saturn: slot() };
	na.Venus.Applicative.push({ id: 'Saturn', asp: 120, orb: 3 });
	na.Mercury.Applicative.push({ id: 'Saturn', asp: 90, orb: 2 });
	return { chart: { objects: objs, houses, isDiurnal: true }, aspects: { normalAsp: na }, receptions: {}, mutuals: {}, surround: null, lots: [], params: { birth: '2026-01-01' } };
}

test('完成段「光线汇集」与判读参数标签 / 说明里的「汇集」繁体都作「匯集」', ()=>{
	const p = analyzePerfection(buildFacts(collectionChart()), 'venus', 'mercury', { quesitedHouse: 6 });
	expect(p.method).toBe('collection');
	const detail = p.detail.join('\n');
	expect(detail).toContain('汇集');
	const hantDetail = toHant(detail);
	expect(hantDetail).toContain('匯集');
	expect(hantDetail).not.toContain('彙集');
	const specText = HORARY_PARAM_SPEC.map((sp)=>`${sp.label} ${sp.hint || ''}`).filter((t)=>t.indexOf('汇集') >= 0);
	expect(specText.length).toBeGreaterThan(0);
	specText.forEach((t)=>{ expect([t, toHant(t).indexOf('彙集')]).toEqual([t, -1]); });
});
