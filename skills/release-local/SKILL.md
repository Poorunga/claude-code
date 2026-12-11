---
name: release-local
description: 输入上游 tag（如 v2.8.4），将该版本与本仓库自研改动组合，构建并切换本机 ccb。
---

合并上游或将自研改动应用到目标 tag 时，按冲突涉及的特性核对提交历史：上游开发的特性以上游实现为准，`Poorunga <2744323@qq.com>` 开发的特性以我们的实现为准。

1. 从仓库根目录运行同级 sync-upstream skill 的 `bash skills/sync-upstream/sync.sh`，记下输出的上游 SHA U。用 `git check-ref-format "refs/tags/$tag"` 检查参数，再用 `git fetch --no-tags upstream "refs/tags/$tag"` 和 `git rev-parse 'FETCH_HEAD^{commit}'` 取得基线 T。抓取失败时结束发布。
2. 在 main 的干净工作区获取 origin/main，合入 fork 的新提交，再合入 U。处理冲突时保留双方功能，运行相应测试。记录新的 main SHA M，分别对原 main、origin/main 和 U 运行 `git merge-base --is-ancestor` 验证后普通推送 main。发布范围是已进入 main 的自研修改。
3. 在用户的 Codex worktrees 目录下新建以 tag、M 和本次运行唯一后缀命名的目录，在其中以仓库名创建 detached worktree，基线为 T。在源仓库执行 `git diff --binary --full-index --no-ext-diff --no-textconv "$U" "$M" --` 写入 worktree 外的临时补丁；非空时在候选工作区运行 `git apply --3way --index`。检查退出状态和未合并路径，并根据目标版本接口适配冲突。确认全部改动已落地，再继续构建。保留原 main 历史。
4. 在候选目录运行 `bun install --frozen-lockfile`、`bun run typecheck`、自研功能回归测试和 `bun run build`。保存 T、U、M、输入 tag。保留整个候选 worktree 及其依赖，供运行时使用。从仓库外运行候选 dist/cli-bun.js，核对版本，并使用临时用户配置验证自研功能。
5. 记录当前 ccb 的可执行路径和链接目标。候选通过检查后，在现有链接旁创建临时符号链接，指向候选 dist/cli-bun.js，用原子 rename 替换入口。若入口是普通文件，先保留可恢复副本。重新从仓库外调用 ccb 验证，失败则恢复旧入口。构建或冲突处理阶段失败时，原入口仍有效。产物留在本机。
