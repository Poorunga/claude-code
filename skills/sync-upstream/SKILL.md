---
name: sync-upstream
description: 将本仓库的 upstream 镜像分支同步到上游 main，并核对本机和 fork 的镜像。
---

在仓库根目录执行 `bash skills/sync-upstream/sync.sh`。脚本从 upstream 获取 main，经 origin 发布镜像，输出对齐的 SHA。若发生并发更新，重新获取分支并核对备份后重试。若 upstream 分支在某个 worktree 检出，先检查其工作区，在保留修改的情况下切换或分离 HEAD 后再运行。自研提交进入 main。
