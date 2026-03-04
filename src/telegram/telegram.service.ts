import { Injectable, Logger } from "@nestjs/common";
import { GitLabService } from "../gitlab/gitlab.service";
import { WorkspaceService } from "../workspace/workspace.service";
import { RepoService } from "../repo/repo.service";
import { BotContext } from "../session/bot.context";

@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  constructor(
    private readonly gitLabService: GitLabService,
    private readonly workspaceService: WorkspaceService,
    private readonly repoService: RepoService,
  ) {}

  async handleSearch(ctx: BotContext, keyword: string): Promise<void> {
    await ctx.reply("🔍 Searching GitLab repositories...");

    try {
      const projects = await this.gitLabService.searchProjects(keyword);

      if (!projects.length) {
        await ctx.reply(`❌ No repositories found for: "${keyword}"`);
        return;
      }

      const keyboard = {
        inline_keyboard: projects.map((p) => [
          {
            text: `📁 ${p.path_with_namespace}`,
            callback_data: `select_repo:${p.id}`,
          },
        ]),
      };

      await ctx.reply("📋 Select a repository:", { reply_markup: keyboard });
    } catch (err: any) {
      this.logger.error(`GitLab search failed: ${err.message}`);
      await ctx.reply(`❌ GitLab search error:\n${err.message}`);
    }
  }

  async handleRepoSelect(ctx: BotContext, projectId: number): Promise<void> {
    try {
      const repo = await this.gitLabService.getProject(projectId);

      await ctx.answerCbQuery(`⏳ Preparing ${repo.name}...`);

      const workspacePath = await this.workspaceService.ensureCloned(repo);

      ctx.session.activeRepo = repo;

      const msg = `✅ Active repo: *${repo.path_with_namespace}*\n\`${workspacePath}\``;
      try {
        await ctx.editMessageText(msg, { parse_mode: "Markdown" });
      } catch {
        await ctx.reply(msg, { parse_mode: "Markdown" });
      }
    } catch (err: any) {
      this.logger.error(`Repo select failed: ${err.message}`);
      await ctx.answerCbQuery("❌ Failed to prepare repository.");
      await ctx.reply(`❌ Error:\n${err.message}`);
    }
  }

  private escapeMarkdownV2(text: string): string {
    return text.replace(/[_*[\]()~`>#+\-=|{}.!\\]/g, "\\$&");
  }

  private parseMetadata(
    result: string,
  ): { branch: string; commit: string; mrTitle: string } | null {
    const match = result.match(
      /---METADATA---\s*([\s\S]*?)\s*---END METADATA---/,
    );
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[1]);
      if (parsed.branch && parsed.commit && parsed.mr_title) {
        return {
          branch: parsed.branch,
          commit: parsed.commit,
          mrTitle: parsed.mr_title,
        };
      }
    } catch {}
    return null;
  }

  private stripMetadata(result: string): string {
    return result
      .replace(/\s*---METADATA---[\s\S]*?---END METADATA---\s*/g, "")
      .trim();
  }

  async handleSetPath(ctx: BotContext, projectPath: string): Promise<void> {
    const fs = await import("fs/promises");
    try {
      await fs.access(projectPath);
    } catch {
      await ctx.reply(`❌ Path does not exist: \`${projectPath}\``, {
        parse_mode: "Markdown",
      });
      return;
    }

    ctx.session.projectPath = projectPath;
    ctx.session.activeRepo = undefined;
    await ctx.reply(
      `✅ Project path set: \`${projectPath}\`\n\nUse /task <description> to run a task.`,
      { parse_mode: "Markdown" },
    );
  }

  async handleStatus(ctx: BotContext): Promise<void> {
    const { activeRepo, projectPath } = ctx.session;
    const isRunning = this.repoService.isRunning();
    const runningLine = isRunning
      ? '\n\n⚙️ Đang chạy task\\. Dùng /cancel để hủy\\.'
      : '';

    if (activeRepo) {
      await ctx.reply(
        `📊 *Project đang active:*\n\n` +
          `📁 Repo: \`${activeRepo.path_with_namespace}\`\n` +
          `🌿 Branch mặc định: \`${activeRepo.default_branch ?? 'main'}\`` +
          runningLine,
        { parse_mode: 'MarkdownV2' },
      );
    } else if (projectPath) {
      await ctx.reply(
        `📊 *Project đang active:*\n\n` +
          `📂 Local path: \`${projectPath}\`` +
          runningLine,
        { parse_mode: 'MarkdownV2' },
      );
    } else {
      await ctx.reply(
        '⚠️ Chưa chọn project nào\\.\n\nDùng /search để tìm repo GitLab hoặc /path để đặt thư mục local\\.',
        { parse_mode: 'MarkdownV2' },
      );
    }
  }

  async handleCancel(ctx: BotContext): Promise<void> {
    const cancelled = this.repoService.cancelTask();
    if (cancelled) {
      await ctx.reply('🛑 Đã hủy task đang chạy.');
    } else {
      await ctx.reply('ℹ️ Không có task nào đang chạy.');
    }
  }

  async handleTask(ctx: BotContext, task: string): Promise<void> {
    const { activeRepo: repo, projectPath } = ctx.session;

    if (!repo && !projectPath) {
      await ctx.reply(
        "⚠️ No project set. Use /search <keyword> to find a GitLab repo, or /path <dir> to set a local project.",
      );
      return;
    }

    const workspacePath =
      projectPath ?? this.workspaceService.getWorkspacePath(repo!);
    const projectLabel = repo?.name ?? projectPath!;
    this.logger.log(`Task on "${projectLabel}" at ${workspacePath}`);

    await ctx.reply(`🧠 Claude is processing on *${projectLabel}*...`, {
      parse_mode: "Markdown",
    });

    const prompt = [
      "You are a senior NestJS architect.",
      "Only modify files inside src.",
      "Do not touch package.json.",
      "Follow clean architecture.",
      `Task:\n${task}`,
      "",
      "After completing the task, append the following block at the very end of your response:",
      "---METADATA---",
      "{",
      '  "branch": "feat/short-kebab-case-name",',
      '  "commit": "type: concise commit message",',
      '  "mr_title": "Short MR title describing the change"',
      "}",
      "---END METADATA---",
      "The branch, commit, and mr_title must reflect what you actually changed, not the user input verbatim.",
    ].join("\n");

    const tempSlug = `bot-${Date.now()}`;

    try {
      // Local path mode
      if (projectPath) {
        const isGit = await this.repoService.isGitRepo(workspacePath);

        if (isGit) {
          await this.repoService.gitCheckoutBranch(workspacePath, tempSlug);
        }

        const result = await this.repoService.runClaude(prompt, workspacePath);
        const summary = this.stripMetadata(result);

        if (isGit) {
          const changed = await this.repoService.hasChanges(workspacePath);
          if (!changed) {
            await ctx.reply(
              `ℹ️ Claude ran but made no file changes.\n\n${summary.slice(0, 2000)}`,
            );
            return;
          }

          const meta = this.parseMetadata(result);
          const branch = meta?.branch ?? tempSlug;
          const commitMsg = meta?.commit ?? `bot: ${task}`;

          if (branch !== tempSlug) {
            await this.repoService.gitRenameBranch(
              workspacePath,
              tempSlug,
              branch,
            );
          }

          await this.repoService.gitCommitAll(workspacePath, commitMsg);
          await ctx.reply(
            `✅ Done\\. Changes committed locally on branch \`${branch}\`\\.\n\n${this.escapeMarkdownV2(summary.slice(0, 2000))}`,
            { parse_mode: "MarkdownV2" },
          );
        } else {
          await ctx.reply(
            `✅ Done \\(no git\\)\\.\n\n${this.escapeMarkdownV2(summary.slice(0, 2000))}`,
            { parse_mode: "MarkdownV2" },
          );
        }
        return;
      }

      // GitLab repo mode
      await this.repoService.gitCheckoutBranch(workspacePath, tempSlug);

      const result = await this.repoService.runClaude(prompt, workspacePath);

      const changed = await this.repoService.hasChanges(workspacePath);
      if (!changed) {
        await ctx.reply(
          `ℹ️ Claude ran but made no file changes.\n\n${this.stripMetadata(result).slice(0, 2000)}`,
        );
        return;
      }

      const meta = this.parseMetadata(result);
      const branch = meta?.branch ?? tempSlug;
      const commitMsg = meta?.commit ?? `bot: ${task}`;
      const mrTitle = meta?.mrTitle ?? `bot: ${task}`;
      const summary = this.stripMetadata(result);

      if (branch !== tempSlug) {
        await this.repoService.gitRenameBranch(workspacePath, tempSlug, branch);
      }

      await this.repoService.gitCommitAll(workspacePath, commitMsg);

      const targetBranch = repo!.default_branch ?? "main";
      await this.repoService.gitPush(workspacePath, branch);

      const mr = await this.gitLabService.createMergeRequest(
        repo!.id,
        branch,
        targetBranch,
        mrTitle,
      );

      const escapedResult = this.escapeMarkdownV2(summary.slice(0, 2000));
      await ctx.reply(
        `✅ Done\\. MR created: [\\!${mr.iid}](${mr.web_url})\n\n${escapedResult}`,
        { parse_mode: "MarkdownV2" },
      );
    } catch (err: any) {
      this.logger.error(`Task failed: ${err.message}`);
      await ctx.reply(`❌ Error:\n${err.message}`);
    }
  }
}
