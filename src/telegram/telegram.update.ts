import { Action, Command, Ctx, Start, Update } from 'nestjs-telegraf';
import { BotContext } from '../session/bot.context';
import { TelegramService } from './telegram.service';

@Update()
export class TelegramUpdate {
  constructor(private readonly telegramService: TelegramService) {}

  @Start()
  async onStart(@Ctx() ctx: BotContext): Promise<void> {
    await ctx.reply(
      '👋 Welcome!\n\nUse /search <keyword> to find a GitLab repository, then /task <description> to run a task.',
    );
  }

  @Command('search')
  async onSearch(@Ctx() ctx: BotContext): Promise<void> {
    const text = (ctx.message as any)?.text ?? '';
    const keyword = text.replace(/^\/search\s*/i, '').trim();

    if (!keyword) {
      await ctx.reply('Usage: /search <repo name or keyword>');
      return;
    }

    await this.telegramService.handleSearch(ctx, keyword);
  }

  @Command('path')
  async onPath(@Ctx() ctx: BotContext): Promise<void> {
    const text = (ctx.message as any)?.text ?? '';
    const path = text.replace(/^\/path\s*/i, '').trim();

    if (!path) {
      await ctx.reply('Usage: /path <absolute path to project>');
      return;
    }

    await this.telegramService.handleSetPath(ctx, path);
  }

  @Command('task')
  async onTask(@Ctx() ctx: BotContext): Promise<void> {
    const text = (ctx.message as any)?.text ?? '';
    const task = text.replace(/^\/task\s*/i, '').trim();

    if (!task) {
      await ctx.reply('Usage: /task <description>');
      return;
    }

    await this.telegramService.handleTask(ctx, task);
  }

  @Action(/^select_repo:(\d+)$/)
  async onSelectRepo(@Ctx() ctx: BotContext): Promise<void> {
    const cbData = (ctx.callbackQuery as any)?.data ?? '';
    const match = cbData.match(/^select_repo:(\d+)$/);
    const projectId = parseInt(match?.[1] ?? '0', 10);

    if (!projectId) {
      await ctx.answerCbQuery('❌ Invalid repository ID.');
      return;
    }

    await this.telegramService.handleRepoSelect(ctx, projectId);
  }
}
