package spacex.astrostudycn.controller;

import org.junit.Assert;
import org.junit.Test;

import spacex.astrostudy.constants.PhaseType;
import spacex.astrostudycn.constants.TimeZiAlg;
import spacex.astrostudycn.model.BaZi;

/**
 * 节气表每一行的年 / 月柱按「交节刚过」取:显示的交节时刻四舍五入到秒,真正交节最多晚它半秒,所以按显示时刻排会让一半的节落回上一个月。
 * 取交节后 1.5 秒 —— 公元前的日期换算走计算服务、秒位截断,此前加 1 秒常换回同一秒(公元前 500 年十二个节有六个落回上一个月)。
 * 需本地 Python 计算服务(127.0.0.1:8899)在线。
 */
public class JieQiRowPillarInstantTest {

	private static String month(int ad, String time) {
		BaZi bz = new BaZi(ad, time, "+08:00", "119e19", "26n04", TimeZiAlg.DirectTime, false, null, false);
		bz.calculateFourColumn(PhaseType.HuoTu);
		return bz.getFourColums().month.ganzi;
	}

	@Test
	public void bcJieRowTakesTheNewMonth() {
		// 公元前 500 年惊蛰显示 16:45:28;按显示时刻排还是寅月,交节刚过才是卯月
		String after = JieQiController.instantJustAfterJie("-500-03-11 16:45:28", "+08:00");
		Assert.assertNotEquals("-500-03-11 16:45:28", after);
		Assert.assertTrue(after.startsWith("-500-03-11 16:45:"));
		Assert.assertEquals("辛卯", month(-1, after));
		// 立夏 00:27:14 同样
		Assert.assertEquals("癸巳", month(-1, JieQiController.instantJustAfterJie("-500-05-13 00:27:14", "+08:00")));
	}

	@Test
	public void modernJieRowRoundedDownStillTakesTheNewMonth() {
		// 2026 年惊蛰显示 21:58:59(真正交节在这一秒之后):按显示时刻排是庚寅(「直接时间」档此前就这样显示),交节刚过是辛卯
		Assert.assertEquals("庚寅", month(1, "2026-03-05 21:58:59"));
		String after = JieQiController.instantJustAfterJie("2026-03-05 21:58:59", "+08:00");
		Assert.assertTrue(after.compareTo("2026-03-05 21:58:59") > 0 && after.compareTo("2026-03-05 21:59:02") < 0);
		Assert.assertEquals("辛卯", month(1, after));
	}
}
