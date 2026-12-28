# AI Deck Studio

一个运行在 Anna 的演示文稿助手。输入主题或材料，先看大纲，再逐页生成、修改并导出可编辑的 PowerPoint 文件。当前实现第一阶段，支持单窗口、单份当前文稿，最多 20 页。

## 快速运行（推荐，零模型调用）

在项目根目录打开 PowerShell。只需 Python 3.10+，无需安装第三方 Python 或 npm 包。

```powershell
python preview.py
```

打开 [http://127.0.0.1:8080](http://127.0.0.1:8080)。端口被占用时可运行 `python preview.py 8081` 并访问对应端口。按 Ctrl+C 停止服务。不要直接双击 HTML，页面依赖模块加载和本地 Python 工具。

1. 点击「试用示例」和「生成大纲」。默认「执行前确认」，此时文稿仍是空白。点击「取消」可返回修改指令。
2. 点击「确认执行」，观察五页城市骑行计划逐页写入。使用缩略图或底部箭头翻页。
3. 将模式切到「直接执行」，依次提交「把第 2 页改为对比页」「删除第 3 页」「添加一页结论」。直接执行也会先生成规划。
4. 点击「导出 PPTX」。刷新可恢复上次保存的文稿。新会话会替换当前稿，请先导出需要保留的内容。

本地预览只使用手写的城市骑行样本，可按阿拉伯数字指定页数，不能生成任意主题。样本与 AI 共用文稿工具、保存流程、版式和导出逻辑。独立预览使用浏览器 localStorage，正文不会发给模型。

## Anna 本地调试

需要已安装的 Anna CLI 和 uv，首次启动可能需要下载本地运行时。Windows 使用 `anna-app.cmd`，其他系统使用 `anna-app`。

```powershell
anna-app.cmd validate --strict
anna-app.cmd dev --no-llm
```

打开终端显示的 dashboard 地址（默认 http://localhost:5180/）。点击顶部「离线试用」，看到「离线示例」后按上述流程体验。此模式通过 Anna SDK 调用 Python Executa 和宿主存储。模型桥接已关闭，停留在 AI 模式提交会失败，不会自动切换到样本。调试器默认使用内存存储，重启服务后可能清空。

「返回 AI」和「离线试用」切换各自独立的文稿。小窗口使用顶部标签切换预览与指令。

## 真实 AI 测试（仅由用户手动执行，会消耗额度）

先确认 CLI 已登录目标 staging 账号，并已停止占用同一端口的离线调试服务。以下命令启动带模型桥接的本地调试器，不会发布应用。

```powershell
anna-app.cmd dev
```

在「Anna AI」模式下手动提交，例如「面向社区居民制作 3 页绿色出行倡议，包含封面、两条具体行动和结论」。先核对大纲再确认，随后尝试「只把第 2 页改为步行和骑行对比」。检查其他页面是否保留，并下载文件用 PowerPoint 或 WPS 核对中文、换行及可编辑性。

正常生成请求一次规划和一次正文，纯删除跳过正文。取消尚未执行的计划仍会消耗规划额度。失败不自动重试，保存失败只重试保存。建议记录测试前后额度。开发助手不得自主调用任何 LLM API，详见 [AGENTS.md](AGENTS.md)。

## 自动化测试

需要 Node.js 22+ 和 Python 3.10+。测试全部使用内置模块、已随仓库提交的导出库与手写数据。

```powershell
python -m unittest discover -s tests/backend
node --test tests/frontend/run.test.js tests/frontend/export.test.js
anna-app.cmd validate --strict
```

Node 测试也可以用 `npm.cmd test` 运行。覆盖确认与取消、直接执行、重复提交、保存失败、流中断、计划校验、部分完成和 PPTX XML 文本。Python 测试覆盖四种工具、版本冲突、重复操作和非法参数。

## 工程结构

| 路径 | 职责 |
| --- | --- |
| `bundle/src/agent/` | 任务状态机、提示词、流式解析、手写示例 |
| `bundle/src/platform/`、`bundle/src/data/` | Anna SDK、工具调用与文稿检查点 |
| `bundle/src/ui/` | 工作区、规划、逐页进度与响应式交互 |
| `bundle/src/deck/` | 计划校验、稳定页面 ID、共享版式和导出 |
| `executas/ai-deck-studio/` | Python stdio 插件，创建文稿与增删改页 |
| `bundle/vendor/` | PptxGenJS 4.0.1 浏览器包（含 JSZip）及许可证 |
| `preview.py` | 仅监听本机回环地址的离线预览服务 |

使用 Anna 的 `anna.llm.stream`，由应用控制规划和执行。规划阶段不给模型写权限。执行阶段按行接收正文，标题、布局和目标页来自已批准计划。Python 校验后逐页保存，再更新预览。仅收到最终结果时显示批量完成。流中断可导出已保存页面，刷新不会自动续跑。四种布局分别为封面、要点、对比和结论，导出采用原生文本与形状。

## 验证范围

已通过静态校验、Python 和 Node 离线测试，并在 Chrome 独立预览及 Anna 本地调试器（禁用模型）验证示例生成与下载。未调用真实模型，未在 staging 上实测或发布，也未用桌面 Office 验证字体效果。规划编辑、历史列表、手动编辑、任务打断和版本回放留待后续阶段。
