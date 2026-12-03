// 设置行的可访问名称:标签经 aria-labelledby、说明经 aria-describedby 挂到控件上(读屏念得出是哪一项);
// 控件自带可访问名称的不覆盖;两行的 id 不撞
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { XQSettingRow, XQSwitch, XQSegmented } from '..';

const html = (el)=>renderToStaticMarkup(el);

test('开关拿到标签与说明的 id(aria-labelledby / aria-describedby 指向本行的标签与说明)', ()=>{
	const out = html(<XQSettingRow label="空亡计三王星" hint="开 = 天王 / 海王 / 冥王也算解空者" control={<XQSwitch size="small" checked={false} />} />);
	const labelId = (out.match(/class="xq-setting-row-label" id="([^"]+)"/) || [])[1];
	const hintId = (out.match(/class="xq-setting-row-hint" id="([^"]+)"/) || [])[1];
	expect(labelId).toBeTruthy();
	expect(hintId).toBeTruthy();
	expect(out).toMatch(new RegExp(`<button[^>]*aria-labelledby="${labelId}"`));
	expect(out).toMatch(new RegExp(`<button[^>]*aria-describedby="${hintId}"`));
});

test('分段钮拿到组名后成为单选组;控件自带名称时不覆盖;两行 id 不同', ()=>{
	const seg = html(<XQSettingRow label="黑月莉莉丝" control={<XQSegmented value="mean" options={[{ value: 'mean', label: '平' }, { value: 'true', label: '真' }]} onChange={()=>{}} />} />);
	expect(seg).toMatch(/role="radiogroup"/);
	const own = html(<XQSettingRow label="某项" control={<XQSwitch size="small" aria-label="自带名称" />} />);
	expect(own).toMatch(/aria-label="自带名称"/);
	expect(own).not.toMatch(/aria-labelledby=/);
	const a = html(<XQSettingRow label="甲" control={<XQSwitch size="small" />} />).match(/id="([^"]+)-label"/)[1];
	const b = html(<XQSettingRow label="乙" control={<XQSwitch size="small" />} />).match(/id="([^"]+)-label"/)[1];
	expect(a).not.toBe(b);
});
