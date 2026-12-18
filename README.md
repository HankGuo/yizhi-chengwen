# 一纸成文（YiZhi ChengWen）

> **一份模板，最多 200 份独立 Word。改一行，只补发一份。** 可纯本地工作，也可接入自行选择的 AI 服务。
> 无后端 · 免安装 · 买断制商业产品。AI 请求由所选服务商计费。

> **授权声明（Commercial Proprietary）**：本仓库公开 `app/` 源码**仅供安全与离线透明自查，并非开源软件**。个人解锁全量 22 种文种及任何机构/单位商用均须购买正式激活码；未经授权不得复制、修改、再分发或对外提供同类服务（仅 `skill/gongwen-chengwen/` 单独采用 MIT 协议，详见 [LICENSE](LICENSE)）。

**线上地址：https://hankguo.github.io/yizhi-chengwen/** （GitHub Pages，main 为源码、pages 分支为部署产物）

### English Summary

**YiZhi ChengWen** helps teams review and typeset Chinese administrative drafts.
Paste a colleague’s revision or generate a proposal using your own provider.
Compare paragraphs on-device, keep the original by default, then export the chosen text as DOCX.
An offline CSV/TSV merge produces separate DOCX files, reissues only new or changed records against a saved manifest, and reconciles the combined file set locally.
The template implements selected GB/T 9704-2012 layout rules, not certification.

- **22 document types** — 15 statutory types under 《党政机关公文处理工作条例》 + 7 common business documents
- **Typesetting controls** — 红头 / 发文字号 / 二号小标宋标题 / 三号仿宋正文 / 29pt fixed line
  spacing / 签发人版式 / 版记三线 / mirrored outer page numbers
- **10-rule self-check** — heading-level jumps, missing closing formula, date format, AI-tone residue, Markdown
  leftovers, missing attachments, and more
- **BYOK** — any OpenAI-compatible endpoint (DeepSeek / Qwen / Kimi / Zhipu / OpenAI); provider pricing applies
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

## 名单套打：把「发文后又改了一个地点」做成可核对的补发

1. 本分支打开「通知」，标题写 `关于【单位】参会的通知`，主送填 `【单位】`，正文写 `请派【人数】人到【地点】参会。特此通知。`。生成文书，点「名单套打 / 核件」。
2. 粘贴下面的虚构数据，也可以从表格软件复制带表头的数据，或下载当前模板的空表头后导入 CSV。单号是长期不变的代号，请不要录入个人证件号码。
3. 点「整批预检」，切换单号核对文字与提醒。确认之后下载 ZIP。**只给每位收件人对应的文件，不要转发整个包。** 先留存解压后的三份文件与清单，把界面显示的 **清单 SHA-256** 另存到可信的任务记录，不要与唯一一份 ZIP 放在一起。

```csv
单号,单位,人数,地点
A01,培训组,12,一楼
A02,演示组,20,二楼
A03,摄影组,5,一楼
```

4. 只把演示组改成三楼，仍用**完整名单**，添加上次的 `manifest.json` 并输入独立留存的摘要。再次预检会显示 1 份变动、2 份待核沿用。选择未改变的两份旧 Word（不要选择被替换或移除的旧件）。旧件字节与上期摘要逐件一致之后，增量包只包含 `doc-A02.docx` 和最新全量清单；需要时可强制全部重做。若上期单号缺席，请人工确认是移除还是漏行，程序不会撤回或删除旧文件。
5. 解压并将新版与沿用件合并。在「解压后核件」选最新清单和全部 Word 文件，检查遗漏、错版、额外或重名文件。核对通过不代表收件人正确、已经验版或完成审批。

**边界与隐私**：只认 UTF-8 CSV（英文逗号）与 TSV，单格至多 512 字符、单行；无公式计算，不读取 XLSX 或外部模板。单号为 1–24 位英文字母、数字、连字符、下划线，首位限字母或数字，文件按大写命名。严格匹配表头和输出变量，AI 要点不参与；空格会修剪。重复单号或重复文稿、空值、模板未配对、严重格式错误整批拒绝。日期、金额、接收单位的真实性仍需人工核对。导入文件 ≤2 MB、最多 32 个模板变量、展开含结构信息 ≤200 万字符，文件合计 ≤64 MiB。批量功能需 Web Crypto。名单不写入文稿库、不上传；模板仍按编辑器旧规则保存在浏览器。带密级的模板不能套打，勿使用涉密数据。

清单保留代号、基于模板输出字段的 SHA-256 和每份实际文件的 SHA-256，不含正文；低熵输入可能被推断，清单和未加密包都要妥善保存。新版清单记录排版版本、模板摘要和上期清单摘要。只有与可信渠道中独立留存的摘要一致的上期清单、排版版本相同且真实旧件逐份匹配时才能沿用。旧版清单仍可独立核件，但需移除它后全量重新生成，不能作为补发基线。改变内容或版式可能触发多份更新；手改 Word 后摘要会变化。摘要不是数字签名；如果同一个人能同时更改文件与留存值，它不证明来源、权限或签发。ZIP 目录采用固定日期，不表示签发时间。建议使用 Word/WPS 核对实际版式。

**设计依据**：[Word 邮件合并](https://support.microsoft.com/en-us/word/use-mail-merge-to-personalize-letters)、[LibreOffice 按记录另存](https://help.libreoffice.org/latest/en-US/text/swriter/01/01150000.html) 已经可以批量生成信件；[Microsoft 用户关于拆分信件的讨论](https://learn.microsoft.com/en-us/answers/questions/5204309/mail-merge-saving-letters)反映了逐件归档的需求。本工具聚焦中文模板的差量补发和核件，不替代完整 Office 套件。

## 试用：只接受地点变动，不要改掉金额和规定

在本分支运行本地版，选择免费文种「通知」。在正文中依次写三行：`地点在图书馆。`、`材料费20元。`、`未登记人员不得入场。`。
点击「比对改稿」，粘贴完整的第二版，分别改成报告厅、200元、可以入场。只勾第一处，预览后合并。导出的 DOCX 会保留 20 元和原来的限制。也可以撤销刚刚的合并。

- **候选稿不覆盖原稿。** AI 流输出不再直接写入正文。请求失败、停止、取消或响应到达时编辑状态发生变化，都不会自动顶掉原稿。比对无需密钥，也可单独用于同事给回的文字。
- **边界。** 一行一段，按最长公共子序列对齐；没有公共行且行数不同的连续改动会成组显示。并排突出首尾公共部分之间的变动，不判定语义；相同段落换位可能表现为删加。提示只覆盖部分数字、单位、否定词和占位符。每版最多 8 万 UTF-16 单元、2,000 行，矩阵最多 100 万格（2 MB 表体）；超出请分段处理。不会解析外部 DOCX 或写入 Word 修订标记。
- **数据。** 候选稿在弹窗中暂存；原稿与合并后的正文沿用浏览器本地草稿机制。撤销仅限当前页面最近一次合并，继续输入、切换文稿或刷新后不可用。共用电脑请留意浏览器本地数据。使用 AI 时先显示接收接口和发送范围，再经确认发送表单字段；API Key 只留在当前页面内存，旧版 localStorage 中的 Key 会在打开新版后移除。接口须使用 HTTPS（本机 loopback 可用 HTTP），不跟随重定向。正文、名单和文稿库不参与拟稿请求，但原稿仍可能存于本机浏览器，整机共享或涉密场景不能把离线等同于保密。
- **为什么这样设计。** [CHI 2026 研究](https://arxiv.org/abs/2603.10374)讨论写作者对建议的判断，[OpenMarkdown 用户与作者的讨论](https://www.producthunt.com/products/openmarkdown)涉及过期写入，[docx-diff](https://github.com/docx-diff/docx-diff)演示可选变更。这里使用独立的正文比较实现，不声称论文验证了本产品。

## 字段锁与红黑合规审查（防误改阻断）

在「填要素」页点击 **「锁定当前基准字段」**，工具会本机自动识别并锁定五类敏感锚点：**发文字号**（如 `×政发〔2026〕12号`）、**金额与比例**（数字金额、人民币符号、大写金额如 `伍万元整`、百分比）、**关键日期**（年月日与 ISO 日期）、**发文/主送/落款/抄送机关**，以及**关键条款编号、强约束句与自定义锁定短语**。

- **非锁定字段自由修改**：修改会议地点、联系人、常规措辞等非锁定内容时直接放行，并在红黑对照表中标示为「允许 · 非锁定变更」。
- **适用的已锁定字段会在检测到变动时拦截**：在导出 `.docx`、应用 AI/同事「比对改稿」或「名单套打」补发前自动校验；一旦任何锁定字段被篡改、删去或出现次数漂移，立即阻断导出并弹出**红黑合规对照面板**（红字删除线标示基准原值，黑字高亮标示候选改动），支持逐项 **「恢复原值」**（同时保留非锁定改动）或 **「确认解锁该字段后放行」**。
- **离线合规审查留痕单**：支持 100% 离线导出 **Markdown（`.md`）** 或 **单文件自包含 HTML（`.html`）** 留痕单，内含 Web Crypto 计算的基准稿/候选稿/留痕单 SHA-256 摘要、UTC 时间戳、锁定字段清单、红黑对照表及明确的 `PASS` / `BLOCKED` / `NOT_CHECKED` 结论。未锁定时不会生成报告；有基线但无适用锁项时不是通过。留痕默认隐去文稿标题、位置、原值和文字差异，显式勾选后才包含完整差异。即使隐去原文，文种、检查类别及摘要也未必适合公开；其中审查输入摘要并非整个报告的摘要或正式审批凭证。

## 产品能力

| 能力 | 说明 |
|---|---|
| 22 种文种 | 15 种法定公文（依据《党政机关公文处理工作条例》）+ 7 种高频事务文书，每种带标准框架与专属提示词 |
| AI 拟稿（BYOK） | 接任意 OpenAI 兼容接口（DeepSeek/通义/Kimi/智谱/OpenAI），流式输出，费用依服务商而定；提示模型用【　】保留未知内容，数字仍需核对 |
| 国标排版引擎 | 红头、发文字号、二号小标宋标题、三号仿宋正文、29 磅固定行距、上行文签发人版式、单双页码外侧、版记三线，全部按 GB/T 9704-2012 写入 docx |
| 附件说明 | 在「成文」中每行填写一个名称；忽略空行、保留手写编号，预览、文稿库及 Word 导出一致。仅写入说明，不嵌入附件文件。 |
| 格式自查 | 层级跳级、规范结束语缺失、日期格式、AI 腔、Markdown 残留、附件遗漏等 10 类规则自动检查 |
| 字段锁与红黑合规审查 | 自动锁定发文字号、金额/大写金额/比例、日期、机关及关键条款；导出 `.docx`、改稿合并与名单套打前防误改拦截，支持一键恢复原值、显式解锁放行与离线 MD/HTML 合规留痕单（含 SHA-256） |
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
python3 tests/revisions_e2e.py
python3 tests/batch_e2e.py
```

有本地 Chromium 时可跳过下载，设置 `CHROME_PATH` 为可执行文件路径。测试从本地页面填写免费文种，下载 DOCX 并解析段落、重开文稿、核对不同文稿间附件隔离；不调用 AI。正式使用前仍应在目标 WPS / Word 版本核对字体与分页。

### 独立 Writer 兼容性验证（发布前可选）

客户使用网页不需要装 LibreOffice。维护者可用已经安装的 LibreOffice Writer 复核实际生成的 DOCX：

```sh
node tests/writer-smoke.cjs  # PATH 中已有 soffice
SOFFICE="/Applications/LibreOffice.app/Contents/MacOS/soffice" node tests/writer-smoke.cjs
```

测试生成四份虚构文档（通知和多项附件、上行请示和签发人、跨页长文、纪要），用独立临时配置的 Writer 打开并输出 PDF 与 UTF-8 文本：逐份检查 PDF 非空、有正确文件头和结束标识，指定正文、签发人、附件名称及长文末段仍可提取。校验拒绝空/不完整的 PDF 和缺关键字的文本。成功退出但缺输出也算失败；测试结束清理临时文件。不要把任意第三方或涉密文件用于这个脚本。

这比只解包读取 XML 更进一步，但不是完整 OOXML schema 验证，也不证明分页、字体、版记或页码在客户的 Word/WPS 中正确。需要交付的模板仍应在目标版本实际打开打印布局，按实际文件保存验版卡。LibreOffice 本身也支持[邮件合并生成逐件文件](https://help.libreoffice.org/latest/en-US/text/swriter/01/01150000.html)；本工具的差异是中文模板、带可信旧件校验的差量补发和本地核件，不是首创批量生成。这里只调用本机 Writer，不重新分发 LibreOffice，也不改变网页、模板和 Skill 的许可范围。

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
│   │   ├── field-lock.js   # 结构化字段锁、红黑合规 Diff 与离线留痕单引擎
│   │   ├── field-lock-panel.js # 字段锁与红黑拦截弹窗控制器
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
