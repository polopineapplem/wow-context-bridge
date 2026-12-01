# 决策记录

只追加。每条写日期、决定、原因。推翻旧决定时新增一条并引用旧条目，不改写历史。

## D0 — 2026-11-26 — MVP 0 范围

插件 + 本地读者 → `player.json`；无 UI、无 MCP、无云、无公网端点、不读内存、不模拟输入。原因：用户要求最快的最小可行方案。详见 `DESIGN.md`。（其中“无 MCP”已被 D1 取代。）

## D1 — 2026-11-27 — 批准只读 MCP 服务器

用户要求任意 AI（ChatGPT、Claude 等）能读取最新游戏信息。取代 D0 中的“首轮不做 MCP”。MCP 只读，只暴露 `player.json` / 历史中的结构化数据，不提供任何游戏操作。

## D2 — 2026-11-27 — 存储先本地

`player.json`（最新）+ 有上限的 `history.jsonl`（仅变化时追加）。不用数据库或云。原因：轻量；之后可以扩展。

## D3 — 2026-11-27 — 先修启动，再做 MCP

启动时重放约 10 MB 历史会暂时发布旧快照；若先接 MCP，AI 可能拿到旧数据。因此 T1 在 T3 之前。

## D4 — 2026-11-27 — ChatGPT 接入方式待定

已核实（2026-11-27，来源见下）：ChatGPT 只能连接远程 HTTPS MCP 服务器，不能直接连本机；私有服务器可用 OpenAI Secure MCP Tunnel（出站连接，需工作空间开启开发者模式）。官方页面列出 Business/Enterprise/Edu 完整支持，Pro 仅 read/fetch，Plus 未列出。Claude Desktop/Claude Code/Codex 可直接用本地 stdio MCP，无需隧道。

待用户确认：ChatGPT 套餐；是否接受隧道或带令牌的公网地址。在此之前不创建任何公网端点。

来源：https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt-beta ，https://developers.openai.com/api/docs/guides/secure-mcp-tunnels

## D5 — 2026-11-27 — 直接提交到 main

个人项目，用户允许直接 commit/push 到 `main`，仅限本仓库。不 force-push。

## D6 — 2026-11-27 — 跨会话上下文放在仓库

仓库是唯一事实来源：`AGENTS.md`（规则，`CLAUDE.md` 引用它）、`HANDOFF.md`（当前状态）、`docs/TASKS.md`（看板）、`docs/DECISIONS.md`（本文件）。原因：跨 Claude/Codex/ChatGPT、跨电脑都可读；应用内记忆和聊天记录只在单机或单工具中存在。

## D7 — 2026-11-27 — 模型与推理强度

默认 Opus 5.5 medium。T1（日志边界情况）和 T3/T4（新鲜度与安全设计）用 high。

## D8 — 2026-11-27 — MCP 服务器用纯 PowerShell 实现

`mcp-server.ps1` 手写 stdio JSON-RPC（initialize/ping/tools/list/tools/call），不依赖 Python/Node 或 MCP SDK。原因：游戏电脑只保证有 Windows PowerShell 5.1，保持“零安装”。代价：协议需自行维护；已用官方 Python SDK 客户端核对兼容。以后若做 ChatGPT（远程 HTTP），可以在同一套工具函数上加 HTTP 传输，或改用 SDK。

## D9 — 2026-11-27 — 历史只记录变化

history.jsonl 只在等级、区域/子区域、任务增删/进度/完成、装备变化时追加；坐标移动不触发，避免每 15 秒一行。启动扫描找到的快照与历史最后一条比较，不重放旧快照。

## D10 — 2026-11-27 — 用户是 ChatGPT Plus

再次核实（2026-11-27）：OpenAI 官方文档没有写明 Plus 能否在 Plugins 页“Add custom MCP server”；第三方来源互相矛盾。官方文档确认：只接受远程服务器（SSE 或 streaming HTTP），支持“无认证”或 OAuth；带 `readOnlyHint` 的工具不需要逐次确认；可选 Secure MCP Tunnel，但未说明个人套餐能否使用。

结论：任何 ChatGPT 路线都需要一个 ChatGPT 能访问的 HTTPS 地址。候选按优先级：
1. Plus 有“Add custom MCP server”：给 mcp-server.ps1 加 streaming HTTP 传输（仅 127.0.0.1）+ 隧道。
2. 没有：自定义 GPT + Actions（Plus 可建 GPT），同一套数据以 OpenAPI 只读接口暴露，同样需要隧道。
3. 不接受公网地址：ChatGPT 不可行，用 Claude Desktop / Codex 的本地 MCP。

待用户：在 ChatGPT 网页确认是否有“Add custom MCP server”；是否同意带令牌的隧道（D4）。

来源：https://developers.openai.com/api/docs/guides/custom-mcp-server ，https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt-beta

## D11 — 2026-11-27 — Claude Pro 是最快可用路线

用户问 Claude Pro。Claude Pro 是包月订阅，不按 token 计费（有用量上限）。Claude Desktop 在游戏电脑上可直接加载本地 stdio MCP（README 已有配置），不需要隧道或公网地址，即 T5 可以直接用它验证。claude.ai 网页/手机端用远程自定义连接器，与 ChatGPT 一样需要 HTTPS 地址，归入 T4 同一方案。建议：先用 Claude Desktop 完成 T5，ChatGPT 并行等待 D10 的确认。

## D12 — 2026-11-27 — 用桌面客户端直接读本地数据

用户要求：不上云、不同步；用 ChatGPT 桌面客户端或 Claude 桌面客户端直接读游戏电脑上的本地文件。游戏是唯一事实来源。

做法：桌面客户端读本地文件靠的就是本地 MCP（客户端在本机启动一个程序），也就是现有的 `mcp-server.ps1`，不经过任何网络。
- Claude Desktop：支持本地 stdio MCP（README 配置）；也可以用官方 Filesystem 扩展直接读 player.json，但不会重新计算新鲜度。
- ChatGPT 桌面客户端：第三方资料称可以在其 Codex 设置里添加本地 stdio MCP（与 Codex CLI 共用配置），未找到 OpenAI 官方页面确认，需在游戏电脑上实测。网页版 ChatGPT 不读这个配置。
- 取代 D10 的隧道/云盘选项作为首选；那些只在要从别的设备访问时才考虑。

## D13 — 2026-11-27 — 一键配置与顾问规则

- `install-mcp.bat` 直接修改用户的 Claude Desktop 和 Codex 配置文件（用户要求“不手动”）。只改 `wow-context` 一个条目，每次改动前备份，`-Uninstall` 可撤销。
- 顾问规则只写在 `docs/ADVISOR.md` 一处：MCP 提示和直接读文件的 agent 共用。PowerShell 脚本保持 ASCII，所以用 HTML 注释标记截取正文，而不是匹配中文标题。
- 规则要求 AI 说明数据年龄，对 Forever 特有的位置信息不确定时直说，不要套用正式服或经典怀旧服的规则。

## D14 — 2026-11-27 — 面向朋友和 AI 助手的安装

用户希望别的电脑、朋友、帮忙安装的 AI 都能照着 GitHub 安装。做法：`INSTALL.md` 作为唯一安装说明（中文为主，附英文简版和 AI 助手步骤）；`start.bat` 不再写死 D 盘路径，改为自动查找，多个结果时要求用户选择，不猜；新增只读的 `check-setup.bat`，`-Json` 输出供 AI 使用。仓库仍是 private，是否公开由用户决定（T13）。

## D15 — 2026-11-27 — 公开前清理

用户决定先清理，之后公开。已做：
- 删除 `snapshots/`（真实角色快照）和两份原始会话记录。
- 测试改用 `tests/fixtures/player-sample.json`：角色名换成占位符，session 是假的，任务和装备等游戏数据保留。
- 从文档中去掉角色名、本机路径和聊天 ID。
- 加 MIT LICENSE（版权人写 GitHub 用户名）。
- 面向用户的 README 和 INSTALL 做成中英文两份；`docs/` 开发文档仍为中文。
- 取代 D0 时期“snapshots 是要求保存的私有备份”的约定。

未做：git 历史仍包含上述信息。公开前必须改写历史或新建干净仓库，两种做法都需要用户明确同意（AGENTS 禁止 force-push）。

## D16 — 2026-11-27 — 新建干净的公开仓库，旧仓库存档

不改写历史。原仓库（含真实快照备份、原始会话记录、真实姓名作者信息的完整历史）改名为 `polopineapplem/wow-context-bridge-archive`，保持 private。`polopineapplem/wow-context-bridge` 重新创建，从 D15 清理后的文件开始，只有一个提交，作者是 GitHub 用户名和 noreply 邮箱。以后的提交都用这个身份（仓库级 git config），不使用真实姓名或本机主机名。已有的 checkout 需要重新 clone。

## D17 — 2026-11-27 — 同时支持 Windows 和 macOS

用户在 Mac 上也装了 WoW Forever（`/Applications/World of Warcraft/_forever_`，macOS 版 1.60.1.71139 zhCN，有 `World of Warcraft.app`，没有 `Wow.exe`），要求两个平台都支持。插件 Lua 与平台无关。脚本改为：路径一律用 `/` 拼接；`lib/common.ps1` 同时识别 `Wow.exe` 和 `World of Warcraft.app`，在 Mac 上查找 `/Applications` 和 `~/Applications`，找到 macOS 的 Claude Desktop 配置；AI 客户端启动命令在 Windows 用系统 `powershell.exe`，在 macOS 用当前 `pwsh` 的真实路径。新增 `.command` 双击启动文件。macOS 需要先安装 PowerShell 7。取代此前“采集只支持 Windows”的说法。

## D18 — 2026-11-27 — macOS：受保护文件夹里的 checkout 改用 Application Support 存放运行文件

macOS 实机测试中，Claude Desktop 启动的 `pwsh mcp-server.ps1` 报 “Access to the path '…/Documents/wow-context-bridge/mcp-server.ps1' is denied”，工具不出现。原因是 macOS 隐私保护（TCC）：Claude.app 启动的子进程不能读 `~/Documents`。用户在“文件与文件夹”里打开 Claude 的权限并重启后仍然被拒（原因未查明）。终端和 Claude Code 能读，是因为它们有自己的授权。

做法：在 macOS 上，checkout 位于 `~/Documents`、`~/Desktop`、`~/Downloads` 或 iCloud 云盘（`~/Library/Mobile Documents`）时，`player.json`、`history.jsonl` 以及 `mcp-server.ps1` + `docs/ADVISOR.md` 的副本放在 `~/Library/Application Support/wow-context-bridge`。`install-mcp` 让客户端运行副本；`start` 每次启动刷新副本；`check-setup` 检查副本是否存在、是否与 checkout 一致。其他位置和 Windows 行为不变。环境变量 `WOW_CONTEXT_RUNTIME_DIR` 可以覆盖（测试用）。不依赖用户授予权限，也不要求用户移动 checkout。

## D19 — 2026-11-27 — 建议只用 Forever 客户端的数据

用户指出：第一次实机“下一步做什么”时，AI 用经典版的记忆猜任务位置和等级，这不对；Forever 有自己的内容。做法：插件 0.2.0 从 Forever 客户端读取任务等级、建议人数、任务日志分类（区域）、任务目标说明文字、当前地图上的任务位置和路点，并记录这些接口是否存在（`api`）；MCP 原样转交；`docs/ADVISOR.md` 规定只能用这些字段，缺失时直说没有数据，不得用经典版/正式服记忆补充。任务说明文字按任务 ID 只读一次（控制日志体积）。读文字需要临时选中任务日志条目，读完恢复，不算操作游戏。更完整的 Forever 知识库（NPC 位置、掉落等）另立任务 T15，先调研现有插件/数据来源再决定。

## D20 — 2026-11-27 — 用户选择：普通 ChatGPT 聊天通过云端远程 MCP 读取（待实施，T16）

普通 ChatGPT 聊天在 OpenAI 服务器上运行，读不到本机文件。用户比较了 Google Drive、S3 公开链接和自建远程 MCP 后，选择自建远程 MCP：本机读取器推送快照到托管服务，ChatGPT 通过自定义连接器调用。这改变了 D4/D12 和 AGENTS.md 中“只在本地、不自动上传”的边界，但仅限 T16 的实现：上传必须可关闭、需要访问令牌、令牌和地址不进公开仓库。实施前先确认 ChatGPT 连接器的实际要求和免费额度。本地 MCP 路径保持不变。

## D21 — 2026-11-27 — T16 暂停：ChatGPT Plus 不能添加自定义远程 MCP

按 T16 要求先调研（`docs/REMOTE_MCP.md`）。OpenAI 官方帮助页：自定义 MCP 服务器面向 Business、Enterprise/Edu；Pro 只有读取/获取权限；Free/Go/Plus 未列出。认证只支持 OAuth 或无认证，没有静态 Bearer 令牌。自定义 GPT Actions 将于 2026-12-11 退役，不作替代。因此按任务说明，在搭建前停止并报告，没有写 Worker 和上传器代码。D20 的选择不撤销，只是阻塞。

待用户决定：(a) 在自己的 ChatGPT 账户确认 Plugins → “+” 是否有 “Add custom MCP server”，有则继续（ChatGPT 需要 OAuth 或无认证地址）；(b) 改为先给 claude.ai 网页/手机用（Claude Pro 支持远程自定义连接器，可用请求头 Bearer 令牌），托管方案不变；(c) 暂不做。托管选 Cloudflare Worker + SQLite Durable Object（KV 每天 1000 次写入不够）。

## D22 — 2026-11-27 — T16 先给 claude.ai 实施：自建 Worker + 可选上传

用户在 D21 后选择“先给 claude.ai 做”。实施（只做了模拟测试，未部署）：
- 托管：Cloudflare Worker + 一个 SQLite Durable Object（免费方案唯一可用的 DO 类型）。每次上传写 1 行；最坏每天约 2,880 次，远低于每天 10 万请求/10 万行写入。KV 每天 1000 次写入不够，不用。
- 两把令牌：上传令牌只能上传，读取令牌只能读。Worker 在两个 secret 缺失、过短或相同时拒绝服务（503），不会无认证运行。
- Claude 连接器的“Request headers”在官方文档中是 beta、限部分组织，所以读取令牌也可以放在 URL 路径（`/mcp/<令牌>`，Authentication 选 No sign-in）。代价：URL 泄露即可读取；文档要求保密，泄露后用 `-NewTokens` 更换。不做 OAuth（ChatGPT 要求 OAuth，但 Plus 本来就用不了，D21）。
- 本地：上传器在 `start.ps1` 里运行（用户偏好一个启动脚本），默认关闭，只在仓库外的 `remote.json` 存在且 enabled 时上传；推送参数按 D20。上传内容是 player.json 对象和最近 50 条变化记录，不含聊天记录、不含 history 的 digest。上传失败只警告并退避，不影响本地读取。
- 远程 stale 阈值 240 秒（本地仍为 60 秒），`readerLikelyRunning` 在远程表示 240 秒内收到过上传。
- `what_next` 的远程副本由脚本从 ADVISOR.md 生成，测试检查一致，ADVISOR.md 仍是唯一来源（D13）。
- 测试会话把 `WOW_CONTEXT_REMOTE_CONFIG` 指向不存在的文件，避免开发机上的真实配置把测试数据传上去。
- AGENTS.md 对“上传”的限制相应改为：只允许这一条可选上传路径。

## D23 — 2026-11-27 — 版本资料：静态 JSON + MCP 工具 + 提示摘要

问题：AI 容易把经典怀旧服或正式服的知识套到 Forever 上。做法选最轻的：
- 调研结果写成仓库里的静态文件 `config/game-profile.json`（字段和更新方法见 `docs/GAME_PROFILE.md`）。服务器只读磁盘，运行时不联网；保持只读。
- `mcp-server.ps1` 新增 `get_game_profile` 工具；`get_player_context` 增加 `gameProfile`（版本检查）；`what_next` 在 ADVISOR 正文后附资料摘要；`initialize` 的说明提到该工具，版本不匹配时附警告。
- 版本检查：`client.version` 或 `client.interface` 与资料不同 → `mismatch` + 警告；只是 build 不在 `verifiedBuilds` → 仍算匹配，给提示（热修通常不改系统）；locale 不同只提示名称可能不同。
- macOS 运行目录副本（D18）同时复制资料。
- 不选：把事实写进 ADVISOR.md（版本数据和提示规则混在一起，难以按版本替换）；运行时联网查询（违反只读/本地原则，也不可审计）。
- 事实只用自己的话总结并附来源、日期和置信度；不复制攻略原文。
- 远程 Worker（D22）同样支持：资料在部署时由 `sync-advisor.mjs` 打包进 Worker，不在运行时从 GitHub 读取（保持无外部依赖、可审计）；代价是改资料后需要重新部署。

## D24 — 2026-11-28 — 一个玩家多台设备：加入码 + Worker 按角色存储

用户（ChatGPT Plus，经 `/mcp/<读取令牌>`、无认证连接）要最简单的设置：一个人在 Mac 和 Windows 上玩，都上传到同一个 Worker。多用户给朋友用是以后的阶段，但数据模型不能挡住它。
- 加入码：`configure-remote -Export` 打印 `wcb1:` + base64url(JSON {u, t, r?})；默认只含地址和上传令牌（新设备只需上传，最小权限），`-IncludeReadToken` 才带读取令牌。`-Join <码>`（或无参数运行后粘贴；`.bat`/`.command` 在只给 `-Join` 时也会提示粘贴）写 remote.json（chmod 600）、打开上传、运行 `-Check`（无读取令牌时跳过读取检查）。新设备不需要 Node.js、wrangler、Cloudflare 登录。加入码只在用户要求（-Export）时打印。没有读取令牌的设备拒绝 `-SetSecrets`，防止把空令牌写到 Worker。
- Worker 数据模型改为 玩家 → 角色：每个玩家一个 Durable Object（现在只有 `default`，就是原来的对象，`idFromName('default')` 不变），对象内 `index` + 每个角色 `char:<名字[-服务器]>`。D22 的单键 `state` 在第一次访问时迁移。以后加用户只需把令牌映射到新的玩家 id，不用迁移数据。
- 服务器端合并：history 并集去重（capturedAt + changes）、上限 200；快照只被不更旧的 capturedAt 替换，避免闲置设备的心跳用旧快照覆盖另一台设备的新数据（明显来自未来的时间戳不阻塞）。上传的 history 条目带 `character`，同一设备切换角色时，别的角色的条目被丢弃。
- 默认角色是 capturedAt 最新的那个（即“最近上传的数据”；不按最后一次 HTTP 上传，因为闲置设备的心跳会让默认角色来回跳）。`get_player_context` 等加可选 `character`，新增 `list_characters`。连接器 URL 和 Bearer 请求头不变。
- 不选：每台设备一个 Durable Object（AI 需要知道设备，合并更难）；在 Worker 里按请求合并而不是在 Durable Object 里（两台设备并发上传会丢数据；Durable Object 的输入门保证读改写不交错）；本次不做多用户令牌。
- 代价：每次上传 2 行写入（原来 1 行），仍远低于免费额度。本地 `mcp-server.ps1` 只读一个 player.json，没有 `list_characters`。

## D25 — 2026-11-28 — 网页设置门户暂不做；保持免费、单用户

讨论了给非技术用户的最简流程：在同一个 Cloudflare Worker 上做网页（邀请链接、按系统下载已配置好的 zip、连接器复制按钮、实时状态页、管理页），不做桌面 App（签名、重写成本高）。网页替代不了本机读取器（浏览器读不到聊天日志、装不了插件），所以下载一步省不掉；Mac 的 Gatekeeper 和 PowerShell 7 仍是主要门槛。

用户决定：先免费、主要自己用，可能不分享给朋友。因此不做网页门户和多用户（T23 保持 todo），继续用 `workers.dev` 地址，不买域名。自己的多台设备用 D24 的加入码。以后要分享时按上面的方案做：同一个 Worker 提供页面（静态资源 + 动态路由），令牌注册表存哈希，邀请链接可过期/撤销；朋友在中国大陆时再考虑自定义域名（`workers.dev` 在大陆常打不开）。

## D26 — 2026-11-29 — 插件 0.3.0：`/lcb probe` 只读探测 + 批次 1 角色数据

用户要读取背包、专业、天赋、技能、传承点等。Forever 的天赋、专业、传承系统是新的或改过的（D23 版本资料），接口不能按经典版假设（D19），所以：
- 先加只读探测 `/lcb probe`：记录候选函数是否存在、少数读取函数的原始返回值、所有 `C_*` 命名空间名和相关命名空间的函数名；只对 GameRules/Legacy/Heritage/Inherit 命名空间的 `Get*/Is*/Has*` 做无参数调用。只在用户输入命令后运行，结果随本次会话的快照发送，读取器另存为 `probe.json`（不提交）。这是唯一的斜杠命令，只打印一行说明，不加游戏界面。
- 批次 1 直接实现（接口在经典系客户端常见，逐项检查是否存在，各自 pcall，失败只影响该分区）：经验/休息经验、金钱、炉石位置、背包摘要（空格、任务物品、消耗品、灰色垃圾，不含银行）、技能行（含专业，不展开折叠分类）、`GetProfessions` 存在时的专业、天赋每系点数/未分配点/双天赋。天赋返回值布局有两种已知形式，按类型判断；以探测结果为准再修正。
- 这些字段不进 history 的 digest（经验、金钱每次击杀都变，会刷屏），也不触发推送；远程靠 3 分钟心跳更新。
- 本地 MCP 和 Worker 的 `get_player_context` 输出同名同形的字段（money 附 `text`），测试逐项对比两边输出。ADVISOR 增加用法，缺失时直说没有数据；天赋具体点法没有 Forever 依据时不推荐。
- 不做（留给批次 2/3，等探测结果）：完整天赋选择和关键天赋、已学技能、声望、副本锁定、传承点、训练师可学内容和配方（只在用户自己打开窗口时记录，不自动打开）、银行、规则集/体验预设（`C_GameRules` 函数名未知，先探测）。

## D27 — 2026-11-29 — 接口探测改为每次登录自动运行（修正 D26 的手动触发）

D26 把探测做成只有输入 `/lcb probe` 才运行。这是我（agent）自己决定的，理由是调用未知函数“更稳妥”，但没有问用户，而且违背了用户一开始就说的“不要手动操作”（AGENTS.md）。用户指出后改为：登录或 /reload 约 10 秒后自动探测一次，战斗中顺延 15 秒，同一次登录里的加载画面不重跑；结果只随之后 4 份快照发送，不让每份快照都变大；读取器照旧存 `probe.json`。`/lcb probe` 保留为可选的再次运行。调用范围不变（只有规则集/传承命名空间的无参数 Get/Is/Has，全部 pcall）。

教训：凡是给用户增加手动步骤的设计，都要先问，默认自动。

## D28 — 2026-12-01 — Windows 上 Claude Desktop 配置改到 `%LOCALAPPDATA%\Claude-Data\<配置文件夹>`

在 Windows 游戏电脑上实测：当前版本的 Claude 桌面应用把数据（含 `claude_desktop_config.json`）放在 `%LOCALAPPDATA%\Claude-Data\<配置文件夹>\`，`%APPDATA%\Claude` 只剩一个 `.user-data-left.*` 标记，应用不再读取。旧的 `Find-ClaudeConfigPath` 因为 `%APPDATA%\Claude` 文件夹还在，就把配置写到那里，结果 install-mcp 显示成功、check-setup 却报 “Not configured”，Claude 里也看不到 wow-context。修改：`lib/common.ps1` 先找 `Claude-Data`（有多个配置文件夹时取配置文件最新的，都没有配置文件时取最新的文件夹），再找 Microsoft Store 版路径，最后才用 `%APPDATA%\Claude`。install-mcp 和 check-setup 共用这个函数，所以一起修好。macOS 路径不变（没有在 Mac 上见到同样的迁移，未验证）。

## D29 — 2026-12-01 — 读取器跟游戏绑定：play 启动器 + 游戏关闭后自动退出

用户指出读取器不应该开机自启，而应该在玩魔兽时才运行；以前要记得先开 `start.bat` 并一直开着，忘了就没有数据（12-01 实际发生：40 多分钟没有更新）。插件在游戏沙盒里，不能启动外部程序，所以不能由插件触发。做法：
- `start.ps1 -ExitWithGame`：每轮检查本 Forever 目录下的游戏进程（Windows `Wow`、macOS `World of Warcraft`，按路径排除其他目录的正式服/经典服；读不到路径时算在运行）。游戏出现过、之后连续 120 秒不在（`-GameGoneSeconds`，足够重启客户端）就退出；30 分钟内游戏一直没出现（`-GameWaitSeconds 1800`，0 为一直等）也退出。不加参数时行为不变。
- `play.bat` / `play.ps1`（Windows）：最小化启动 `start.ps1 -ExitWithGame`，再用 `Battle.net.exe --exec="launch_uid wowf"` 请战网启动 Forever（uid `wowf` 取自实机 Wow.exe 的命令行）。`play.command`（macOS）用 bash 的 `nohup` 在后台启动读取器（输出到 `~/Library/Logs/wow-context-bridge/reader.log`，关掉终端也不停），再 `open -a Battle.net --args --exec=...`。macOS 没有用 play.ps1，因为 PowerShell 启动的子进程会随终端关闭而结束。
- 读取器有互斥锁，重复运行 play 安全。不自动操作游戏界面，只请战网启动游戏（用户要求的）。
- 未验证：战网是否接受 `launch_uid wowf` 直接启动游戏（可能只打开战网，用户再点开始）；macOS 进程名和 play.command 都没在 Mac 上跑过。
