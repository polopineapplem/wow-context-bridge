# 远程 MCP 调研（T16 / D20 / D21）

调研日期：2026-11-27。以下内容来自官方页面（经网页抓取的摘要，不是逐字引用）。页面会变，实施前在自己的账户界面再确认一次。

## 结论（先看这里）

1. **ChatGPT Plus 不能添加自定义远程 MCP 服务器（按 OpenAI 官方帮助页）。** 官方写明：自定义 MCP 服务器与完整 MCP 支持面向 Business、Enterprise/Edu；Pro 可以连接自定义 MCP，但只有读取/获取权限；Free、Go、Plus 没有列出。用户是 Plus（D10），所以按 T16 的要求**停止实施，先报告**（D21）。
2. **ChatGPT 自定义连接器的认证只有 OAuth、无认证、或两者混合。** 文档没有静态 Bearer 令牌或自定义请求头。即使换到 Pro，也必须做 OAuth（或无认证 + 不可猜的地址），不能只靠任务里设想的“访问令牌”。
3. **自定义 GPT + Actions（支持 API Key/Bearer）不是替代方案**：OpenAI 正在退役自定义 GPT，标准退役日期 2026-12-11，Actions 迁移到 plugins 后 API Key 凭据无对应方式（社区报告）。
4. **同一个远程 MCP 可以直接给 claude.ai 网页/手机使用**：Claude 的自定义连接器（远程 MCP）在 Free（限 1 个）、Pro、Max 等方案都可用，并且可以在“Request headers”里填 Bearer 令牌。用户有 Claude Pro（D11）。
5. **托管选 Cloudflare Workers + SQLite Durable Object**：推送量远低于免费额度；KV 每天 1000 次写入在长时间游玩时不够。

## ChatGPT 自定义 MCP 连接器

| 项目 | 官方说法 | 来源 |
| --- | --- | --- |
| 方案 | 自定义 MCP 与完整 MCP：Business、Enterprise/Edu（网页版）。Pro：可连接自定义 MCP，仅读取/获取权限。Free/Go/Plus 未列出 | [帮助：Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt-beta) |
| 入口 | 不必先开 Developer Mode。Plugins → “+” → Add custom MCP server → 填名称和 URL → 配置认证 → 勾选风险确认 → Create as a plugin；安装后在对话里用 @ 选择。旧入口：设置里的 Apps → Create | 同上 |
| 传输 | SSE 与 streaming HTTP | [开发者文档：Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server) |
| 认证 | OAuth、无认证、混合（OAuth 或无认证）。OAuth 可用静态客户端凭据，否则用 CIMD 或 DCR。没有静态 Bearer/自定义请求头 | 同上 |
| 工具标注 | 遵守 `readOnlyHint`；没有该标注的工具视为写操作，默认需要确认 | 同上 |
| search/fetch | 不再要求（公司知识库功能除外） | 同上 |
| 地址 | 必须是公网 HTTPS；本地 MCP 不能直接连接，私有网络可用 Secure MCP Tunnel | 帮助页同上 |
| 其他 | 连接器概览 | [帮助：Connected apps in ChatGPT](https://help.openai.com/en/articles/11487775-connectors-in-chatgpt) |

第三方博客对 Plus 的说法互相矛盾（有的说 Plus 有 Developer mode beta），以官方帮助页为准。用户可以在自己账户里直接确认：ChatGPT 网页 → Plugins → “+”，看有没有“Add custom MCP server”。如果有，再按“如果继续”一节实施。

自定义 GPT Actions：[GPT Actions 帮助页](https://help.openai.com/en/articles/9442513-gpt-actions)（认证可选 None/API Key/OAuth，自定义 GPT 退役日期 2026-12-11），[社区报告：迁移后 API Key 凭据缺失](https://community.openai.com/t/custom-gpt-plugin-migration-removed-critical-action-integration-with-no-supported-credential-replacement/1403291)。

## Claude 自定义连接器（对照）

- 方案：Free（1 个）、Pro、Max、Team、Enterprise 等；入口在 Settings → Connectors（或“+” → Add custom connector）。
- 认证：推荐 OAuth（Claude 发布的 CIMD）；服务器用固定凭据时，在“Request headers”里填 API Key 或 Bearer 令牌，加密保存。
- 来源：[Get started with custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)，[Claude 文档：remote MCP](https://claude.com/docs/connectors/custom/remote-mcp)

## Cloudflare 免费额度（Workers Free）

| 产品 | 免费额度 | 来源 |
| --- | --- | --- |
| Workers | 每天 10 万请求（UTC 0 点重置），每请求 CPU 10 ms，128 MB 内存 | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)，[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) |
| Durable Objects（仅 SQLite 后端） | 每天 10 万请求、13,000 GB-s；SQL 每天读 500 万行、写 10 万行；共 5 GB。`ctx.storage.put/get` 按行计费（每次 put 记 1 行写入）。Worker 调 DO 每次算 1 个请求；alarm 算请求 | [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)，[DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/) |
| KV | 每天读 10 万、写 1000（不同 key）、同一 key 每秒最多 1 次写入；1 GB | [KV limits](https://developers.cloudflare.com/kv/platform/limits/) |
| D1 | 每天读 500 万行、写 10 万行；单库 500 MB、共 5 GB；2026-09-01 起超额直接报错 | [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)，[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) |

DO limits 页面对单个对象的存储上限前后不一致（表格 10 GB，FAQ 说免费 1 GB）；本项目只存一份快照和少量历史，远低于两者。

## 推送量估算（D20 的推送参数）

- 最坏情况：整天每 30 秒推送一次 = 2,880 次/天。
- 读取器开着但没在玩：每 3 分钟心跳 = 480 次/天。
- 典型：玩 8 小时（变化频繁，约 960 次）+ 其余 16 小时心跳（320 次）≈ 1,280 次/天。

| 存储 | 每次推送消耗 | 是否够用 |
| --- | --- | --- |
| KV | 1 次写入 | 不够：典型一天约 1,280 次，超过 1,000 次；超额后写入失败 |
| Durable Object（SQLite） | 1 个 DO 请求 + 1–2 行写入 | 够：最坏 2,880 请求/天、约 5,760 行写入/天，远低于 10 万 |
| D1 | 1–2 行写入 | 够；但多一个数据库要管理，单用户场景 DO 更简单 |

AI 读取：每次工具调用约 1 个 Worker 请求 + 1 个 DO 请求，几百次/天也可忽略。CPU：解析和返回一份 30–60 KB 的快照预计在 10 ms 以内，需要部署后实测。

## 实现（D22，2026-11-27，只做了模拟测试）

用户选择先给 claude.ai 使用。实现与原设计一致，细节见 `docs/PROTOCOL.md`“远程上传与远程 MCP”：

- `remote/`：Cloudflare Worker + 一个 SQLite Durable Object（`wrangler.toml` 不含账户 ID、地址或令牌）。`POST /upload`（上传令牌）；`POST /mcp` 或 `/mcp/<读取令牌>`（读取令牌，streamable HTTP，只返回 JSON）；stale 阈值 4 分钟。
- Claude 连接器的“Request headers”在官方文档里标为 beta、只对部分组织开放，所以同时支持把读取令牌放在 URL 路径里（Authentication 选 No sign-in）。路径令牌较弱：URL 泄露即可读取。
- 本地：`lib/remote.ps1`（推送策略）在 `start.ps1` 里运行；`configure-remote.ps1`（+ `.bat`/`.command`）生成仓库外的 `remote.json`、可选调用 `wrangler secret put`、`-Check` 测试两把令牌；`check-setup` 显示上传开关（不联网）。
- 部署、登录 Cloudflare、添加 Claude 连接器由用户执行（`INSTALL.md`“Optional: Claude on the web and phone”）。
- ChatGPT 仍不可用（Plus 无自定义 MCP；需要 OAuth）。若以后用户换到支持的方案，可在 Worker 上增加 OAuth，另立任务。

## 多设备（D24，2026-11-28）

一个玩家（所有者）在 Mac 和 Windows 上玩，都上传到同一个 Worker：
- 新设备不装 Node.js/wrangler、不登录 Cloudflare：第一台设备 `configure-remote -Export` 打印加入码（`wcb1:` + base64url，含地址和上传令牌；`-IncludeReadToken` 才含读取令牌），新设备 `configure-remote -Join <加入码>`（或无参数运行后粘贴）。加入码只在 `-Export` 时打印。
- Worker 按 玩家 → 角色 存储（角色 id = 名字或 `名字-服务器`），服务器端合并、去重 history（上限 200）；旧快照不会盖掉新快照。工具默认用数据最新的角色，`list_characters` 和 `character` 参数选其他角色。连接器地址（`/mcp/<读取令牌>`）和 Bearer 请求头不变。
- 写入量：每次上传 2 行（角色 + 索引）。最坏每天约 5,800 行写入（两台设备同时一直推送也约 11,500 行），仍远低于每天 10 万行。
- 多用户（以后，未做）：把令牌映射到各自的玩家 id，每个玩家一个 Durable Object；现有数据就是玩家 `default`，不需要迁移。还需要每个玩家自己的令牌和读取范围，另立任务。
