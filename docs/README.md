# 开发者指南

[返回项目首页](../README.md) · [Anna 开发者中心](https://staging.anna.partners/developers)

本项目由原生 ES 模块编写的静态单页应用和 Python stdio Executa 组成。所有命令从仓库根目录执行。开发默认走离线样本，真实模型测试由用户手动发起。

| 目标 | 入口 | 数据位置 |
| --- | --- | --- |
| 检查交互、排版和导出 | `python preview.py` | 当前浏览器 localStorage |
| 调试 Anna SDK 与 Python 工具 | `anna-app.cmd dev --no-llm` | 调试器临时内存 |
| 验证模型与跨会话保存 | `anna-app.cmd dev --storage aps --llm-account https://staging.anna.partners` | 当前用户的 APS app 空间 |

## 一次修改如何落到 PPTX

以“把第 3 页改成通勤线和休闲线的对比”为例。假设前两页没有续页，第 3 页对应第 3 个主题。

1. [prompts.js](../bundle/src/agent/prompts.js) 将指令、现有各页的标题、正文、版式和展示页码映射发给模型。规划请求不传截图或 PPTX 二进制。正文请求还会带上可用的设计数据。
2. [store.js](../bundle/src/deck/store.js) 把规划中的 `update` 和主题编号绑定到原稿的 `slideId`。用户改写规划文本不会改变目标 ID。新建时先由程序调用 `create_deck`，无需模型决定。
3. [events.js](../bundle/src/agent/events.js) 按完整 JSON 对象解析返回流。下面是一次正文响应中的一条记录。这里省略可选的 `design`，使用内置对比版式。

```json
{
  "step": 1,
  "title": "两条路线，如何选择",
  "layout": "compare",
  "blocks": ["通勤线以少绕行为主", "休闲线沿河设置休息点"]
}
```

4. [run.js](../bundle/src/agent/run.js) 按已确认的操作选择 `update_slide`。应用组装当前文稿、目标 ID、批准范围、期望版本、操作 ID 和新页内容，经 `anna.tools.invoke` 发送给 [Python 入口](../executas/ai-deck-studio/ai_deck_studio_plugin.py)。模型输出无法指定实际调用的方法。
5. [tools.py](../executas/ai-deck-studio/deck/tools.py) 校验参数和版本，返回更新后的文稿。应用先写快照，再提交当前稿和历史索引，成功后刷新画布。Python 进程无需保留用户文件。
6. [layout.js](../bundle/src/deck/layout.js) 将逻辑主题分成实际页面，[render.js](../bundle/src/deck/render.js) 生成文字和形状列表。预览将其映射为 DOM，导出时 [export.js](../bundle/src/deck/export.js) 用 PptxGenJS 的 `addText` 和 `addShape` 写入原生对象。只有导出时才会创建 PPTX。

### 接口与约束

| 数据或操作 | 实现约束 |
| --- | --- |
| 文稿 | `deckId` 标识会话，`revision` 控制更新顺序，`slides` 保持主题顺序，`applied` 记录操作 ID |
| 页面 | `slideId` 稳定，`title` 和 `blocks` 保存原文。展示页码会随分页变化，不能作为持久 ID |
| 自由设计 | 960 × 540 画布。`bg` 是背景色，`art` 最多 16 个矩形或椭圆，`boxes` 按标题和正文顺序一一对应。详见 [design.js](../bundle/src/deck/design.js) |
| 文稿工具 | `create_deck`、`add_slide`、`update_slide`、`delete_slide`。手动编辑复用同一组工具，跳过模型 |
| 版本工具 | `create_snapshot`、`read_snapshot`、`restore_snapshot`。恢复创建新版本，保留旧快照 |
| 宿主绑定 | `app.json` 用句柄 `deck` 关联插件目录，`manifest.json` 声明 `bundled:deck`。运行时读取 CLI 生成的 `window.__ANNA_TOOL_IDS__.deck`，不要手改映射文件 |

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

## 快速运行（推荐，零模型调用）

在项目根目录打开 PowerShell。只需 Python 3.10+，无需安装第三方 Python 或 npm 包。

```powershell
python preview.py
```

打开 [http://127.0.0.1:8080](http://127.0.0.1:8080)。端口被占用时可运行 `python preview.py 8081` 并访问对应端口。按 Ctrl+C 停止服务。不要直接双击 HTML，页面依赖模块加载和本地 Python 工具。

1. 输入「为团队制作 5 页城市骑行计划」，点击「生成大纲」。默认「执行前确认」，此时文稿仍是空白。点击「取消」可返回修改指令。
2. 点击「确认生成」，观察五页城市骑行计划逐页写入。使用缩略图或底部箭头翻页。
3. 将模式切到「直接执行」，依次提交「把第 2 页改为对比页」「删除第 3 页」「添加一页结论」。直接执行也会先生成规划。
4. 点击「导出 PPTX」。刷新可恢复上次保存的文稿。点击「新会话」会保留当前稿，之后可从「历史」重新打开。

本地预览只使用手写的城市骑行样本，可按阿拉伯数字指定页数，不能生成任意主题。样本与 AI 共用文稿工具、保存流程、版式和导出逻辑。独立预览使用浏览器 localStorage，正文不会发给模型。

## Anna 本地调试

需要已安装的 Anna CLI 和 uv，首次启动可能需要下载本地运行时。Windows 使用 `anna-app.cmd`，其他系统使用 `anna-app`。

```powershell
anna-app.cmd validate --strict
anna-app.cmd dev --no-llm
```

打开终端显示的 dashboard 地址（默认 http://localhost:5180/）。模型桥接已关闭，可手动添加页面，测试编辑、历史、版本和导出。此时提交生成请求会失败。独立样本只在 `python preview.py` 预览中可用。

Light/Dark 和 Desktop/Mobile 是 Anna 调试器控件。工作区跟随宿主主题，PPT 配色保持独立。手机上用顶部标签切换预览和指令。执行前确认与直接执行并排显示，默认先确认。

**调试器默认使用内存存储。** 本地实测切换 Mobile 时能保留文稿，但刷新整个调试器、关闭重开后文稿丢失。请提前导出 PPTX。平台运行时，历史和版本依赖 Anna Storage 的可用性与保留策略，导出只生成本地副本。关闭窗口可能中断任务，未确认的规划和未保存的编辑不会恢复。

## 使用 Anna 云端存储

登录 staging 后，在项目目录运行下列命令。只验证存储时，手动添加页面即可，无需提交生成指令。

~~~powershell
anna-app.cmd dev --storage aps --llm-account https://staging.anna.partners
~~~

当前 CLI 要求 APS 和真实桥接一起启用，不能同时指定 `--no-llm` 或 `--mock-llm`。单独运行 `anna-app.cmd dev` 仍默认用临时内存。切换存储模式不会自动搬运旧数据，退出临时环境前请先导出重要文稿。

应用通过 [Anna APS](https://forum.anna.partners/t/getting-started-with-anna-aps-save-files-find-them-again-and-know-when-to-use-upload/437) 的 `app` 私有空间保存当前稿、会话、历史索引和每份文稿最近 30 个版本。旧版键仍可读取。Python 工具不在服务器目录写文稿。重新打开时先读取当前稿，获取失败不会用空稿替换。历史面板显示的容量为整个 Anna 账号用量。PPTX 按需导出，应用不会另存一份二进制文件。

第一次创建索引不传版本条件。之后通过 ETag 校验已有索引，发现其他窗口已写入则提示刷新，不自动合并。建议一次只打开一个编辑窗口，特别是首次初始化。未确认规划和未保存的修改不会随文稿恢复。独立预览仅使用当前浏览器的 localStorage。

已用隔离的临时键在 staging APS 手动写入测试文稿，验证了全新浏览器环境读取、重启本地调试服务后恢复、版本读取和历史切换。未验证跨账号访问、存储容量上限或已发布应用的生命周期。

### 删除会话与释放空间

打开「历史」，找到目标文稿，点击「删除」并核对标题和页数。确认后永久移除文稿、会话记录及其保留的版本快照，已下载的 PPTX 不受影响。删除当前文稿会切换到其余文稿中最近更新的一份。删除最后一份会创建空白会话。

应用先更新索引，成功后清理相关存储记录。遇到断网等问题时，重新进入「历史」并点击「重试清理存储」。账号总用量还包含其他 App 的数据。如果空间已完全耗尽，连索引更新也可能被拒绝，此时需要先腾出少量空间。

## 规划修订与执行

选择「执行前确认」，生成大纲后直接修改右侧卡片。无需重新发送指令，编辑本身不会调用模型或改动文稿。

- 每项只有一个规划文本框，写一句话或分段描述都可以。点击 ↑ 或 ↓ 调整顺序，点击 × 移除该项，点击「添加一项」补充内容。
- 在「整稿补充要求」回答设计问题或补充受众、风格和重点。点「确认生成」会把补充要求和逐页编辑一起交给模型。若要修改篇幅、结构或其他整稿安排，先点「AI 改大纲」，每次主动调整会请求一次规划。可撤回上一次 AI 修改。完成后的建议点击只填入输入框，可以继续修改后再发送。
- 首次生成按规划顺序建页。修改已有文稿时，直接在指令里说明需要增删或修改的页面。规划会标明操作及影响范围，移除一项只取消该操作。
- 「恢复原稿」撤销本轮编辑。「取消」丢弃本轮规划。新增项需填入规划后才能确认。
- 「直接执行」展示规划约 2.5 秒，期间可选择「先编辑规划」。编辑后只有最新确认稿可以执行。
- 确认前草稿保存在页面内存中，刷新会丢失。开始逐页保存后，当前规划的原稿、编辑记录和确认稿随文稿一起保存。

用 `python preview.py` 本地预览时，选择一页样本，把规划改为「请对比三种难度的骑行路线，说明适合的人群和补给安排」。确认后会看到预设的三栏示例。真实 AI 模式会根据规划拟定标题、组织正文并选择版式。成稿后可以在「编辑页」里调整版式。

### 自动排版与续页

要点页按实际行数排版，五个短要点可以放在同一页。修改原稿时，规划会参考全部主题、展示页码与疑似重复的正文。生成阶段会在写入明显重复的整页前暂停，明确要求复制的操作除外。含义接近但措辞不同的页面仍需人工核对。建议用「执行前确认」审阅涉及合并或删除的操作。

预览与 PPTX 导出使用同一套排版。程序测量文字宽度，按可用区域换行，逐步缩小正文至最低 18 磅，仍放不下的内容生成续页。页数以预览为准，排版不额外请求模型。超长输入仍受模型上下文和宿主存储容量约束。

续页对应同一份原文。手动编辑时会显示该主题的全部正文，保存后重新排版。删除整个主题会同时移除其全部续页。可粘贴一段长正文验证拆页，再缩短正文验证自动合并。

## 自由设计与内置模板

默认由 Agent 随正文设计每页的构图、配色、字号、粗细、矩形和椭圆。规划仍只描述内容。无需额外的模型请求，但设计数据会增加单次请求的 token 用量。

- 自由设计可输入「做 5 页城市骑行提案，夜蓝配柠檬黄，用两个圆呼应车轮。路线页突出里程，预算页做并排对比。」
- 新建文稿时可输入「使用内置自然绿模板，制作 5 页城市骑行计划」。可选商务蓝、自然绿、深色科技、暖色杂志。
- 手动修改标题或同样条数的正文会保留原构图。切换版式、增删正文条目时使用内置模板。文字过长放不下时会自动按模板分页。

预览、历史、版本回放和 PPTX 使用相同的排版逻辑。设计只接受结构化数据，不执行模型生成的代码。缺失或无效的设计、文字框重叠、越界或对比度过低时自动使用备用模板。独立预览的骑行封面使用手写设计样本，供离线检查。

## 历史、网页编辑和任务控制

- **会话与文件**　点击「历史」，按更新时间浏览缩略图、文件名、页数和首条指令。搜索标题或首条指令，点击文稿重新打开，也可直接导出。展开「会话记录」查看已保存的指令、页面操作摘要和手动修改记录。旧版当前稿可继续使用。
- **手动编辑**　选择页面后点击「编辑页」或双击画布，修改标题、版式与正文。每行一条，长段落自动排版。「添加页」插在当前页后，空稿从第一页开始。删除需要确认。手动操作通过同一套 Python 工具校验和保存，不调用 AI。生成中请先停止，审阅中请先取消，再修改页面。
- **追加任务**　规划、直接执行等待或生成期间输入后续要求，选择该条指令的执行模式，点击「追加任务」。按提交顺序处理，每条都基于最新保存稿重新规划，选择确认的任务会等待确认。队列中的 × 可移除指定指令。
- **停止和恢复**　「停止任务」阻止后续页面写入，等待已发给存储的写入完成。Anna 当前的 `llm.stream` 接口未提供远端取消确认，远端请求仍可能消耗额度。停止、取消规划或报错后，队列暂停。可先手改，再点「继续下一条」。切换会话前请先完成或清空队列。
- **刷新行为**　已保存的页面可恢复。浏览器允许 sessionStorage 时，同一标签页刷新可恢复排队指令，需手动继续。关闭标签页、浏览器禁用该存储时不保留队列。未保存的当前任务不会自动重跑。

离线验收可以在五页生成期间追加「添加一页结论」，第一页保存后停止，手动编辑标题，再继续下一条。新建会话后，从历史打开旧稿，检查标题、会话记录和导出文件。

## 版本快照与回放

点击顶部「版本」打开当前文稿的只读时间轴。运行任务或有排队指令时，先完成、停止或清空相关任务。每个会话单独维护版本记录。

- 新建空稿从 V0 开始。每次逐页生成、修改、删除或手动保存都会生成一版。任务开始前的已保存稿就是回退点。停止时标记最后保存的版本，没有内容变化时不重复创建。旧文稿升级后从现有稿建立首个快照，无法补回升级前的历史。
- 选择列表中的版本，或拖动滑块、点击「上一版」「下一版」。预览优先定位到变更页，能在该版本内单独翻页。「自动回放」按时间正序播放，到最新一版自动停止。浏览、回放、导出不会改动当前稿。
- 「导出此版」直接下载所选版本的 PPTX。恢复时点击「恢复此版」并确认。举例来说，当前为 V6，恢复 V3 会生成 V7，V6 仍在历史中。恢复只改变文稿，保留会话记录，不重跑生成任务。
- 每份文稿默认保留最近 30 个版本（含当前稿）。这是应用的保留策略，尚未测定 staging 存储额度。超出上限后最早的版本会过期。重要版本可提前导出。
- Python Executa 负责生成快照、校验文稿标识、版本号和内容摘要、恢复文稿。快照保存在 Anna Storage，独立预览保存在当前浏览器的 localStorage。回放和恢复不请求模型。请勿清理希望保留的浏览器数据。
- 快照缺失或校验失败时不会覆盖当前稿。写入失败时检查宿主存储和可用空间。运行旧版 Python 插件的开发服务需要先按 Ctrl+C 关闭，然后重新启动。

离线验收可先生成 5 页，手动编辑末页得到 V6。打开「版本」，选择 V3，检查 3 页预览并导出。确认恢复后检查新版本 V7，刷新后重新查看 V6 的末页。

## 真实 AI 测试（会消耗额度）

先确认 CLI 已登录目标 staging 账号，并已停止占用同一端口的离线调试服务。以下命令启动带模型桥接的本地调试器，不会发布应用。

```powershell
anna-app.cmd dev --storage aps --llm-account https://staging.anna.partners
```

在「Anna AI」模式下手动提交，例如「面向社区居民制作 3 页绿色出行倡议，包含封面、两条具体行动和结论」。先核对大纲再确认，随后尝试「只把第 2 页改为步行和骑行对比」。检查其他页面是否保留，并下载文件用 PowerPoint 或 WPS 核对中文、换行及可编辑性。

正常生成请求一次规划和一次正文，纯删除跳过正文。取消尚未执行的计划仍会消耗规划额度。保存失败只重试保存。开发测试默认使用手写样本，真实验收由用户手动发起。

正文按完整页面对象解析，支持多行 JSON、连续对象和页面数组。如果模型正常结束但未完成计划，或最后一页被截断，且本次已有新页面保存，应用会自动请求剩余步骤。每轮执行最多追加两次正文请求，不重新规划或重写已保存页面。续写会使用模型额度，可随时停止。

没有新进展、网络报错、步骤异常或达到续写上限时会暂停。此时可点击「沿用大纲重新生成」或「继续生成剩余 N 步」。至少保存一页后也可在重开文稿时手动继续中断的任务。第一页保存前，大纲只在当前窗口中保留。

## 自动化测试

需要 Node.js 22+ 和 Python 3.10+。测试全部使用内置模块、已随仓库提交的导出库与手写数据。

```powershell
python -m unittest discover -s tests/backend
node --test tests/frontend/run.test.js tests/frontend/plan.test.js tests/frontend/session.test.js tests/frontend/replay.test.js tests/frontend/export.test.js
anna-app.cmd validate --strict
```

Node 测试也可以用 `npm.cmd test` 运行。覆盖会话恢复、手改冲突、任务队列、停止后迟到响应、确认与取消、直接执行、重复提交、保存失败、流中断、计划校验、部分完成和 PPTX XML 文本。Python 测试覆盖四种文稿工具、快照隔离、完整性、版本冲突、重复恢复和非法参数。版本测试还覆盖保留上限、旧稿迁移、跨会话隔离与存储失败。

## 上传到 Anna staging

展示名为「叙页 PPT」，slug 为 `ai-deck-studio`。在项目根目录用 PowerShell 执行。首次使用可运行 `anna-app.cmd login --host https://staging.anna.partners`。发布需要目标账号有开发者权限。

1. 准备 Linux x86_64 工具包。目标文件为 `executas/ai-deck-studio/dist/deck-0.1.0-linux-x86_64.tar.gz`。产物由 Git 忽略，重新克隆或修改 Python 工具后，需要在安装了 uv 的 Linux x86_64 环境中运行 `uv run --no-project --with pyinstaller==6.22.3 python scripts/build_executa.py`。脚本会验证 describe 和创建空白文稿。尽量在与目标 Agent 兼容的 Linux 环境构建。
2. 运行校验与预检。CLI 通过 `app.json` 中的 `deck` 找到 Executa，并为前端生成 `bundle/anna-tool-ids.js`。修改绑定后请重启调试器。

~~~powershell
anna-app.cmd validate --strict
anna-app.cmd apps sync-meta --dry-run --account https://staging.anna.partners
anna-app.cmd apps publish --dry-run --account https://staging.anna.partners
~~~

3. 核对目标账号、slug 和版本。已有应用需要更新展示名时，运行 `anna-app.cmd apps sync-meta --account https://staging.anna.partners`。该命令会同步应用名称、分类、简介和描述。首次上传使用下列命令。它会上传并创建不可修改的版本。再次发布需要新版本号，已变化的 Executa 也需要更新版本并重新打包。

~~~powershell
anna-app.cmd apps publish --account https://staging.anna.partners
~~~

4. 在 [Anna 开发者中心](https://staging.anna.partners/developers) 找到应用并安装该版本，实际检查生成、历史、版本、导出和删除。确认运行正常后提交审核并查询状态。

~~~powershell
anna-app.cmd apps submit-review ai-deck-studio --account https://staging.anna.partners
anna-app.cmd apps status ai-deck-studio --account https://staging.anna.partners
~~~

5. 审核通过后按平台状态进行公开发布。若需要手动上线，运行 `anna-app.cmd apps release 0.1.0 --slug ai-deck-studio --account https://staging.anna.partners`，版本号以已审核的实际版本为准。参见 [Build on Anna 101](https://forum.anna.partners/t/build-on-anna-101/228) 第 5、6 章。

## 验证范围

已通过严格校验、Python 和 Node 离线测试。Chrome 独立预览和 Anna 本地调试器覆盖了编辑、停止、队列、历史、快照、恢复与导出。续页在 Chrome 预览及 PPTX 文件结构中验证。

经授权，使用 Anna staging 模型桥接验证了自动续写。十页南京介绍的大纲和前七页来自手写样本，一次真实模型请求自动补齐最后三页。测试使用独立的临时内存存储。尚未对完整十页流程进行全真实模型测试，未发布应用，也未用桌面 Office 验证字体效果。
