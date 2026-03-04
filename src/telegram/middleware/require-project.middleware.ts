import { BotContext } from '../../session/bot.context';

const GUARDED_COMMANDS = ['/task'];

export async function requireProjectMiddleware(
  ctx: BotContext,
  next: () => Promise<void>,
): Promise<void> {
  const text: string = (ctx as any).message?.text ?? '';
  const isGuarded = GUARDED_COMMANDS.some((cmd) => text.startsWith(cmd));

  if (isGuarded && !ctx.session?.activeRepo && !ctx.session?.projectPath) {
    await ctx.reply('⚠️ No project set. Use /search <keyword> to find a GitLab repo, or /path <dir> to set a local project.');
    return;
  }

  return next();
}
