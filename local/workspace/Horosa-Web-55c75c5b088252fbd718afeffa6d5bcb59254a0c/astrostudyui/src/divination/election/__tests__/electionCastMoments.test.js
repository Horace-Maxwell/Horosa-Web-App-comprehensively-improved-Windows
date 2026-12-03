// 起盘时刻说明:每个用事都有一条「哪一刻 = 这张盘」(总评页「起盘时刻」卡与快照 [起盘信息] 同一份),
// 不落到「该用事最具象征意义的初始动作的时刻」那句通用兜底。
import { TOPIC_MASTER } from '../../data/topicMaster';
import { CAST_MOMENTS, castMoment } from '../../data/castMoments';
import { runElection } from '../electionEngine';
import { buildElectionSnapshot } from '../electionSnapshot';
import { buildMockResult } from './electionFixture';

const FALLBACK = castMoment('__no_such_topic__');

describe('择日起盘时刻说明覆盖全部用事', ()=>{
	test('用事主表里每一项都有专属起盘时刻说明', ()=>{
		expect(Object.keys(TOPIC_MASTER).filter((t)=>!CAST_MOMENTS[t])).toEqual([]);
	});
	test.each(['planting', 'sailing', 'litigation', 'release', 'haircut', 'talisman'])('%s:报告与快照写的是本用事的起盘时刻', (t)=>{
		const j = runElection(buildMockResult(), t);
		expect(j.castMoment).toBe(CAST_MOMENTS[t]);
		expect(j.castMoment).not.toBe(FALLBACK);
		expect(buildElectionSnapshot(j)).toContain(`起盘时刻：${CAST_MOMENTS[t]}`);
	});
});
