# 任务看板

最后更新：2026-12-01（Windows 游戏电脑：T22 加入码实机加入、D28 Claude 配置路径修复、T26/D29 读取器跟游戏绑定）。取代原 `ROADMAP.md`。状态：`todo` / `doing` / `done` / `blocked`。每次会话结束按 AGENTS.md 的规则更新本文件。

MVP 目标（2026-11-27 用户确认）：任意 AI（ChatGPT 优先，Claude/Codex 也可）能读取**最新**的角色信息，并回答“这个角色下一步做什么”。轻量、本地存储优先，之后再扩展。

## 当前 MVP

| ID | 任务 | 状态 | 验收条件 |
| --- | --- | --- | --- |
| T1 | 读者启动不再重放全部历史 | done（模拟） | 大日志启动时直接得到最后一个完整快照；覆盖半行、分段截断、日志缩短/替换、会话变化、无有效快照；历史数据不会暂时覆盖更新的数据；先有可重复的耗时测量 |
| T2 | 本地变化历史 `history.jsonl` | done（模拟） | 仅在等级/区域/任务进度/装备变化时追加；有上限；不写入原始聊天；模拟测试覆盖 |
| T3 | 只读 MCP 服务器 | done（模拟） | 工具 `get_player_context`、`get_quests`、`get_equipment`（及可选 `get_recent_changes`）；每次响应重新计算新鲜度并带 `stale`、`capabilities`、`questLogMayBeIncomplete`；stdio 供 Claude/Codex；游戏字符串作为数据返回。本地 HTTP 传输移到 T4（只在需要 ChatGPT 时做） |
| T4 | ChatGPT 接入 | todo（ChatGPT 桌面应用的 Codex 尚未实测；普通 ChatGPT 聊天走 T16） | D12：在游戏电脑上，ChatGPT 桌面客户端（Codex 设置）添加本地 stdio MCP `mcp-server.ps1`，能调用 get_player_context。不做隧道或云盘；只有要从别的设备访问时才重新考虑 |
| T5 | 实机端到端验证 | doing（macOS 实机：check-setup 全 PASS、真实 Claude Desktop 经 MCP 读到 live 数据；待 Windows/5.1 实机与 Claude Chat 回答记录） | 在 Windows 游戏电脑上：先 `git pull`，用 Windows PowerShell 5.1 跑 test-reader.ps1 和 test_mcp.py；T1–T3 在真实游戏中通过；按 INSTALL.md 安装（start.bat、install-mcp.bat、check-setup.bat 全部 PASS）；AI 通过 MCP 回答“下一步做什么”并说明数据年龄 |

## 后续（MVP 之后）

| ID | 任务 | 状态 | 验收条件 |
| --- | --- | --- | --- |
| T6 | 任务日志完整性（折叠分类） | todo | 找到 Forever 16001 的只读受支持接口；折叠前后任务 ID 集合一致；不自动操作界面。无可靠接口则保留标记并说明 |
| T7 | 实际游玩差分验证 | todo（2026-11-27 macOS 实机一轮未观察到变化；过期判定已实机验证） | 用户正常游玩时观察到坐标、任务进度、装备至少各一次变化；不自动控制角色 |
| T8 | 一键运行更可靠 | doing（目录自动查找 + check-setup 已做，模拟） | 自动发现 Forever 安装目录（多个候选时询问）；启动/停止按命令行核实进程而非旧 PID；第二台电脑路径不同也能运行 |
| T13 | 公开仓库 | done | 以干净的单一提交新建公开仓库；旧历史保留在私有存档仓库（D16） |
| T14 | macOS 支持 | doing（macOS 实机链路已通；D18 修复受保护文件夹；待 ChatGPT/Codex 与 T7） | 脚本与启动文件已支持 Mac（D17），检测已在真实 Mac 安装上通过；等待第一次真实游戏运行 |
| T10 | 验证 Windows PowerShell 5.1 兼容 | doing（2026-12-01 游戏电脑 5.1 上 mcp-server、install-mcp、check-setup、configure-remote -Join/-Check、start.bat 启动均正常；test-remote-push 43 项 PASS；test-reader.ps1 在 5.1 上因无 BOM 的中文字面量解析失败，待修：加 BOM 或改成 \u 转义） | start.ps1、mcp-server.ps1、install-mcp.ps1 在 5.1 下通过测试（目前只在 7.7 上测过；已加 5.1 数组序列化修复） |
| T11 | 一键配置 MCP（install-mcp.bat） | done（模拟；2026-12-01 Windows 实写 Claude Desktop + Codex，发现并修复 Claude-Data 路径，D28） | 自动写入 Claude Desktop（含 `%LOCALAPPDATA%\Claude-Data` 新路径和 Microsoft Store 版路径）和 ~/.codex/config.toml；保留其他设置、备份、可重复、可卸载；实机未测 |
| T12 | 游戏顾问提示 what_next | done（模拟） | docs/ADVISOR.md 为唯一规则来源；MCP prompts/list、prompts/get；实机效果未测 |
| T15 | Forever 知识库 | todo | 先调研现有数据来源（如 Questie 是否有 Forever 数据、Forever 攻略站）；补充客户端拿不到的信息：怪物是否精英、掉落与掉率、NPC 位置；来源可追溯，不用经典版数据冒充 Forever |
| T16 | 云端远程 MCP（D20–D22） | doing（已实机部署到用户的 Cloudflare，-Check 两项 PASS，上传器发送成功，见 VALIDATION 2026-11-27 实机部署；待 claude.ai 添加连接器、游玩中验证数据年龄；ChatGPT 因 Plus 无自定义 MCP 阻塞，D21） | 本机读取器把快照推到用户自己的 Cloudflare Worker（SQLite Durable Object）；claude.ai 自定义连接器（请求头 Bearer 或路径令牌）调用 get_player_context 并说明数据年龄；推送：等级/区域/子区域/任务/装备变化或坐标移动超过 3 时推送，最快 30 秒一次，无变化 3 分钟心跳；远程 stale 4 分钟；令牌和地址不进仓库；默认关闭。实机验收：部署、-SetSecrets -Check 通过、游玩中远程数据年龄 < 4 分钟、关闭游戏后变为 stale |
| T17 | Forever 任务细节（插件 0.2.0） | done（实机） | 等级、分类、目标说明、地图位置从客户端读取，api 探测结果见 VALIDATION（D19） |
| T18 | ChatGPT 远程连接器（OAuth） | blocked（D21：Plus 无自定义 MCP） | 只有用户换到 Business/Enterprise/Edu（或 OpenAI 对 Plus 开放）时再做：Worker 增加 OAuth（CIMD/DCR），ChatGPT 网页能调用工具 |
| T19 | 顾问按 Forever 版本回答（D23） | done（模拟） | 调研 Forever 并写入 `config/game-profile.json`（事实带来源、置信度、冲突、未验证项）；MCP `get_game_profile`、`gameProfile` 版本检查、`what_next` 附资料摘要；版本/接口不一致时警告；test_mcp 覆盖。实机待做：新提示下真实 AI 回答是否标注“通用经验”“不确定” |
| T20 | 版本资料随补丁更新 | todo | Forever 每次补丁/热修后按 docs/GAME_PROFILE.md 复查 facts、phase、verifiedBuilds；团队副本开放（报道 2026-12-09）后更新 phase；补查升级速度、随机副本查找器、骑术价格 |
| T21 | 远程 Worker 支持版本资料 | done（模拟） | `remote/` 有 `get_game_profile`、`gameProfile` 版本检查、what_next 资料摘要和 initialize 警告；资料由 sync 脚本打包进 advisor.js；worker 测试覆盖，并与 mcp-server.ps1 的输出逐字对比。未部署（随 T16 部署一起生效） |
| T22 | 一个玩家多台设备（D24） | doing（模拟全部通过；Worker 已重新部署，见 VALIDATION 2026-11-28；2026-12-01 Windows 实机 `-Join` 成功、上传令牌 PASS；待游玩中上传和 list_characters 看到两台设备） | `configure-remote -Export` 打印 `wcb1:` 加入码，新设备 `-Join` 写 remote.json（600）、打开上传、-Check，不需要 Node/wrangler/Cloudflare 登录；Worker 按 玩家 → 角色存储，服务器端合并去重 history（上限 200）；`list_characters` 与 `character` 参数；连接器 URL 与 Bearer 不变。实机验收：Windows 加入后上传，list_characters 看到两台设备的数据，默认是最新角色 |
| T23 | 多用户托管（给朋友用） | todo（D25：暂不做，用户主要自己用） | 以后阶段（若做，按 D25 的网页设置方案）：每个用户自己的上传/读取令牌映射到各自的玩家 id（各一个 Durable Object）；现有数据为玩家 `default`，不迁移；令牌管理与撤销方案先定 |
| T24 | 角色数据批次 1 + 接口探测（D26） | doing（模拟全部通过；待实机 `/lcb probe` 和真实数据核对） | 插件 0.3.0：登录后自动探测（D27，`/lcb probe` 可再跑）生成 probe.json；快照含 experience、money、bindLocation、bags 摘要、skills/professions、talents；本地与远程 MCP 输出一致。实机验收：登录后不需要任何操作，probe.json 自动出现（D27），各分区 capabilities=true 或有明确错误；天赋每系点数、专业等级、背包空格与游戏界面一致 |
| T25 | 角色数据批次 2/3 | todo（等 T24 的探测结果） | 批次 2：完整天赋（含 11/16/21/31 级关键天赋）、已学技能、声望、副本锁定、规则集/体验预设。批次 3：传承点、训练师可学内容和专业配方（只在玩家打开窗口时记录）、银行。每项先按探测结果确认接口，不套用经典版 |
| T26 | 读取器跟游戏绑定（D29） | doing（Windows 5.1 模拟 16 项通过，实机进程检测正确；待用 play.bat 完整玩一次：战网是否直接启动游戏、关游戏 2 分钟后读取器退出；Mac 未测） | `play.bat` / `play.command` 一键启动读取器（最小化/后台）并请战网启动 Forever；`start.ps1 -ExitWithGame` 在游戏关闭 120 秒后或 30 分钟内没开游戏时退出；直接运行 start.bat 行为不变 |
| T9 | 日志量与恢复 | todo | 量化填充开销、落盘延迟、磁盘增长；I/O 异常恢复；同尺寸日志替换识别；不自动删除聊天日志 |

## 已完成

| ID | 任务 | 完成日期 | 证据 |
| --- | --- | --- | --- |
| D-0 | MVP 0：插件 → 聊天日志 → 读者 → player.json | 2026-11-26/27 | `docs/VALIDATION.md` 实机记录 |
| D-1 | 跨会话上下文机制（CLAUDE.md、TASKS、DECISIONS、会话结束规则） | 2026-11-27 | 旧仓库历史（D16） |
| D-2 | T1 启动扫描、T2 history.jsonl、T3 mcp-server.ps1 | 2026-11-27 | VALIDATION.md 模拟测试（PowerShell 7.7，Mac）；实机未验证 |
| D-3 | T11 install-mcp、T12 what_next 提示、5.1 修复 | 2026-11-27 | VALIDATION.md 第二批模拟测试；实机未验证 |
| D-5 | 公开前清理：去个人信息、样例 fixture、LICENSE、中英文 README/INSTALL | 2026-11-27 | 全部测试通过（模拟） |
| D-4 | INSTALL.md、游戏目录自动查找、check-setup、装备列表 bug 修复 | 2026-11-27 | VALIDATION.md 第三批模拟测试；实机未验证 |
