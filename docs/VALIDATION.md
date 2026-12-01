# 验证记录与证据边界

## 真实游戏测试

时间：2026-11-27 10:17–10:19，America/Los_Angeles。

环境：真实 Windows 文件系统和游戏进程；游戏电脑上的 `_forever_` 安装目录；客户端 1.60.1.71139，Interface 16001，zhCN。

实际链路：已安装 LocalContext → 游戏产生 LCB1 行 → 本地 WoWChatLog.txt → start.ps1 → player.json → 本地 Codex读取。

| 观察 | 结果 |
| --- | --- |
| 角色 | 作者的角色，22 级亡灵法师（姓名不在仓库中记录） |
| 位置 | 贫瘠之地，十字路口；x≈51.4918，y≈30.2935 |
| 当前任务 | 24 个；变异皮革为 9/20 |
| 已完成任务 | API 返回 214 个 ID，未逐个验证语义 |
| 装备 | 读到新月法杖 ID 6505、魔焰长袍 ID 7510 等 |
| 连续性 | 序号 153→156→160；153 到 156 的 capturedAt 相差 45 秒 |
| 最后一次核查 | ageSeconds=9，stale=false |
| API 分区 | capabilities 均 true，errors=[] |
| 限制 | realm 空字符串；questLogMayBeIncomplete=true |

这证明完整快照持续传输和中文编码可用。不能据此证明移动/换装/击杀的变化正确捕获，因为当时未实际执行这些动作。

## 模拟测试

`test-reader.ps1` 使用临时目录，调用实际 Windows PowerShell 读者：

- 无日志时等待且过期，不生成假角色。
- 中文任务、角色名正确往返；分段跨 65536 字节读取边界仍能重组。
- 装备 ID 和时间新鲜度正确。
- 含玩家私聊包装的行不进入输出。
- 缺一段时不发布快照。
- 历史时间标过期。
- 非法 UTF-8 拒绝。

`tests/test_addon.py` 通过 lupa 2.8 的 Lua 5.1 执行实际 Lua 源码、使用模拟 API，验证中文名、目标、装备、坐标、已完成 ID、战斗暂停和 API 缺失隔离。原开发过程还把模拟插件产生的日志交给实际读者解析；现有 portable 测试分别验证插件和读者，不包含这个额外集成断言。

首次上传前两组测试重新运行通过。当前文档补充不改变运行代码，没有将其宣称为一次新实机测试。

## 2026-11-27 模拟测试（T1–T3，Mac + PowerShell 7.7.0）

非实机。`test-reader.ps1` 全部通过，新增：10.8 MB / 201 个快照的日志启动直接得到最新快照（约 305 ms）；历史快照不写入 history；最新快照截断 + 半行时回退到上一个完整快照；会话切换取新会话；无快照的大日志保持 waiting；无变化不追加历史；等级/任务进度/装备变化写入一行；后台运行时追加快照被追读；日志被更短文件替换后重新扫描。

`tests/test_mcp.py` 16 项通过：初始化/版本协商、通知无响应、stdout 只有 JSON-RPC、4 个只读工具、中文字段、新鲜/历史/缺失/等待四种状态、未知工具报错。另用官方 MCP Python SDK 2.3.0 客户端连接成功（协商 2025-11-25，读出中文角色）。

未验证：Windows PowerShell 5.1 实际运行新代码（测试只在 PowerShell 7.7 上跑）；真实 Claude Desktop/Codex 在游戏电脑上的接入；真实游戏中的历史变化。

## 2026-11-27 模拟测试（第二批，Mac + PowerShell 7.7.0）

非实机。`tests/test_install_mcp.py` 12 项通过：预览不改文件、Claude/Codex 条目指向本 checkout、其他设置保留、数组不被 5.1 bug 改写、备份、重复运行不重复、生成合法 TOML（tomllib 解析）、卸载只删自己的条目、新建配置。`tests/test_mcp.py` 新增 4 项 prompts 测试（共 20 项）；官方 MCP Python SDK 2.3.0 能列出并取得 what_next。reader 16 项、Lua 插件测试仍全部通过。

PowerShell 5.1：只做了代码审查。已加 `Remove-TypeData System.Array` 防止 5.1 把数组序列化成 `{"value":...,"Count":...}`；仍需在游戏电脑上用 5.1 实际运行（T10）。

## 2026-11-27 模拟测试（第三批，Mac + PowerShell 7.7.0）

非实机。`tests/test_check_setup.py` 10 项通过：
- 游戏目录查找：只认 `_forever_`、忽略 `_retail_`、去重；唯一结果自动使用；多个时要求指定；错误路径报错清楚。
- check-setup：空环境报插件和读者缺失；MCP 冒烟测试；没有配置任何客户端时报错；完整环境全部 PASS；旧版插件报 WARN；读者停止报 FAIL。

另外修复一个 bug：`get_player_context` 的装备列表曾被合并成一条记录（PowerShell 函数返回数组的写法造成），已加回归测试（test_mcp.py 现为 21 项）。注册表查找和 Windows 盘符查找只在 Windows 上运行，未测试。

## 2026-11-27 macOS 实机测试

**真实游戏**，macOS 上的第一次实机运行（与上面的模拟测试分开）。环境：WoW Forever macOS 版 1.60.1.71139 zhCN，安装在 `/Applications/World of Warcraft/_forever_`，用户通过 Battle.net 启动并登录；PowerShell 7.7.0；读取器由 `start.command` 在单独的终端窗口运行。角色姓名不记录。

| 检查 | 结果 |
| --- | --- |
| `check-setup.ps1` | 8 项全部 PASS：平台 macOS / PS 7.7.0、游戏目录、插件与 checkout 一致、游戏日志含 LCB1、读取器在运行、MCP 4 个工具、Claude Desktop 已配置、Codex 已配置 |
| `player.json` | status=`snapshot_received`；22 级亡灵法师；贫瘠之地 / 十字路口；24 个任务；capabilities 全部 true；errors=[]；questLogMayBeIncomplete=true |
| 连续性 | 序号 2 → 4 → 5，相邻 capturedAt 相差 15 秒；年龄 1–15 秒；之后序号 7 年龄 15 秒、stale=false |
| MCP（stdio，直接调用 `mcp-server.ps1`） | `get_player_context` 返回 freshness 12 秒 / live；24 个任务（如 变异皮革 9/20）；12 件已穿装备；214 个已完成任务 |
| `history.jsonl` | 启动后 1 行基线记录 |

证明：插件、聊天日志、读取器、MCP 服务器整条链路在 macOS 实机可用，中文正常。尚未证明的内容见下方各小节（真实 AI 客户端、游玩中的变化、退出后的过期）。

### 同日后续：真实 Claude Desktop、权限问题修复、过期、插件 0.2.0（实机）

- **Claude Desktop 第一次失败**：完全退出重开后，Claude 启动 `pwsh …/Documents/wow-context-bridge/mcp-server.ps1`，日志 `~/Library/Logs/Claude/mcp-server-wow-context.log` 报 “Access to the path … is denied”，工具不出现。在“文件与文件夹”给 Claude 开文稿权限并重启后仍然被拒。按 D18 修复（运行文件放 `~/Library/Application Support/wow-context-bridge`）。
- **修复后**：重启读取器和 Claude，Claude 日志显示 `initialize`、`tools/list`、`prompts/list` 成功；Claude Code 会话里出现 4 个 `wow-context` 工具，`get_player_context` 返回 status=snapshot_received、freshness 10 秒 / live、24 个任务、12 件装备、214 个已完成任务。Claude Chat 中由用户提问的回答尚未单独记录。
- **过期**：游戏于 14:48 左右关闭。最后快照 capturedAt 14:48:24（序号 36）；14:49:30 年龄 65 秒时 stale=true；读取器仍在运行，MCP summary 为 “game not sending”。符合 60 秒规则。
- **刷新间隔**：25 次连续更新中，读到时快照年龄 2–13 秒，平均约 4 秒（插件 15 秒一次，读取器 2 秒检查一次）。
- **插件 0.2.0（D19），/reload 后**：`api` 结果：`C_QuestLog.GetQuestsOnMap`、`C_QuestLog.GetNextWaypoint`、`C_QuestLog.GetSelectedQuest`/`SetSelectedQuest`、`GetQuestLogQuestText` 存在；`SelectQuestLogEntry`、`GetQuestLogSelection` 不存在。24 个任务全部有 `level`、`header`（如 贫瘠之地、石爪山脉、哀嚎洞穴、影牙城堡）和 `objectivesText`（中文正常）；16 个有 `poi`（mapID 1413 坐标）；`GetNextWaypoint` 对这些任务都没有返回路点；没有任务 `suggestedGroup>0`。errors=[]。
- **未观察到（T7）**：本轮角色基本停在十字路口，没有任务进度、区域或装备变化，`history.jsonl` 只有基线。坐标差分未验证。
- **未测试**：ChatGPT 桌面应用（Codex，T4）。

## 2026-11-27 模拟测试（第四批，T16 远程上传，Mac + PowerShell 7.7.0 + Node 26）

非实机，也不是 Cloudflare 运行时（Worker 代码在 Node 里运行，Durable Object 存储用内存模拟）。没有部署，没有登录 Cloudflare。
- `tests/test-remote-push.ps1` 33 项：推送策略（首次、30 秒内等待、变化类型、移动 2.2 不推/3.2 推、心跳 180 秒、仅 capturedAt 变化不算、1 小时持续变化 120 次、1 小时无变化 20 次）、失败退避与上限、配置（默认关闭、enabled=false、拒绝非本机 http、拒绝短令牌、默认路径在仓库外）、上传正文（最近 50 条、不含 digest）、服务器不可达不崩溃。
- `node --test remote/test/*.test.mjs` 11 项：上传/读取令牌互不通用、secret 末尾换行可容忍、缺失或相同 secret 返回 503、上传校验与 1 MB 上限、MCP 协议（版本协商、通知 202、批量、解析错误、GET 405）、what_next 与 ADVISOR.md 一致、无数据不虚构、工具字段与 mcp-server.ps1 一致、4 分钟过期与上传器停止的 summary。
- 端到端（同一 Node 测试）：样例聊天日志 → 真实 `start.ps1` → 本机 127.0.0.1 上的 Worker 代码 → MCP 返回角色。覆盖：没有配置不上传；`configure-remote` 生成配置、规范化误粘贴的 `/mcp` 地址；`-Check` 两把令牌通过；开启后首次上传且不含私聊文字；`-Disable` 后不上传；令牌错误时读取器正常退出、打印 401 提示、本地 player.json 照常更新。
- 原有测试仍通过：test-reader.ps1、test_mcp.py、test_install_mcp.py、test_check_setup.py（增加 remote upload 一项）。test_addon.py 未运行（插件未改动）。
- 未验证：`wrangler deploy` 实际打包与部署、Cloudflare 上的 CPU/计费实测、`configure-remote -SetSecrets`（真实 wrangler）、claude.ai 自定义连接器（请求头或路径令牌）实际连接、Windows PowerShell 5.1 上传（TLS 1.2 已处理，未实测）。

## 2026-11-27 实机部署（T16，Mac，Cloudflare）

真实 Cloudflare 账号（新注册，免费计划）与真实网络；游戏当时没开。地址和令牌不记录在仓库。
- `npx wrangler@4 login`（用户在浏览器授权，wrangler 4.169.0）成功；`npm run deploy` 成功：上传 48.39 KiB（gzip 14.72 KiB），绑定 `env.CONTEXT (ContextStore)` Durable Object；wrangler 提示需要 workers.dev 子域名，但部署时已自动注册并给出地址。
- `configure-remote -Url ... -SetSecrets -Check`：remote.json 写到 `~/Library/Application Support/wow-context-bridge/`；两个 `wrangler secret put` 成功；第一次 `-Check` 两项都是 `SSL connection could not be established`，约 2 分钟后 HTTPS 才可用，再跑 `-Check` 两项 PASS（当时尚无快照）。已在 INSTALL 中英文说明。
- 重启 `start.command`（先确认旧进程是本仓库的 start.command 再停）：显示 `Remote upload ON`，`Remote upload: first snapshot sent.`（日志里最后一份快照，序号 38）。之后 `-Check` 读到远程数据，summary 为 “game not sending”、年龄 11510 秒，过期标注正确。运行目录 `config/game-profile.json` 已刷新。
- 未验证：游玩中远程数据年龄 < 4 分钟；claude.ai 自定义连接器（请求头或路径令牌）；Cloudflare 上的 CPU/计费；Windows PowerShell 5.1 上传。

## 2026-11-27 版本资料（T19，模拟）

非实机。`tests/test_mcp.py` 新增 14 项：资料文件结构、每个事实引用已列出的 https 来源、`get_game_profile` 读到中文名称、版本匹配无警告、新 build/其他 locale 只给 notes、version/interface 不一致时 `get_game_profile`/`get_player_context`/`initialize`/`what_next` 都有警告、无快照为 unknown、缺资料文件为 no_profile。`test_install_mcp.py` 检查运行目录副本含资料。reader、check-setup、Lua 插件测试仍通过（PowerShell 7，macOS）。真实 AI 在新提示下的回答未测。

T21（同日，模拟）：`node --test remote/test/*.test.mjs` 13 项通过。新增两项：远程打包的资料与 config/game-profile.json 相同、版本检查（unknown/match/build_differs/mismatch）、initialize 与 what_next 的警告；以及用同一快照分别运行 mcp-server.ps1 和 Worker 代码，`versionCheck` 与 what_next 全文逐字一致（三种 client）。没有部署到 Cloudflare。

## 2026-11-28 多设备：加入码 + 按角色存储（T22 / D24）

模拟（PowerShell 7.7.0、Node 26，macOS）：`node --test remote/test/*.test.mjs` 19 项（新增：角色分开存储与默认角色、同名不同服务器、两台设备 history 合并去重和 200 上限、旧快照不覆盖新快照、未来时间戳不阻塞、别的角色的 history 条目丢弃、D22 单键 `state` 迁移；e2e 新增 -Export → -Join（chmod 600、不回显加入码）、无参数粘贴加入码、坏加入码失败、第二台设备上传另一个角色后 list_characters 两个且默认最新）；`tests/test-remote-push.ps1` 43 项（加入码往返、空白/换行、损坏/截断/http/短令牌拒绝、history 带角色名）；test_check_setup（加入的设备显示 upload only、不显示令牌）、test-reader、test_mcp、test_install_mcp 通过。test_addon 未跑（插件未改）。

实机（Cloudflare，真实网络，游戏没开）：在 Mac 上 `npx wrangler@4 deploy`（4.169.0）成功，没有改 secret、没有换令牌；`configure-remote -Check` 两项 PASS，显示 `characters on the server: 1`；旧的单键数据在第一次访问时迁移成功：托管 `/mcp/<读取令牌>` 和 Bearer 请求头两种方式的 `get_player_context` 都返回同一个角色（23 级，31 个任务），`list_characters` 1 个、为默认；部署后正在运行的旧版读取器的心跳被新代码接受（uploadedAt 更新），重复上传的 50 条 history 没有产生重复。数据约 4 小时前（游戏没开），所以是 stale，不是 live。

未验证：真实第二台设备（Windows）用加入码加入和上传；`.bat` 的 `-Join` 粘贴提示（没有 Windows 可测）；Windows PowerShell 5.1；两台设备同时游玩；ChatGPT 实际调用 `list_characters`/`character`。

## 2026-11-29 插件 0.3.0：探测 + 批次 1（T24 / D26，模拟）

非实机。`tests/test_addon.py`（Lua 5.1，lupa 2.8，临时 venv）用真实插件源码加模拟接口：没有批次 1 接口时各分区独立失败、不编造字段；有接口时经验、金钱、炉石、背包摘要（同 ID 叠加、任务物品按任务标记或类别 12、消耗品类别 0、垃圾品质 0、空格数）、技能行（折叠分类只报告不展开）、天赋两种 GetTalentTabInfo 布局；探测在登录后自动运行（首份快照不带，之后 4 份快照带上，然后去掉；再次进入世界不重跑，D27），`/lcb probe` 可再跑；探测记录函数存在、原始返回值、`C_*` 命名空间，只调用规则集/传承命名空间的 Get/Is/Has 函数，需要参数的函数安全失败。`test_mcp.py`：旧快照的新字段全为 null，新字段透传、money 格式化。node 20 项：本地 mcp-server.ps1 与 Worker 的批次 1 输出逐项一致（含一元素和空数组）；e2e 中读取器把 probe 存为 probe.json。其余测试通过（PowerShell 7.7，macOS）。

未验证：插件 0.3.0 在真实 Forever 客户端里加载和运行；各接口在 16001 上是否存在、返回布局（尤其天赋）；背包、专业、天赋数据与游戏界面是否一致；快照变大后的日志落盘延迟。

## 2026-12-01 Windows 游戏电脑：安装、加入码、Claude 配置路径（T10 / T11 / T22 / D28）

实机环境（Windows 11，Windows PowerShell 5.1.26100，游戏没开，没有 git/Node/Python）：
- `mcp-server.ps1` 用管道送 initialize → tools/list → get_player_context：协议 2025-06-18，5 个工具，返回 11-28 的旧快照并正确标为 stale、reader not running。
- `install-mcp.ps1` 修复前：`%APPDATA%\Claude` 只剩 `.user-data-left.*` 标记，真正的配置在 `%LOCALAPPDATA%\Claude-Data\<配置文件夹>\`；默认参数会写错文件，check-setup 报 Claude Desktop “Not configured”。用 `-ClaudeConfigPath` 写入后 check-setup PASS。修复（D28）后 `Find-ClaudeConfigPath` 默认就返回 Claude-Data 下的文件。
- `configure-remote -Check`：旧 remote.json（11-28 生成）上传令牌 401；`-Join <Mac 新加入码>` 后 `PASS upload token accepted`，读取检查按设计 SKIP。
- `start.bat` 启动后 check-setup `ok=true`：游戏目录、插件（已与 checkout 一致）、游戏日志、MCP、Claude Desktop、Codex、远程上传全部 PASS，读取器只有“快照过旧”WARN（游戏没开）。

- D28 修复后不带任何路径参数：`install-mcp -DryRun` 和 check-setup 都指向 Claude-Data 下的配置，Claude Desktop PASS。
- 5.1 上的测试脚本：`tests/test-remote-push.ps1` 43 项全部 PASS。`test-reader.ps1` **在 5.1 上解析失败**（文件是不带 BOM 的 UTF-8、含中文字面量，5.1 按系统代码页读取成乱码，报 “The hash literal was incomplete”）；这是测试脚本本身的问题，读取器和 MCP 在 5.1 上正常，未修。
- 从 agent 的 shell 用 Start-Process 打开的 start.bat 运行约十几分钟后退出（player.json 最后刷新 13:54），应该是 agent 工具的进程随命令结束被清理，不是读取器的问题；读取器需要用户自己双击启动。

同日后续（实机，游戏开着）：游戏的 AddOns.txt 里 LocalContext 是 disabled（11-29 写入），聊天日志从 11-29 起没再写入；用户在游戏里启用并 /reload 后，读取器（经资源管理器启动，不再随 agent 进程退出）立刻读到 live 快照（27 级，年龄 6 秒），插件 0.3.0 登录后自动生成 probe.json（D27 实机确认会运行；内容还没核对）。

未验证：probe.json 内容和批次 1 数据与游戏界面是否一致；本机上传的快照出现在 Worker 上、list_characters 两台设备；Claude 桌面应用重开后实际调用工具。

## 2026-12-01 读取器跟游戏绑定（T26 / D29）

模拟（Windows PowerShell 5.1）：`tests/test-game-watch.ps1` 16 项通过：Step-GameWatch 的等待/重启宽限/关闭/超时/0 为一直等；与游戏无关的目录不算运行；`start.ps1 -ExitWithGame -GameWaitSeconds 3` 在没有游戏时 6 秒内退出并写了 player.json；`play.ps1 -DryRun` 用 -ExitWithGame 启动 start.ps1、请战网 `launch_uid wowf`。test-remote-push 43 项仍通过。

实机（只读，游戏开着）：`Test-GameRunning 'D:\...\_forever_'` 为 True，`_retail_` 目录为 False，末尾带斜杠也为 True。

未验证：用 play.bat 真正启动一次（战网是否直接启动游戏）、关游戏 120 秒后读取器退出；macOS 的 play.command、`World of Warcraft` 进程名和路径。

## 尚未覆盖

- 多次角色切换、长时间运行、断电、重启和文件轮转压力。
- 游戏自然发生任务接受/进度/交付、移动/跨地图、换装时的差分。
- 折叠分类的完整任务数与原生日志对比。
- API secret/restricted 数据、不同副本环境、其他语言和其他版本。
- 读取器异常退出恢复、多个 Windows 会话、多游戏实例。
- 完整隐私安全审计和暴雪专项批准。

## 以后怎样记录新证据

每次记录客户端版本、语言、采样时间、会话/序号、新旧字段和所用测试类别。真实测试只记录结构化必要数据，不提交原始聊天日志。若用户正常游玩中没有发生某动作，记录“未观察到”，不要以模拟结果替代。
