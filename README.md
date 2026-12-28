# AI Deck Studio

基于 Anna 的 PPT Agent。当前处于工程规划阶段，原脚手架仅提供 ping 演示。新增模块与测试文件只有职责注释。

- [工程方案与分阶段验收](docs/engineering.md)
- [目录与文件职责](docs/files.md)
- [开发期间的额度与离线测试约束](AGENTS.md)

前端入口在 bundle/，Python 工具在 executas/ai-deck-studio/，离线样本在 fixtures/，测试在 tests/。

静态检查使用 `anna-app validate --strict`。Windows PowerShell 若限制运行脚本，可使用 `anna-app.cmd validate --strict`。开发期间禁止自主调用模型。
