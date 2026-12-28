# 市场结构

```bash
longbridge kline <SYMBOL> --period day --count 200 --format json
longbridge kline <SYMBOL> --period 1h --count 400 --format json
```

离线脚本 `scripts/structure.py smc` 按周期分别从标准输入读取已收盘 K 线。用收盘越界区分结构突破和首次反向突破，同时记录三根 K 线形成的缺口及上次反向 K 线位置。

说明不同时间尺度的冲突。仅凭价格缺口或订单块无法判断交易者身份或真实意图。
