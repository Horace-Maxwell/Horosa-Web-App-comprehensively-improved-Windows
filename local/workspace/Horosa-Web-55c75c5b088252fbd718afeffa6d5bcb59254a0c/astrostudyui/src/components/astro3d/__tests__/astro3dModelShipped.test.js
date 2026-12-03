// 行星模型文件随包与否 ⇔ LOCAL_PLANET_MODEL_SHIPPED:不带模型时 3D 页不发必然 404 的请求,直接简化模式。
import fs from 'fs';
import path from 'path';
import { LOCAL_PLANET_MODEL_SHIPPED, shouldSkipModelLoad } from '../astro3dMain/modelAvailability';

test('开关与 public/gltf/planets4k.glb 是否存在一致', ()=>{
	const shipped = fs.existsSync(path.join(__dirname, '..', '..', '..', '..', 'public', 'gltf', 'planets4k.glb'));
	expect(LOCAL_PLANET_MODEL_SHIPPED).toBe(shipped);
});

test('不带模型时跳过加载', ()=>{
	if(!LOCAL_PLANET_MODEL_SHIPPED){ expect(shouldSkipModelLoad()).toBe(true); }
});
