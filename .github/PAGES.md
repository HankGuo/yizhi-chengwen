# GitHub Pages：从旧部署分支迁移到 main

目标：保留原入口 `https://hankguo.github.io/yizhi-chengwen/` 与相对资源路径，仅发布 `main` 的 `app/` 内容。仓库根目录、测试和文档不进入发布包。先保留旧部署源以便回滚。

1. 将产品改动和 Pages workflow 提交至 `main`，确认 CI 绿色。写入 `.github/workflows` 的凭据需要 workflow 写权限。
2. 仓库 Settings → Pages → Build and deployment → Source 改为 GitHub Actions。不要在切换前删除 `pages`。
3. 在 Deploy Pages from main 中从 `main` 手动触发一次。该 workflow 不随 push 自动部署。等待 GitHub Pages environment 显示成功。
4. 检查原入口返回 200，JS/CSS/字体资源均为本站相对路径，没有缺件；从落地页实际完成免费文种导出和一次批次预检。不要用 link 或 JSON 来历不明的真实个人资料测试。企业授权和 Word/WPS 的打印布局需独立验收。
5. 验收通过后再决定是否删除旧部署分支。失败则把 Source 恢复到原 `pages` 分支根目录并复核线上入口；更换源和删除分支都不在 workflow 操作范围内。

依据：[GitHub Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。
