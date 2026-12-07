# LLM Metadata

> 轻量级的 LLM 元数据“静态 API”。线上地址：
> [GitHub Pages](https://basellm.github.io/llm-metadata/) · [Cloudflare Pages](https://llm-metadata.pages.dev/)

[中文文档](README.zh-CN.md) | [English](README.md) | [日本語](README.ja.md)

面向高并发的静态接口：仅在源数据或配置变化时重建，其余时间通过 GitHub Pages 提供静态 JSON。线上站点内置一个极简价格浏览器（`web/`，Vite + React + Tailwind + shadcn/ui + Magic UI），直接读取静态 API 渲染各供应商的模型价格表，支持浅色/深色主题（默认跟随系统）与中/英/日三语界面。

数据来源：[models.dev/api.json](https://models.dev/api.json) + basellm 社区贡献，并经 `data/native-providers.json` 过滤，仅保留原生（第一方）供应商。

## 快速开始

要求：Node.js 22.12+

```bash
npm install
npm run build
```

产物位置：`dist/api/`

常用脚本：

- `npm run build`：编译 TypeScript 并构建 API（如无变化则不改写文件）
- `npm run build:force`：强制重建所有文件
- `npm run check`：仅检查是否会产生输出变更（CI 可用）
- `npm test`：编译 TypeScript 并运行单元测试
- `npm run price-diff -- <base> <head>`：对比两个 `dist/api/newapi` 目录，列出 NewAPI 价格与厂商归属的变化（PR 检查会把结果写进检查摘要）
- `npm run translate`：为非英文语言补齐模型简介的翻译记忆（见[国际化](#国际化api)）
- `npm run clean`：清理 `.cache` 与 `dist`
- `npm run compile`：仅编译 TypeScript
- `npm run dev`：监听模式编译
- `npm run web:dev`：价格 UI 开发服务器（需先执行一次 `npm run build` 生成 `dist/api`）
- `npm run web:build`：构建价格 UI 到 `dist/`（需先在 `web/` 目录执行 `npm install`）

## 原生供应商

上游 models.dev 数据混杂了第一方供应商与聚合商、转售商、云托管平台。构建时只保留原生（第一方）供应商——即真正研发这些模型的公司，确保发布的每个价格都是官方原生价格。

目录配置：`data/native-providers.json`

```json
{
  "version": 1,
  "exchangeRates": { "CNY": 7.3, "EUR": 0.92 },
  "providers": {
    "openai": { "lobeIcon": "OpenAI", "cacheWrite12h": 2.5 },
    "anthropic": { "lobeIcon": "Claude.Color", "cacheWrite1h": 2 },
    "zai": { "priority": 20, "owner": "zhipuai", "lobeIcon": "ZAI" },
    "zai-coding-plan": { "priority": 5, "lobeIcon": "ZAI", "subscription": true },
    "zhipuai": { "priority": 10, "lobeIcon": "Zhipu.Color", "currency": "CNY" },
    "alibaba": {
      "priority": 30,
      "excludeModels": ["^deepseek", "^kimi"],
      "thinkingToggle": { "param": "enable_thinking", "value": true }
    }
  }
}
```

- `providers`——白名单。未列出的供应商会从所有输出（JSON API、NewAPI、VoAPI、Web UI）中移除，其历史产物也会在构建时从 `dist/api/` 清理。
- `excludeModels`——不区分大小写的正则，用于剔除原生供应商平台上托管的第三方模型（例如阿里平台上转售的 DeepSeek 模型），只保留自研模型。
- `hfOrgs`——厂商发布开放权重的 HuggingFace 组织（不区分大小写，如 `deepseek-ai`）。NewAPI 元数据同步（`/api/newapi/models.json`）会额外列出该厂商只由第三方托管的开放权重模型，归属该厂商的名称和图标。一个模型 ID 需同时满足：至少两家上游供应商以这些组织的命名空间列出它（以此排除第三方微调），至少三家列出这个确切 ID，且其中多数标记为开放权重。这些条目带能力标签和默认描述，但不带价格，因为托管商的价格不是厂商的官方价。其他输出都不包含它们，它们也不会替换原生供应商已发布的 ID；`manifest.json` 的 `stats.hostedModels` 记录其数量。
- `priority`——解决同一厂商多端点（如 `zai` 与 `zhipuai`）在聚合 NewAPI 输出中的同名模型冲突；数值大者胜出，相同时按供应商 ID 排序。`/api/newapi/providers/<id>/` 下的按供应商文件始终保留该供应商自己的价格。
- `owner`——该端点自研模型在 models.dev `canonical_model_id` 中的厂商前缀（缺省为供应商 ID），例如 `zai` 为 `zhipuai`、`volcengine` 为 `bytedance-seed`。聚合 NewAPI 输出中同名模型始终先归属原厂的按量付费端点，`priority` 只对其余候选排序，因此托管第三方模型的高优先级平台（如腾讯 TokenHub 上的 DeepSeek）不会再覆盖原厂官方价格。若托管方仍为有冲突的模型 ID 定价，构建会在清单警告中报告。
- `currency`——端点的结算货币（默认 `USD`），会作为 `currency` 字段输出到供应商 JSON 与 `providers.json`。与模型价格的关系见[结算货币](#结算货币)。
- `subscription`——标记预付套餐端点（Token Plan / Coding Plan）：用量从订阅额度中抵扣，上游逐 token 价格均为 `0`、不具信息量。会作为 `subscription: true` 输出到供应商 JSON 与 `providers.json`；Web UI 不列出这些端点，JSON API 与 NewAPI/VoAPI 输出仍保留。
- `priority`、`owner`、`thinkingToggle`、`cacheWrite1h`、`cacheWrite12h` 还会合并为 `billing` 字段输出到供应商 JSON 与 `providers.json`，使客户端（包括 Web UI）能自行重新生成 new-api 表达式。
- `exchangeRates`——每 1 USD 对应的货币数量，用于将非美元价格（如人民币）换算为 NewAPI 计费表达式中的美元系数与 VoAPI 价格。缺少汇率的货币会跳过价格输出并给出构建警告。
- `thinkingToggle`——该供应商混合推理模型切换到思考模式的请求体字段（gjson 路径）与取值。当模型 `cost.reasoning` 与 `cost.output` 不同时，表达式以 `param("<param>") == <value>` 为条件按 reasoning 价计输出 tokens；未配置时按 output 价计费并给出构建警告。
- `cacheWrite1h` / `cacheWrite12h`——长效提示缓存写入价相对同档输入价的倍数（Anthropic 与 Kimi 1 小时 TTL 为 2；OpenAI GPT-5.6+ 12 小时 TTL 为 2.5）。对含 `cache_write` 价（短效写入价：Anthropic 与 Kimi 5 分钟、OpenAI 30 分钟）的模型，在 `cc` 旁额外输出 `cc1h` / `cc12h` 项，使每种 TTL 都显式计价、不依赖 new-api 内置的兜底倍数；模型页在缓存写价旁列出这些价格。`cc12h` 需要支持该变量的 new-api 版本；new-api 仅从 Anthropic 格式的用量中拆出 `cc1h`，故 Kimi 的 1 小时写入只在其 Anthropic 兼容端点上单独计价。
- `lobeIcon`——[@lobehub/icons](https://github.com/lobehub/lobe-icons) 的导出名（如 `Claude.Color`），作为 NewAPI `vendors.json` 中的厂商图标。
- 若该文件缺失，过滤将被禁用并输出构建警告。

供应商 logo 会在构建时镜像到 `dist/api/logos/<id>.svg`，Web UI 以同源地址加载图标（远程 `iconURL` 与首字母徽标作为回退），不再热链 models.dev。

## 结算货币

models.dev 没有货币概念：所有价格都是美元数字，包括官方以人民币计价的国内端点（上游数字要么是第三方换算值，要么直接照抄了国际站价格）。本仓库显式建模货币：

- **每份价目只有一种货币。** `cost.currency`（默认 `USD`）声明该 `cost` 对象中所有数字的单位。展示时绝不换算——Web UI 对 CNY 价目显示 `¥`，对 USD 价目显示 `$`。
- **端点声明结算货币**：`data/native-providers.json` 中的 `currency`。非美元端点上，`cost` 未声明 `currency` 的模型即为*上游美元估算价*：构建按供应商汇总一条警告（`pricing: "alibaba-cn" bills in CNY but 64 model(s) still carry upstream USD estimates`），Web UI 为这些行打上 `≈ USD` 标记，直到官方覆写补齐。0 价（免费 / 订阅套餐）模型不受影响。
- **官方本币价格来自覆写。** 将官方价目写入 `data/overrides/models/<provider>/<model>.json`，并声明 `"cost": { "currency": "CNY", ... }`。声明了 `cost.currency` 的覆写会**整体替换**上游 `cost` 而非深合并——切换货币意味着上游每个数字都失效（深合并会让美元 `cache_read` 与人民币 `input` 混在一起）。请写全完整价目。
- **双货币端点**（同一端点、两份官方价目——例如 DeepSeek 对人民币充值按独立的人民币价目计费，而非按汇率折算）把第二份价目放在 `cost.currency_options.<货币代码>` 中，结构与 `cost` 相同（价格家族、`tiers`、`schedule`）。Web UI 在表格与卡片中把它显示在主价格下方，在模型页中单独显示为“CNY 官方价目”区块。`currency_options` 不参与任何美元输出。
- **NewAPI / VoAPI 输出保持美元**：非美元价目按 `exchangeRates` 换算；缺少汇率的模型跳过并给出警告。

模型页还会列出同一模型 ID 在该厂商其他原生端点上的价格（“其他端点”——例如 `moonshotai` 上以美元计价的 `kimi-k3` 与 `moonshotai-cn` 上以人民币计价的同款并列），方便对照国内外定价。

## NewAPI 计费表达式

`dist/api/newapi/ratio_config-v1-base.json` 遵循 new-api 的 `/api/ratio_config` 载荷格式，是 new-api 倍率同步界面内置"官方倍率预设"的数据源；按供应商版本位于 `/api/newapi/providers/<id>/`。`vendors.json` / `models.json` 只承载元数据（描述、标签、厂商、图标），供 new-api 的模型元数据同步使用。

所有有价模型均以 new-api 计费表达式发布（`billing_mode: "tiered_expr"` + `billing_expr`）——倍率配置中不再含 `model_ratio` / `completion_ratio` / `cache_ratio` / `model_price` 字段。表达式为 expr-lang 语法，系数为 USD/1M tokens 实价，每个价格叶子以 `tier("<name>", …)` 包裹：

| 定价形态                              | 来源字段                                                    | 表达式                                                                                                                 |
| ------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 单一价                                | `input`、`output`、`cache_read`、`cache_write`、`*_audio`   | `tier("standard", p * 3 + cr * 0.3 + cc * 3.75 + cc1h * 6 + c * 15)`                                                   |
| 长效缓存写入（`cacheWrite12h`）       | `cache_write` + 供应商倍数 × `input`                        | `tier("standard", p * 2 + cr * 0.1 + cc * 2.5 + cc12h * 5 + c * 10)`                                                   |
| 上下文阶梯                            | `tiers[]`（`context_over_200k` 为遗留回退）                 | `len <= 200000 ? tier("0_200k", …) : tier("200k_plus", …)`                                                             |
| 思考模式（供应商 `thinkingToggle`）   | `reasoning` ≠ `output`                                      | `param("enable_thinking") == true ? tier("thinking", p * 0.4 + c * 4) : tier("standard", p * 0.4 + c * 1.2)`            |
| 分时段（波峰/波谷）                   | `schedule`（覆写扩展，见下文）                              | `weekday("UTC") >= 1 && weekday("UTC") <= 5 && ((hour("UTC") >= 1 && hour("UTC") < 4) \|\| …) ? tier("peak", …) : tier("off_peak", …)` |
| 按图                                  | `per_image`（无 token 价时）                                | `tier("image", fixed(0.04)) * image_count`                                                                             |

分支自外向内为 时段 → 思考模式 → 上下文阶梯，与 new-api 价格页面可结构化展示的形状一致（时段条件显示为 "Mon–Fri 01:00–04:00 or 06:00–10:00 (UTC)" 等）。显式 0 价保留为 `cr * 0` 等项，因为 new-api 只在表达式引用对应变量时才把缓存/音频 tokens 从 `p`/`c` 中剔除。无法表达的价格（如没有开关的独立推理 token 价）仍按文档输出价生成表达式，并在 `manifest.json` 的 warnings 中记录。

### 系数单位与 new-api 部署

new-api 按 `quota = 表达式结果 / 1e6 × QuotaPerUnit × 分组倍率` 结算 v1 表达式，因此系数的单位是部署的**额度美元**（quota USD，即 `QuotaPerUnit` 额度所代表的那 1 单位）。汇率与货币展示从不参与结算，只改变额度的显示方式。出厂部署下 1 额度美元就是 1 真实美元，托管的预设正是按这一情形生成：美元系数，非美元官方价目按 `exchangeRates` 换算（以 `newapi.exchangeRates` 发布在 `manifest.json` 中）。

以其他单位售卖额度的部署需要不同的系数——最常见的是 `USDExchangeRate = 1`、以人民币展示的国内站点（1 额度美元 = 1 元），此时 $3/M 的模型必须按 `p * 21.9` 计费。Web UI 头部的 **new-api** 对话框可为这类部署重新生成全部表达式，用的是与构建完全相同的生成器（`src/billing/`，Node 与浏览器共用）：

| 设置项                 | new-api 选项                                  | 对系数的影响                                                                   |
| ---------------------- | --------------------------------------------- | ------------------------------------------------------------------------------ |
| 额度展示类型           | `general_setting.quota_display_type`          | 决定下文的显示汇率 `D`（`TOKENS` 等同 `USD`）                                  |
| 1 额度美元 = ? 人民币  | `USDExchangeRate`                             | 人民币展示时的 `D`；未设置结算汇率时兼作官方人民币价目的真实汇率               |
| 自定义货币符号 / 汇率  | `custom_currency_symbol`、`…_exchange_rate`   | 自定义货币展示时的 `D`                                                         |
| 美元结算汇率 `S`       | `USDSettlementRate`（0 = 未设置）             | 1 真实美元 = `S / D` 额度美元；未设置表示额度美元即真实美元                    |
| 优先采用的价目货币     | —                                             | 模型公布多份官方价目（`cost.currency_options`）时优先采用该货币的价目          |

对话框可从部署公开的 `GET /api/status`（`quota_display_type`、`usd_exchange_rate`、`custom_currency_*`、`usd_settlement_rate`）导入这些值：new-api 未对该接口开放跨域访问，因此在浏览器中打开该地址后把 JSON 粘贴到对话框即可。配置保存在浏览器本地，每条表达式都会标注单位（“1 额度美元 = ¥1”）。每个供应商页提供 **复制 ratio_config**，对话框还可下载全部供应商的聚合 `ratio_config`，托管后即可作为 new-api 倍率同步的上游。`QuotaPerUnit` 与分组倍率由 new-api 在表达式之后应用，无需配置。

## 国际化（API）

API i18n 由 `i18n/locales.json`（语言清单）、`i18n/api/*.json`（能力标签与默认描述模板）、`i18n/descriptions/*.json`（模型简介翻译记忆）以及 `data/overrides/**` 驱动。

### 目录与配置

```
i18n/
  locales.json          # 语言清单（唯一真相来源）
  api/
    en.json             # 能力标签 + 默认描述模板
    zh.json
    ja.json
  descriptions/
    zh.json             # 翻译记忆：英文简介 → 译文
    ja.json
```

### 模型简介

上游简介均为英文。本地化构建按以下顺序解析每个模型的简介：

1. 人工覆写——`data/overrides/i18n/models/<provider>/<model>.json` → `description.<locale>`
2. 翻译记忆——`i18n/descriptions/<locale>.json`，以英文原文为键（简介相同的模型共用一条）
3. 默认描述模板——英文简介等于 `${modelName} is an AI model provided by ${providerId}.` 模板时
4. 回退英文——计入构建警告（`i18n: N model description(s) have no zh translation`）

构建本身完全离线且确定；`npm run translate` 负责让翻译记忆与目录同步：只为各语言缺失的简介调用 OpenAI 兼容的 Chat Completions 接口生成译文，剪除目录中已不存在的原文条目，并按键排序写入以保持 diff 稳定。

```bash
TRANSLATE_API_KEY=sk-… npm run translate            # 所有非默认语言
TRANSLATE_API_KEY=sk-… npm run translate -- --locale zh
npm run translate -- --dry-run                       # 仅报告缺失 / 失效条目
```

环境变量：`TRANSLATE_API_KEY`（除 `--dry-run` 外必填）、`TRANSLATE_BASE_URL`（默认 `https://api.openai.com/v1`）、`TRANSLATE_MODEL`（默认 `gpt-4o-mini`）。条目也可以手工编辑——文件就是普通的 `{ "英文": "译文" }`。配置了 `TRANSLATE_API_KEY` secret 时，CI 会在构建前运行该脚本。

### 新增语言（以 `fr` 为例）

1）在 `i18n/locales.json` 增加：

```json
{
  "locales": [
    { "locale": "en", "default": true },
    { "locale": "zh" },
    { "locale": "ja" },
    { "locale": "fr" }
  ]
}
```

2）复制 `i18n/api/en.json` 为 `i18n/api/fr.json` 并翻译（包含 capability labels 与默认描述模板）
3）构建：`npm run build`

### API i18n 细节

- 能力标签来自 `i18n/api/<locale>.json`，应用于：
  - 显式 `model.tags`
  - 布尔能力：tools/files/reasoning/temperature/open_weights
  - 模态衍生标签：vision/audio
  - 生命周期状态：deprecated/beta（来自 models.dev 的 `status`）
- 本地化 API 数据输出：
  - `dist/api/i18n/<locale>/all.json`
  - `dist/api/i18n/<locale>/providers.json`、`index.json`
  - 拆分文件：`dist/api/i18n/<locale>/{providers,models}/...`
- NewAPI 载荷：
  - 英文（稳定）：`dist/api/newapi/{vendors.json,models.json}`
  - 本地化：`dist/api/i18n/<locale>/newapi/{vendors.json,models.json}`
- 默认描述模板（支持占位符）：
  - `i18n/api/<locale>.json` → `defaults.model_description`，占位 `${modelName}`、`${providerId}`
  - 若某模型描述等于英文默认描述，本地化构建将自动替换为对应语言模板

## 更新模式

- 手动模式：直接编辑 `data/**`，推送到主分支后 CI 自动构建与发布
- 自动模式：按计划抓取上游，检测变化后仅对允许自动更新的模型增量写入

触发策略（GitHub Actions 已配置）：

- push 到 `src/**`、`data/**`、`i18n/**`、`web/**` 等路径
- `workflow_dispatch` 手动触发
- `schedule` 每天定时

## 自动更新策略（模型级开关）

配置文件：`data/policy.json`（默认 `auto=true`）。示例：

```json
{
  "providers": {
    "deepseek": { "auto": true },
    "xai": { "auto": true }
  },
  "models": {
    "deepseek/deepseek-reasoner": { "auto": false },
    "xai/grok-4": { "auto": true }
  }
}
```

当某模型 `auto=false` 时，自动模式不会覆盖其现有静态文件（首次构建仍会生成）。

## 覆写（Overrides，目录化）

已从单一 `data/overrides.json` 迁移为目录化结构，避免多人同时修改时的冲突。将小型 JSON 片段放入如下目录，构建时会深度合并：

```
data/
  overrides/
    providers/
      <providerId>.json            # 提供商级覆写（如 lobeIcon、iconURL、name、api、doc）
    models/
      <providerId>/<modelId>.json  # 模型级覆写（description、limit、modalities、cost、能力标记等）
    i18n/
      providers/<providerId>.json  # 可选：提供商名称/描述本地化
      models/<providerId>/<modelId>.json  # 可选：模型名称/描述本地化
  additions/
    models/
      <providerId>/<modelId>.json  # models.dev 尚未收录的模型（完整条目）
```

示例：

提供商图标（`data/overrides/providers/openai.json`）：

```json
{ "lobeIcon": "OpenAI.Color" }
```

模型覆写（`data/overrides/models/openai/gpt-4o.json`）：

```json
{
  "description": "面向多模态、具备较强推理能力的优化模型。",
  "limit": { "context": 131072, "output": 8192 },
  "modalities": { "input": ["text", "image"], "output": ["text"] },
  "reasoning": true,
  "tool_call": true,
  "attachment": false
}
```

分时段定价（`data/overrides/models/deepseek/deepseek-flash.json`）——`cost.schedule` 是本仓库对 models.dev 成本结构的扩展，用于有波峰/波谷价的供应商：

```json
{
  "cost": {
    "input": 0.15,
    "output": 0.6,
    "reasoning": 0.6,
    "cache_read": 0.003,
    "schedule": {
      "timezone": "UTC",
      "fallback": "off_peak",
      "windows": [
        {
          "name": "peak",
          "weekdays": [1, 2, 3, 4, 5],
          "hours": ["01:00-04:00", "06:00-10:00"],
          "input": 0.3,
          "output": 1.2,
          "reasoning": 1.2,
          "cache_read": 0.006
        }
      ]
    }
  }
}
```

- 基础 `cost` 价格在所有窗口之外生效，档位名为 `fallback`；窗口按顺序匹配，可覆盖任意价格家族（未给出的家族沿用基础价）。带上下文 `tiers` 的模型，其窗口必须自带 `tiers`。
- `timezone` 为 IANA 时区；`weekdays` 采用 0 = 周日 … 6 = 周六；`hours` 为 `HH:MM-HH:MM`（结束不含，允许 `24:00`），结束早于开始表示跨午夜。整点窗口生成 new-api 可结构化展示的 `hour(tz)` 比较；含分钟的窗口生成按分钟数的算式。
- 非法的时段配置会明确失败：该模型不输出表达式，原因记录在 `manifest.json` 的 warnings 中。

本币官方价目（`data/overrides/models/zhipuai/glm-5.1.json`）——`cost.currency` 声明所有数字的单位；此类覆写会替换上游 `cost` 而非合并：

```json
{
  "cost": {
    "currency": "CNY",
    "input": 6,
    "output": 24,
    "cache_read": 1.3,
    "cache_write": 0,
    "tiers": [{ "tier": { "size": 32000, "type": "context" }, "input": 8, "output": 28, "cache_read": 2 }]
  }
}
```

同一端点的第二份官方价目（`cost.currency_options`，见[结算货币](#结算货币)）：

```json
{
  "cost": {
    "input": 0.15,
    "output": 0.6,
    "cache_read": 0.003,
    "currency_options": {
      "CNY": { "input": 1, "output": 4, "cache_read": 0.02 }
    }
  }
}
```

说明：

- 使用深度合并；未声明字段会保持原值。覆写中请固定所有依赖的价格（含 `reasoning`），避免上游变动导致窗口价与基础价不一致。唯一例外：`cost` 声明了 `currency` 的覆写会整体替换上游 `cost`。
- 模型覆写字段白名单（会进行清洗）：`id`、`name`、`description`、`family`、`status`、`reasoning`、`tool_call`、`structured_output`、`attachment`、`temperature`、`knowledge`、`release_date`、`last_updated`、`open_weights`、`modalities`、`limit`、`cost`。`$comment` 等键会被丢弃，可安全用作维护备注。
- 覆写只修正 models.dev 已收录的模型。指向 models.dev 未收录模型 ID 的覆写会被忽略，并列入 `manifest.json` 的警告。
- models.dev 未收录的模型写入 `data/additions/models/<provider>/<model>.json`，作为完整条目，字段白名单相同（例如 `data/additions/models/minimax/MiniMax-H3.json`）。它只在 models.dev 未收录该模型 ID 时发布；models.dev 一旦收录，以 models.dev 的条目为准，构建会提示该新增文件可以删除。
- 带 `"aliasOf": "<模型 ID>"` 的新增模型，是厂商官方页面为同一供应商下 models.dev 已收录模型给出的版本号或旧名（例如 `data/additions/models/deepseek/deepseek-v4-pro-0813.json`）。它以该模型处理后的条目为底（含价格），价格随 models.dev 与覆写变化；文件中的其他字段在其上覆写。models.dev 不再收录目标模型时，该别名被忽略并提示。
- 覆写从 `data/overrides/**` 读取，新增模型从 `data/additions/models/**` 读取。
