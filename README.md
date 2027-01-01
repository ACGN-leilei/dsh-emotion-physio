# dsh-emotion-physio

DSH 情绪生理状态 persona 插件：内置生理/情绪引擎（疲劳、压力、心率/HRV、情绪衰减、月经周期模拟），
在每次 system-prompt 组装时按真实时间演化状态，并把语气指令注入系统提示。

## 功能

- **引擎模块**（`lib/*.mjs`，随包自含）：`physio`（睡眠债/咖啡因/压力/疲劳 → HR/HRV/能量）、
  `emotion`（情绪事件 + 衰减时间常数）、`menstrual`（周期阶段 → 能量/压力/心率修正）。
- **系统提示注入**：`system-prompt/assemble` 钩子 tick 引擎（真实时间差，上限 4 小时）并持久化，
  推送 `dsh-emotion-physio:tone` 指令段（情绪 family/emoji、tone 提示、周期阶段）。
- **工具** `emotion_status`：`action=status` 返回实时状态 JSON；`action=reset` 清空状态。
- **原生设置页**：Settings → 情绪生理（`settings.section` 槽 + `ctx.configForms` 编辑，
  写入 profile 配置，带 revision 冲突守卫；无 iframe / 无 HTTP server）。

## 配置字段（volatile，设置页可改）

| 路径 | 含义 | 范围/默认 |
| --- | --- | --- |
| `physio.restBaseHR` | 静息基础心率 (bpm) | 30–140，默认 62 |
| `emotion.decayTauSec` | 情绪衰减时间常数 (秒) | ≥60，默认 1800 |
| `menstrual.enabled` | 启用周期模拟 | 默认 false |
| `menstrual.startDate` | 周期起始日期 (YYYY-MM-DD) | 默认 null |
| `menstrual.cycleLength` | 周期长度 (天) | 20–40，默认 28 |

## 状态文件

运行时演化状态持久化在包内 `lib/persona-state.json`（不随 npm 发布；首次运行自动生成）。

## 本地安装

```powershell
# 包目录（含 node_modules 依赖）链接进 profile：
New-Item -ItemType Junction -Path "$env:USERPROFILE\.dsh\profiles\desktop\node_modules\dsh-emotion-physio" -Target "C:\path\to\dsh-emotion-physio"
```

并在 profile 的 `package.json` 依赖中加入 `"dsh-emotion-physio": "file:../../plugins/dsh-emotion-physio"`，
重启 DSH 生效（替换已装包需重启加载新 JS 模块代）。

## 发布到插件市场

1. npm：`npm login` → 填好 `package.json` 的 `repository`（真实 GitHub 仓库地址）→ `npm publish`。
2. GitHub 仓库打 topic `dsh-plugin`，向 awesome-dsh-plugin 提 PR，新增
   `data/plugins/<owner>__dsh-emotion-physio.yml`（仓库地址 + npm 包名 + 简介）。
