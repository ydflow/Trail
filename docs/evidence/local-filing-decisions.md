# 本机财报取证

默认只查关键词。要试用本机重排，请用可信的 Python 3.10+ 环境准备 numpy、onnxruntime 和 tokenizers。测试环境使用 Windows x64、Python 3.13、ONNX Runtime 1.31.0、tokenizers 0.23.2。权重另行准备，应用不会自动下载模型或安装依赖。

从 [mMARCO 多语言交叉编码器的固定版本](https://huggingface.co/cross-encoder/mmarco-mMiniLMv2-L12-H384-v1/tree/1427fd652930e4ba29e8149678df786c240d8825) 获取 tokenizer.json 和 onnx/model_quint8_avx2.onnx，两份文件放在同一目录。首次使用前请确认模型许可和运行环境。随应用打包的 decisions.py 每次校验两个文件的 SHA-256，使用 CPU 推理，只接受固定格式的本地输入。

启动 Trail 前，仅在当前进程设置 TRAIL_DECISION_PYTHON（解释器绝对路径）和 TRAIL_DECISION_DIR（本地模型目录绝对路径）。使用已审核的解释器与依赖，不要指向网络位置。清除变量并重启可禁用。默认值、角色模型和数据源设置均不变。

1. 在助手里点「查原文」，选择沪深证券、已导入的本机文件和披露截止日。切换关键词、单轮决策、多跳，按「检索」。
2. 在新研究里附上所需原件的引用，在计划中选择「原文检索」。模型与权限页可以重新选择或重置。每轮在已选文件和截止时点内取最多 6 个候选。单轮最多调用 1 次本地模型，多跳最多 3 次。合计不超过 6 个保留位置。
3. 研究完成后点击「取证路径」。点击节点定位原页，展开详情检查原查询、扩词和落选原因。关闭模型后仍可在原件有效时复核已保存的分值和路径。改问题或缩短日期只做关键词检索。原件删除或版本改变后，旧位置不再作为可用证据。

## 实现与限制

采用 [SAG2 的检索流程](https://sag-wiki.zleap.com/en/docs/sag2)，在本地实现替代评分后端。参照[决策协议](https://github.com/Zleap-AI/SAG-Wiki/blob/main/core/src/models/decisions.rs)，通过私有子进程管道传递 input、questions 和 answers，按 predicate 名称校验 probability。这里的 predicate 仅表示问题与候选片段的相关性。服务使用固定交叉编码器，并非 Jev 或通用指令模型。问题和候选片段不进入角色模型请求或检索日志。无付费 API，耗时及进程启动开销计入实测。

每轮由 SQLite FTS5 / BM25 召回。基于模型分值、显式附注指针和表格结构选择线索。分值不是事实成立的概率。下一轮优先按原表附注号在同一原件找明细，再从入选片段拆词，在授权集合内搜索。没有新证据、无可用桥接词或达到预算时停止。短标题、合计和没有数据的空行不能单独作为有效明细。记录位置、候选摘要哈希、分值、调用和用时，打开时按版本重建。关闭或失效时保留明确的关键词或部分结果，不代替数字复算和因果核验。

用本机有权读取的样本执行 Windows 验收。先在仓库根目录运行 `bun run build`。设置 TRAIL_FILING_ORIGINALS 为含 600519-2026-Q1.pdf 与 600519-2026-Q3.pdf 的目录，TRAIL_ANNUAL 为 600519 的 2025 年报路径，TRAIL_TEST_OUTPUT 为仓库外新目录。运行 `node apps/electron/e2e/filing-decisions.mjs`。脚本校验三份文件的哈希，使用隔离配置、固定行情和系统选件结果，真实解析文档与本机推理。原件、模型、截图及包含原文的测试输出请留在本机。
