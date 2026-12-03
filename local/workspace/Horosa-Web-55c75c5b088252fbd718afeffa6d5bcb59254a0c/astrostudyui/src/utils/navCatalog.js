// 主导航页目录的登记处(单一出处仍是 pages/index.js 的 navigationPages:它在模块加载时把整张表登记到这里)。
// 公共组件(本盘动作栏的「自定义」等)要列出「有哪些页」,不能从 pages 反向 import(会成环),只读这里。
// 哪些页存在以登记的那张表为准(不同构建的页集可能不同),这里照原样给,不另抄名单。
let PAGES = [];

export function registerNavPages(list){
	PAGES = Array.isArray(list) ? list.filter((p)=>p && p.key && p.label).map((p)=>({ key: `${p.key}`, label: `${p.label}`, icon: p.icon || 'other', group: p.group || '' })) : [];
}

export function listNavPages(){
	return PAGES.slice();
}

export function navPageOf(key){
	return PAGES.find((p)=>p.key === key) || null;
}
