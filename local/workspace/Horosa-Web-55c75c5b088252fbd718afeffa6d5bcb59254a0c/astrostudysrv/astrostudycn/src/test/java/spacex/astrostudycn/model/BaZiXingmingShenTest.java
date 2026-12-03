package spacex.astrostudycn.model;

import org.junit.Assert;
import org.junit.Test;

import spacex.astrostudy.constants.PhaseType;
import spacex.astrostudy.model.FourColumns;
import spacex.astrostudycn.constants.TimeZiAlg;

/**
 * 命宫起法「通行版」(xingming)的命宫与身宫与前端本地引擎(lunar-javascript getMingGong / getShenGong)同式:
 * 公元前等本地引擎不适用的年份退到计算服务时,两个年代域的命宫、身宫一致。需本地 Python 计算服务(127.0.0.1:8899)在线。
 */
public class BaZiXingmingShenTest {

	@Test
	public void mingAndShenMatchLocalEngine() {
		// 1984-04-20 20:00:甲子年 戊辰月 甲戌时;本地引擎 命宫丁卯、身宫丁卯(此前身宫算成丁丑)
		BaZiDirect bz = new BaZiDirect(1, "1984-04-20 20:00:00", "+08:00", "120e00", "30n00", TimeZiAlg.DirectTime, false, "年日", true, true, false, true);
		bz.setMinggongMethod("xingming");
		bz.calculate(PhaseType.HuoTu);
		FourColumns fc = bz.getFourColums();
		Assert.assertEquals("甲子戊辰甲戌", fc.year.ganzi + fc.month.ganzi + fc.time.ganzi);
		Assert.assertEquals("丁卯", fc.ming.ganzi);
		Assert.assertEquals("丁卯", fc.shen.ganzi);
	}
}
