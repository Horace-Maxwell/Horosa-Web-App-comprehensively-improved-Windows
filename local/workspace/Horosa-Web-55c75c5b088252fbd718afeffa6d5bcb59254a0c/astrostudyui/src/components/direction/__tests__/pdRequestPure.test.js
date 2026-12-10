// 主限法构参纯函数合同:
//   · 页面方法只是转调(同一输入,页面方法与纯函数产物逐键相等);
//   · 不依赖页面实例也能独立构参(外部调用方直接调用);
//   · 解析顺序 override → chart.params → fields → 默认,与页面一致。
import { getDesiredPdConfigFor, buildPrimaryDirectionRequestFor, appliedPdConfigFor } from '../main/pdRequest';
import { newEmptyFields } from '../../../models/astro/fields';
import DateTime from '../../comp/DateTime';

jest.mock('../../../utils/request', ()=>({ __esModule: true, default: jest.fn(async ()=>undefined) }));

function fieldsAt(dateStr, timeStr){
	const fields = newEmptyFields();
	const dt = new DateTime();
	dt.setZone('+08:00');
	const t = dt.parse(`${dateStr} ${timeStr}`, 'YYYY-MM-DD HH:mm:ss');
	fields.date = { value: t, name: ['date'] };
	fields.time = { value: t.clone(), name: ['time'] };
	fields.zone = { value: '+08:00', name: ['zone'] };
	return fields;
}

describe('主限法构参纯函数', ()=>{
	it('只给 fields 即可构参(不依赖页面实例)', ()=>{
		const fields = fieldsAt('1990-06-15', '08:30:00');
		const req = buildPrimaryDirectionRequestFor({ fields }, null);
		expect(req).toBeTruthy();
		expect(req.date).toBe('1990/06/15');
		expect(req.time).toBe('08:30:00');
		expect(req.predictive).toBe(true);
		expect(req.includePrimaryDirection).toBe(true);
		expect(typeof req.pdMethod).toBe('string');
		expect(typeof req.pdTimeKey).toBe('string');
		// 顺 / 逆默认都开
		expect(req.pdDirect).toBe(1);
		expect(req.pdConverse).toBe(1);
	});

	it('解析顺序:override 胜 chart.params 胜 fields', ()=>{
		const fields = fieldsAt('1990-06-15', '08:30:00');
		const chartObj = { params: { pdMethod: 'from_params', pdYears: 80 } };
		const viaParams = getDesiredPdConfigFor({ fields }, chartObj);
		expect(viaParams.pdMethod).toBe('from_params');
		const viaOverride = getDesiredPdConfigFor({ fields }, chartObj, { pdMethod: 'from_override' });
		expect(viaOverride.pdMethod).toBe('from_override');
	});

	it('畸形日期不构参(返回 null,绝不发请求)', ()=>{
		const fields = newEmptyFields();
		fields.date = { value: null, name: ['date'] };
		expect(buildPrimaryDirectionRequestFor({ fields }, null)).toBeNull();
	});

	it('页面方法与纯函数同一产物', ()=>{
		const AstroDirectMain = require('../AstroDirectMain').default;
		const fields = fieldsAt('1985-01-02', '23:10:00');
		const chartObj = { params: { pdYears: 60 } };
		const page = Object.create(AstroDirectMain.prototype);
		page.props = { fields, chartObj };
		expect(page.buildPrimaryDirectionRequest(chartObj)).toEqual(buildPrimaryDirectionRequestFor({ fields, chartObj }, chartObj));
		expect(page.getDesiredPdConfig(chartObj, { pdYears: 30 })).toEqual(getDesiredPdConfigFor({ fields, chartObj }, chartObj, { pdYears: 30 }));
	});

	it('已落库口径:缺省 = Alcabitius + Ptolemy + 100 年 + 黄道 + 顺逆都开 + 映点 / 界关', ()=>{
		const fields = fieldsAt('1990-06-15', '08:30:00');
		const a = appliedPdConfigFor({ fields, chartObj: null });
		expect(a).toMatchObject({ pdMethod: 'core_alchabitius', pdTimeKey: 'Ptolemy', pdYears: 100, pdType: 0,
			pdDirect: 1, pdConverse: 1, pdAntiscia: 0, pdTerms: 0 });
		expect(a.ext).toEqual(getDesiredPdConfigFor({ fields, chartObj: null }, null));
	});

	it('已落库口径:chart.params 胜 fields;只有显式 0 / false 才关顺逆', ()=>{
		const fields = fieldsAt('1990-06-15', '08:30:00');
		fields.pdMethod = { value: 'placidus', name: ['pdMethod'] };
		const chartObj = { params: { pdMethod: 'regiomontanus', pdTimeKey: 'Naibod', pdYears: 60, pdtype: 1,
			pdDirect: 0, pdConverse: false, pdAntiscia: 1, pdTerms: 1 } };
		expect(appliedPdConfigFor({ fields, chartObj })).toMatchObject({ pdMethod: 'regiomontanus', pdTimeKey: 'Naibod',
			pdYears: 60, pdType: 1, pdDirect: 0, pdConverse: 0, pdAntiscia: 1, pdTerms: 1 });
		expect(appliedPdConfigFor({ fields, chartObj: { params: {} } }).pdMethod).toBe('placidus');
		expect(appliedPdConfigFor({ fields, chartObj: { params: { pdDirect: undefined, pdConverse: null } } }))
			.toMatchObject({ pdDirect: 1, pdConverse: 1 });
	});
});
