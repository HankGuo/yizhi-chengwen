# 一纸成文（YiZhi ChengWen）

> **选文种 · 填要素 · 交材料。** AI 拟稿 + GB/T 9704-2012 国标排版，10 秒生成可直接使用的标准公文 Word 文档。
> 纯前端 · 免安装 · 零服务器成本 · 买断制商业产品。

**线上地址：https://hankguo.github.io/yizhi-chengwen/** （GitHub Pages，main 为源码、pages 分支为部署产物）

### English Summary

**一纸成文 (YiZhi ChengWen)** is a **single-page tool that turns a plain request into a compliant Chinese
official document (公文) in about 10 seconds** — AI drafts the text, and a purpose-built typesetting engine
writes it into a `.docx` that follows **`GB/T 9704-2012`**, the national standard for government document
formatting.

- **22 document types** — 15 statutory types under 《党政机关公文处理工作条例》 + 7 common business documents
- **Standard-compliant typesetting** — 红头 / 发文字号 / 二号小标宋标题 / 三号仿宋正文 / 29pt fixed line
  spacing / 签发人版式 / 版记三线 / mirrored outer page numbers
- **10-rule self-check** — heading-level jumps, missing closing formula, date format, AI-tone residue, Markdown
  leftovers, missing attachments, and more
- **BYOK** — any OpenAI-compatible endpoint (DeepSeek / Qwen / Kimi / Zhipu / OpenAI); ~¥0.01 per document
- **Zero backend** — pure frontend, no account, no server cost; offline Ed25519 activation

> Keywords: `GB/T 9704-2012` · `Chinese official document generator` · `公文 红头 排版` · `GB standard document formatting`
> `docx typesetting engine` · `government document template` · `AI drafting for 公文` · `红头文件生成`
> `chinese government document compliance checker`

<p align="center">
  <img src="./assets/wechat_qr.jpg" alt="公众号「算力白肉」二维码" width="150"/>
  <br/>
  <sub>📮 <b>公众号「算力白肉」</b> —— 记录这些工程背后的真实产研决策与踩坑实录 · 微信扫一扫关注</sub>
</p>

![选择文种](docs/screenshots/01-选择文种.png)

## 产品能力

| 能力 | 说明 |
|---|---|
| 22 种文种 | 15 种法定公文（依据《党政机关公文处理工作条例》）+ 7 种高频事务文书，每种带标准框架与专属提示词 |
| AI 拟稿（BYOK） | 接任意 OpenAI 兼容接口（DeepSeek/通义/Kimi/智谱/OpenAI），流式输出，一篇材料成本约 1 分钱；强制【　】占位纪律，不编造数字 |
| 国标排版引擎 | 红头、发文字号、二号小标宋标题、三号仿宋正文、29 磅固定行距、上行文签发人版式、单双页码外侧、版记三线，全部按 GB/T 9704-2012 写入 docx |
| 附件说明 | 在「成文」中每行填写一个名称；忽略空行、保留手写编号，预览、文稿库及 Word 导出一致。仅写入说明，不嵌入附件文件。 |
| 格式自查 | 层级跳级、规范结束语缺失、日期格式、AI 腔、Markdown 残留、附件遗漏等 10 类规则自动检查 |
| 单位预设 | 保存单位红头/落款/抄送，写文一键套用 |
| 文稿库 | 本地保存历史文稿（localStorage），随时回填修改 |
| DOCX 验版卡 | 在实际 Word / WPS 打印布局人工核对后，生成带文件 SHA-256 的本地验版记录。不是自动校验，不包含文稿内容。 |
| 近似分页预览 | 按 22 行/页模拟 A4 分页 + 页数估算 + 缩放 + 打印/导出 PDF |
| 离线激活 | Ed25519 签名激活码，买断制，无账号无服务器 |

## 按 Word / WPS 交付时怎么验版

1. 下载 DOCX。在接收方实际使用的 Word 或 WPS 版本打开打印布局，核对字体与中文标点、段落和分页、红头与页码、附件说明和落款。
2. 回到「成文 → DOCX 验版卡」，选择检查过的同一份文件，填写实际应用和版本。确认无误或相关版式项不适用后勾选，发现偏差则选择待修订。
3. 下载记录，与该版本 DOCX 配对。换文件或用另一版本的 Word / WPS 核对时应生成另一张卡。校对记录仅是人工自报，不是数字签名、单位审批或合规证明。

只在本机读文件并计算 SHA-256（浏览器需支持 Web Crypto，使用 HTTPS、localhost 或本地文件）。记录不含文件名和正文。可在接收端用操作系统提供的 SHA-256 工具重算并对比摘要；摘要不同则不是同一个文件。

外部需求线索：[Pandoc 用户的中日韩标点导出问题（2024-05-29）](https://github.com/jgm/pandoc/issues/9817)、[Word 用户报告的 WPS / Word Online 排版差异（2026 年，2026-12-15 查阅）](https://www.reddit.com/r/MicrosoftWord/comments/1s7nwkl/docx_formatting_breaks_outside_ms_word_desktop_is/)。这些是相邻场景的用户反馈，并非本项目兼容性验证。

## 本地运行

```bash
cd app && python3 -m http.server 8080
# 打开 http://localhost:8080
```

无构建、无依赖安装。部署到任意免费静态托管（GitHub Pages / Cloudflare Pages）即可上线。

## 测试

```bash
bash tests/run.sh
# 验版卡单元测试 + Parser / Checker / License / 22 文种 DOCX XML / 附件 / 分页预览集成测试
```

浏览器验收（仅测试需要 Python 3.10+ 和 Playwright；建议在虚拟环境运行）：

```bash
python3 -m pip install playwright
python3 -m playwright install chromium
python3 tests/attachments_e2e.py
python3 tests/review_card_e2e.py
```

有本地 Chromium 时可跳过下载，设置 `CHROME_PATH` 为可执行文件路径。测试从本地页面填写免费文种，下载 DOCX 并解析段落、重开文稿、核对不同文稿间附件隔离；不调用 AI。正式使用前仍应在目标 WPS / Word 版本核对字体与分页。

## 目录结构

```
├── app/                    # 产品本体（纯静态，可直接部署）
│   ├── index.html          # 单页应用
│   ├── style.css           # 设计系统（公文红单强调色）
│   ├── js/
│   │   ├── wenzhong.js     # 22 文种库 + 框架库 + 专属 AI 提示词（内容资产）
│   │   ├── samples.js      # 各文种示例
│   │   ├── parser.js       # 正文层级解析
│   │   ├── format.js       # ★ GB/T 9704-2012 排版引擎（docx 构建 + 分页预览）
│   │   ├── checker.js      # 格式与文风自查
│   │   ├── store.js        # 单位预设 + 文稿库（本地）
│   │   ├── ai.js           # BYOK 流式 AI 客户端
│   │   ├── license.js      # Ed25519 离线激活验证
│   │   └── app.js          # 主控制器
│   └── vendor/             # docx.js 9.5.1 / tweetnacl 1.0.3 / Phosphor 图标（本地化，无 CDN 依赖）
├── skill/gongwen-chengwen/ # 免费开源的公文 Skill（Claude Code / Codex 可用，MIT）
├── tests/                  # 自动化测试（bash tests/run.sh）
└── docs/screenshots/       # 产品截图
```

商业计划文档、激活码签发工具与私钥未随本仓库发布。

## 免责声明

本工具仅供写作参考与格式排版辅助，不提供代写服务；正式公文须经本单位核稿签发后使用。AI 生成内容请务必人工核实。

Copyright (c) 2026 HankGuo. 保留所有权利（`skill/` 目录除外，见其内说明）。
