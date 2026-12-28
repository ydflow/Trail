# 谐波形态

```bash
longbridge kline <SYMBOL> --period day --count 200 --format json
```

`scripts/waves.py patterns` 从标准输入读取日线数组，返回最近五个已确认摆动点的 XABCD 比率。结合各比率实际值、所匹配的参考区间与两个投影的交集说明候选形态。

区分 Gartley、Bat、Butterfly 和 Crab。说明形态在哪个时点得到确认，不能把事后辨认的 D 点当作提前已知的交易机会。
