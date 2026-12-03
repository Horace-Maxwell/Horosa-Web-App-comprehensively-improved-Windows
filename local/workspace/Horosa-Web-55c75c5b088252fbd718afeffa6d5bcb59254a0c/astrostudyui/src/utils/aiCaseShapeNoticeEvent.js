// 开机自动整理 AI 事盘后的提示:整理在懒加载模块(utils/aiCaseShapeMigration)里做,提示条在首屏的系统提示条宿主里(components/common/AiCaseShapeNotice)。
// 两边只经这一个事件名相连 —— 首屏不因提示条而带上整理模块。detail = { message, description }
export const AI_CASE_SHAPE_NOTICE_EVENT = 'horosa:ai-case-shape-notice';
