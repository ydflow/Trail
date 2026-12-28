# 财报原文检索与决策模型

在桌面版「我的工作台 → 设置 → 模型服务 → 决策模型」中选择默认方式。新用户默认只查关键词。决策模型负责筛选原文证据，和助手对话、报告分析使用的模型分开设置。

## 选择模型

- **仅关键词检索**。用 SQLite FTS5 和 BM25 查找原文，无需下载模型或配置密钥。
- **本机 MiniLM**。点「一键下载并启用」。研迹下载约 136 MB 的[固定版本模型和分词器](https://huggingface.co/cross-encoder/mmarco-mMiniLMv2-L12-H384-v1/tree/1427fd652930e4ba29e8149678df786c240d8825)，先访问 Hugging Face，失败时尝试 HF Mirror。可以取消或重试。校验文件大小、SHA-256 并完成试算后才启用。模型保存在当前工作台的 models 目录，使用随应用提供的 ONNX Runtime WebAssembly 和分词器离线推理，无需 Python 或 GPU。
- **云端**。点「配置云端模型」，选择服务商、模型，核对完整地址并填写该服务的 API Key。「测试连接」仅发送固定示例，可能计费。「保存并设为默认」会保存该服务的一套配置。可同时保存不同服务商。更换地址或协议需要重新输入密钥。系统安全存储不可用时不能保存云端凭据。

| 类别 | 预设 | 评分依据 |
| --- | --- | --- |
| SystemOne | 智跃 Zev-1、TypeSafe Jev、蚂蚁数科 DTMaaS 的 LingDT Decision | 问题、已有证据和候选片段，返回每个候选的判断分值 |
| Decisions | OpenAI Decisions | 共享上下文与逐条判断标准，按候选名称读取分值 |
| 重排序 | SiliconFlow、阿里云百炼、Jina AI、Cohere、Voyage AI | 查询与段落的相关性，按原候选序号还原排序 |

自定义服务应提供与所选协议兼容的完整 HTTPS 接口路径，使用 Bearer 密钥。百炼需填写工作空间的 DashScope 重排序地址。各平台模型权限和计费以账号为准。蚂蚁数科使用 `https://maas-api.antdigital.com/v1/systemone`，可通过[模型列表](https://maas.antdigital.com/dt-maas-docs/get-model-list)核对当前密钥的可用型号。

## 如何使用

1. 在「新研究」附上财报中的引用，或在助手的「查原文」勾选已导入的文件。选择默认模型后，新任务有原件时预选 SAG2 多跳。无原件时不会调用决策模型。
2. 在本次研究计划或「查原文」中可以临时切换模型，也可以改用单轮决策或仅关键词。每轮至多 6 个候选，单轮至多 1 次打分，多跳至多 3 次，另行勾选补查时最多增加 2 次。
3. 云端检索每次开始前弹出确认，显示服务、问题和预算。确认后会发送问题全文（含插入问题的附件文字）、检索词、获准原件中的候选片段，决策接口还会接收前几轮选中的证据。不会上传整份 PDF。取消后可改选本机处理。云端请求失败时保留关键词或已完成的结果，不自动切换到其他服务。
4. 从报告进入「取证路径」，查看实际执行模型、轮次、扩词、原文和未入选原因。无新线索时会提前停止。回看同一问题使用已保存分数，不再调用模型。缩短日期或改查其他问题仅查关键词。原件被删除或版本改变后，旧位置不再作为可用证据。

## 实现与复验

检索参考 [SAG2 的流程](https://sag-wiki.zleap.com/en/docs/sag2)。云端分别实现 [SystemOne 与 Decisions](https://github.com/Zleap-AI/SAG-Wiki/blob/main/core/src/models.rs)、[OpenAI Decisions](https://developers.openai.com/api/docs/guides/decisions) 和各服务的重排序格式。MiniLM 是本地相关性重排模型。评分只用于选择证据。

原表的附注号有助于定位明细。相关性分数不能替代数字复算和因果核验。[检索回归](../../packages/shared/src/retrieval/decision.test.ts)覆盖候选上限、停止条件和离线回看。

### 本地复验

在仓库根目录设置 `TRAIL_DESK_V2=1` 后运行 `bun run build`。每次验收使用独立的仓库外空目录 `TRAIL_TEST_OUTPUT`。只用有权读取的原件，原件、模型、截图和含原文的输出保留在本机。

| 环境变量 | 内容 |
|---|---|
| `TRAIL_ANNUAL` | 600519 的 2025 年报原件路径 |
| `TRAIL_FILING_ORIGINALS` | 包含 `600519-2026-Q1.pdf` 和 `600519-2026-Q3.pdf` 的目录 |
| `TRAIL_DECISION_DIR` | 含 `tokenizer.json` 和 `model_quint8_avx2.onnx` 的模型目录 |
| `TRAIL_DECISION_PYTHON` | 仅兼容旧环境时使用。指定已安装 numpy、onnxruntime 和 tokenizers 的可信 Python 解释器绝对路径 |

[决策模型验收](../../apps/electron/e2e/decision-models.mjs)在本机执行模型推理，模拟云端评分与确认。[财报验收](../../apps/electron/e2e/filing-decisions.mjs)覆盖本机原件与取证路径。

## 一次性补查和裁决

新研究附上原文并选择单轮或多跳后，勾选「允许补查一次」。选项仅适用于这次计划。工具取数失败时的重试由另一个开关控制。回到关键词模式或重置权限会取消补查授权。

[Harness² 的任务内调整](https://arxiv.org/html/2610.14224v1)在本版限定为在获准原件中只读检索。识别需求、销量和经销商结算等问题中的证据缺口，纯数值快查不追加。记录首轮原文位置和未决问题。一路核对销售收现，另一路核对经销商条款或营业收入。预算不足以完成两路时保留首轮结果。[补查回归](../../packages/shared/src/research/probe.test.ts)覆盖分支隔离和中断续跑。

在「补查对比」点击候选可回看原页。了解付款条件时关注经销商预付比例或付款期限的明确变化。销售收现与条款本身都不足以证明终端需求走弱。

在「反证与裁决」查看分歧和证据缺口。撤回解释或放弃补查会另存报告版本，旧版仍可回看。

在上面的复验环境中任选一项运行。补查验收会中断并重启自己创建的隔离进程。

```sh
node apps/electron/e2e/decision-models.mjs
node apps/electron/e2e/filing-decisions.mjs
node apps/electron/e2e/filing-decisions.mjs --probe
```
