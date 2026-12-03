import React, { Component } from 'react';
import GeoCoordModal from '../amap/GeoCoordModal';
import CompactTimeField from './CompactTimeField';
import XQIcon from '../xq-icons';
import DateTime from './DateTime';
import { zoneFollowingDate } from '../../utils/timezone';

function fieldValue(fields, key, fallback = ''){
	if(!fields || !fields[key] || fields[key].value === undefined || fields[key].value === null){
		return fallback;
	}
	return fields[key].value;
}

export function buildDateTimeFromFields(fields){
	let datetm = new DateTime();
	if(fields && fields.date && fields.time){
		const dateText = fields.date.value && fields.date.value.format ? fields.date.value.format('YYYY-MM-DD') : '';
		const timeText = fields.time.value && fields.time.value.format ? fields.time.value.format('HH:mm:ss') : '';
		if(dateText && timeText){
			datetm = datetm.parse(`${dateText} ${timeText}`, 'YYYY-MM-DD HH:mm:ss');
			if(fields.zone){
				datetm.setZone(fields.zone.value);
			}
		}
	}
	return datetm;
}

export function formatSpaceTime(fields, fallback = ''){
	if(!fields || !fields.date || !fields.time || !fields.date.value || !fields.time.value){
		return fallback;
	}
	const dateText = fields.date.value.format ? fields.date.value.format('YYYY-MM-DD') : '';
	const timeText = fields.time.value.format ? fields.time.value.format('HH:mm:ss') : '';
	return `${dateText} ${timeText}`.trim() || fallback;
}

// 时间改了日期、地点没换:时区按新日期跟上(只换地点选来的自动时区;规则见 utils/timezone.zoneFollowingDate)。
// 就地改传出去的 DateTime 的时区标签(setZone 保留钟面时刻),各页 onTimeChange 照常读 dt.zone
export function followZoneForNewDate(fields, value){
	const tm = value && value.time;
	if(!tm || typeof tm.setZone !== 'function' || typeof tm.format !== 'function' || !fields){ return value; }
	const oldDate = fields.date && fields.date.value && fields.date.value.format ? fields.date.value.format('YYYY-MM-DD') : '';
	const z = zoneFollowingDate(fieldValue(fields, 'gpsLat', undefined), fieldValue(fields, 'gpsLon', undefined), fieldValue(fields, 'zone', ''), oldDate, tm.format('YYYY-MM-DD'));
	if(z){ try{ tm.setZone(z); }catch(e){ /* 换不了就按原时区 */ } }
	return value;
}

class SpaceTimePanel extends Component{
	onTimeChange = (value)=>{
		if(typeof this.props.onTimeChange === 'function'){ this.props.onTimeChange(followZoneForNewDate(this.props.fields, value)); }
	};

	render(){
		const fields = this.props.fields || {};
		const value = this.props.value || buildDateTimeFromFields(fields);
		const timeText = this.props.timeText || formatSpaceTime(fields, '---- -- -- --:--:--');
		const locationName = this.props.locationName || fieldValue(fields, 'pos', '未命名地点') || '未命名地点';
		const lon = fieldValue(fields, 'lon', '');
		const lat = fieldValue(fields, 'lat', '');
		const gpsLat = fieldValue(fields, 'gpsLat', undefined);
		const gpsLon = fieldValue(fields, 'gpsLon', undefined);
		const needZone = this.props.needZone;
		const showLocation = this.props.showLocation !== false;
		// compact:时间与地点同一行,不带小标签 / 提示 / 步进行(放不下自动折成两行)—— 给时地只是「记一笔」的页面省高度
		const compact = !!this.props.compact;

		return (
			<div className={`horosa-spacetime-panel${compact ? ' horosa-spacetime-panel-compact' : ''} ${this.props.className || ''}`}>
				{/* 时间块与星运各页右上角同一个件(CompactTimeField:单击编辑器 / 双击键入 / 拖动调单位 / 步进行) */}
				<CompactTimeField
					value={value}
					timeText={timeText}
					onChange={this.onTimeChange}
					timeHook={this.props.timeHook}
					needZone={needZone}
					onStepSelect={this.props.onStepSelect}
					confirmOnAdjust={this.props.confirmOnAdjust}
					label={compact ? null : undefined}
					hint={compact ? null : undefined}
					noAdjust={compact}
				/>
				{showLocation ? (
					<div className="horosa-field-block">
						{compact ? null : <div className="horosa-field-label">地点</div>}
						<GeoCoordModal onOk={this.props.onGeoChange} lat={gpsLat} lng={gpsLon}>
							<button
								type="button"
								className={`horosa-unified-field horosa-place-field${compact ? ' horosa-place-field-compact' : ''}`}
								title={compact ? `${locationName}${lon || lat ? `　${lon}${lon && lat ? ' · ' : ''}${lat}` : ''}` : undefined}
							>
								<XQIcon name="locastro" />
								<span>
									<strong>{locationName}</strong>
									<small>{lon}{lon && lat ? ' · ' : ''}{lat}</small>
								</span>
								<XQIcon name="globe" />
							</button>
						</GeoCoordModal>
					</div>
				) : null}
			</div>
		);
	}
}

export default SpaceTimePanel;
