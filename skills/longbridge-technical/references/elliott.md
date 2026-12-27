# 波浪结构

```bash
longbridge kline <SYMBOL> --period day --count 200 --format json
```

`scripts/waves.py patterns` 从标准输入读取已收盘日线。每个摆动点同时给出极值所在位置与后续确认位置。回测按确认时点使用，未完成的摆动不能计入。

先检查推动浪结构是否成立，再看各浪比例与调整形态。区分结构失效、比例偏离和其他可行计数，说明哪项新证据会改变判断。
