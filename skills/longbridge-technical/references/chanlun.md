# 缠论结构

```bash
longbridge kline <SYMBOL> --period day --count 300 --format json
```

离线脚本 `scripts/structure.py chan` 从标准输入读取单标的日线数组。完整解析使用 CZSC 1.0.4，需有代码和实际成交额。缺一项时只观察局部顶底分型，不推断笔或中枢。

区分已完成的笔与尚未确认的走势。结合中枢边界说明回撤、突破或失效的依据。没有线段数据时明确留空。
