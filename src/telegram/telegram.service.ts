import { Injectable, Logger } from '@nestjs/common';
import { GitLabService } from '../gitlab/gitlab.service';
import { WorkspaceService } from '../workspace/workspace.service';
import { RepoService } from '../repo/repo.service';
import { BotContext } from '../session/bot.context';

@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  constructor(
    private readonly gitLabService: GitLabService,
    private readonly workspaceService: WorkspaceService,
    private readonly repoService: RepoService,
  ) {}

  async handleSearch(ctx: BotContext, keyword: string): Promise<void> {
    await ctx.reply('🔍 Searching GitLab repositories...');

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

      await ctx.reply('📋 Select a repository:', { reply_markup: keyboard });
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
        await ctx.editMessageText(msg, { parse_mode: 'Markdown' });
      } catch {
        await ctx.reply(msg, { parse_mode: 'Markdown' });
      }
    } catch (err: any) {
      this.logger.error(`Repo select failed: ${err.message}`);
      await ctx.answerCbQuery('❌ Failed to prepare repository.');
      await ctx.reply(`❌ Error:\n${err.message}`);
    }
  }

  async handleTask(ctx: BotContext, task: string): Promise<void> {
    const repo = ctx.session.activeRepo;

    if (!repo) {
      await ctx.reply('⚠️ No repository selected. Use /search <keyword> to find one.');
      return;
    }

    const workspacePath = this.workspaceService.getWorkspacePath(repo);
    this.logger.log(`Task on "${repo.name}" at ${workspacePath}`);

    const slug = task.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/-$/, '');
    const branch = `bot/${slug}-${Date.now()}`;
    const targetBranch = repo.default_branch ?? 'main';

    await ctx.reply(
      `🧠 Claude is processing on *${repo.name}*...`,
      { parse_mode: 'Markdown' },
    );

    const prompt = [
      'You are a senior NestJS architect.',
      'Only modify files inside src.',
      'Do not touch package.json.',
      'Follow clean architecture.',
      `Task:\n${task}`,
    ].join('\n');

    try {
      await this.repoService.gitCheckoutBranch(workspacePath, branch);

      const result = await this.repoService.runClaude(prompt, workspacePath);

      const changed = await this.repoService.hasChanges(workspacePath);
      if (!changed) {
        await ctx.reply(`ℹ️ Claude ran but made no file changes.\n\n${result.slice(0, 2000)}`);
        return;
      }

      await this.repoService.gitCommitAll(workspacePath, `bot: ${task}`);
      await this.repoService.gitPush(workspacePath, branch);

      const mr = await this.gitLabService.createMergeRequest(
        repo.id,
        branch,
        targetBranch,
        `bot: ${task}`,
      );

      await ctx.reply(
        `✅ Done\\. MR created: [!${mr.iid}](${mr.web_url})\n\n${result.slice(0, 2000)}`,
        { parse_mode: 'MarkdownV2' },
      );
    } catch (err: any) {
      this.logger.error(`Task failed: ${err.message}`);
      await ctx.reply(`❌ Error:\n${err.message}`);
    }
  }
}
