# 公开研究数据

[策略回测](https://axin1240101543.github.io/DumbMoney/#backtest) · [估值中心](https://axin1240101543.github.io/DumbMoney/#valuation) · [结构化档案](https://axin1240101543.github.io/DumbMoney/archive.json)

日报、历史涨跌和财务分析继续以 UTF-8 TXT 为原稿。发布时由 `.github/research.cjs` 提取为 archive.json。reports 保存日期、标题、正文及旧表格或分池行，records 保存首次入选和历史行情，finance 保存按编号核对的财报条目。旧表不套用新版规则。分池行中 rank 和 position 是百分位和价格位置，drawdown 为负百分数，growth 与 quarter 为四季和单季扣非同比，nonnegative 为同比非负季度数。

## 回测.json

数据截至 2026-12-30，来自研究底稿《验证-历史个股》《验证-历史分组》及[腾讯证券](https://gu.qq.com/sh000300)、[东方财富估值](https://data.eastmoney.com/gzfx/)逐日数据。金额为人民币，日期为当地交易日。

- days 是严格递增的交易日。index 是沪深300价格指数，etf 是510300未复权行情。每行依次为开盘、收盘，按 days 对齐。dividends 依次为[除息日及每份现金分红](https://fundf10.eastmoney.com/fhsp_510300.html)，同日只计一次。
- legacy 保存 signal 年末日、code 代码、name 名称、step 连续通过步数和 levels 归一化收盘序列。以次交易日开盘为 1，首日取腾讯收盘除开盘，后续按东方财富日涨跌幅连乘。仅保存当年通过至少 12 步的样本。旧规则按[12 月 30 日版](../选股标准/20261230.txt)回溯，将年份窗口对应平移。各年末均使用当年三季报，年度检查截至上年。受数据修订、样本生存偏差、分红与复权算法影响，不能当作当年实际发出的信号。
- quotes 按代码保存 first 首个交易日及 bars 前复权开收盘序列。只覆盖可核对的 A 股首次入选区间，缺日用 null 占位。广咨国际缺可靠的次日开盘序列，单列缺失。ETF 与境外品种未混入 A 股策略。
- 当期模拟从信号日之后第一交易日开盘等权建仓，以交易日收盘计算收益和最大回撤。整月按日历月，截至周年日或之前最后一个收盘，交易日历未覆盖周年日时保留空白。缺行情的股票不计收益并提示。未计税费、滑点和买卖限制。
- 更新时追加交易日、基准、除息记录及各样本对应日数据。个股复权基准调整须同步修订整段序列。V2.0 同池首次进入的信号由日报自动提取。每日发布不会自动联网补行情，缺少后续行情时不外推收益。

## 估值.json

使用 2026-12-31 复核底稿中至少有 1,180 条历史记录的公司，按 [V2.0](../选股标准/20261231.txt) 计算。来源为[估值分析](https://data.eastmoney.com/gzfx/)、[财务报表](https://data.eastmoney.com/bbsj/)和[财报核算记录](../财务分析/)。

- asOf 代表完整收盘日，reportDate 为对应日报，period 为财报期末，year 为最近完整财年。stocks 按股票保存，notice 为披露日。
- price 为股价，pe 和 pb 为滚动市盈率和最近报告期市净率。core 为最近四个季度扣非归母利润合计除以总股本 shares。medianPE 和 medianPB 仅取五年正值样本中位数，days 为历史交易记录数。industry 为东方财富行业，peerPE 是剔除自身后的行业正 PE 中位数，peers 为同行数量。
- fcf 为最近三个完整财年经营净流入减长期资产购建支出，按时间升序排列，单位亿元。payouts 记录已复核的财年分期派息 period 及金额 amount，单位亿元。空数组表示未复核。简化 DCF 只供探索假设，股息按当前股本分摊，不等于公告每股派息。
- 更新快照时同步替换对应日期和股票字段，保留既有财报文本的历史基准日。估值参考采用滚动每股归母盈利和扣非盈利较低值，乘正 PE 中位数与 25 倍中较低值。

## 发布检查

在仓库根目录执行下列命令即可复核。生成的 site 目录不提交。

```sh
node .github/check-daily.cjs
node .github/research.cjs
node .github/test-research.cjs
node --check research.js
```

GitHub Actions 对已发布日报和标准改动给出警告。日期、行情长度、正数、分组字段、重复记录、可比的财报分红和估值核对、固定历史案例测试失败时阻止部署。尚未结构化的定性判断、外部公告遗漏、数据供应商追溯修订仍需人工核查。
