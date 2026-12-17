<!-- pipeline-template: issue-tracker v2 -->
# Issue tracker: GitHub

本仓库被平台追踪的工作都是 GitHub Issue，用 `gh` CLI 操作。
平台镜像这些 Issue：父子关系读 GitHub sub-issue，Bug 标记读 `bug` 标签，阻塞关系读 GitHub 原生 issue dependencies。

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`。多行正文用 heredoc。
- **Read an issue**: 按需使用 `gh issue view <number>` 读取正文，`--comments` 读取评论。
- **List issues**: `gh issue list --state open --json number,title,body,labels`。
- **Comment on an issue**: `gh issue comment <number> --body "..."`
- **Apply / remove labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`
- **Close**: `gh issue close <number> --comment "..."`

`gh` 会从 `git remote -v` 推断仓库。下文的 `<owner>/<repo>` 用 `gh repo view --json nameWithOwner --jq .nameWithOwner` 取。

## When a skill says "publish to the issue tracker"

按顺序做：

1. **建 Issue**：`gh issue create --title "..." --body "..."`。
   - **不打任何标签**。
   - **不设 assignee**（入队由开发者在平台上点「开始执行」）。
2. **挂到父 Issue 下**（sub-issue）。父 Issue 是用户指定的任何一个平台 Task 的 Issue：

   ```sh
   child_id=$(gh api repos/<owner>/<repo>/issues/<child> --jq .id)
   gh api --method POST repos/<owner>/<repo>/issues/<parent>/sub_issues -F sub_issue_id=$child_id
   ```

   `sub_issue_id` 是数据库 id（`.id`），不是 `#number`。挂不上平台就看不见这条 Issue，失败要报出来，不要跳过。

   用户说「挂在 #n 下」→ 新建子 Issue，再挂到 #n。
   用户说「写进 #n」→ 改写 #n 的正文，不新建。
3. **子 Task 之间的阻塞用 GitHub 原生 issue dependencies 声明**（平台据此判断能不能开始、关闭后自动解锁谁）：

   ```sh
   blocker_id=$(gh api repos/<owner>/<repo>/issues/<blocker> --jq .id)
   gh api --method POST repos/<owner>/<repo>/issues/<blocked>/dependencies/blocked_by -F issue_id=$blocker_id
   ```

   按依赖顺序发布（先发阻塞者），这样声明时阻塞者已经有 Issue 号。不要只在正文里写 "Blocked by"，平台不读正文。

## When implementing a platform Task locally

- 使用 Task 页面约定的工作分支与目标分支，推送前合入这两条远端分支的更新。
- 验证后更新或创建 Draft PR，正文附 `Closes #n`。
- Evidence Report 回复平台，有 PR 时放入 PR 正文；用户明确确认的重要结论去重后同步 Issue。

## When a skill says "fetch the relevant issue"

按需读取正文：`gh issue view <number>`；评论加 `--comments`。父 Issue：`gh api repos/<owner>/<repo>/issues/<number>/parent`；子 Issue：`gh api repos/<owner>/<repo>/issues/<number>/sub_issues`。

## Pull requests as a triage surface

**PRs as a request surface: no.**
