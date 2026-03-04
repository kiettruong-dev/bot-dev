import { BotContext } from '../../session/bot.context';

const GUARDED_COMMANDS = ['/task'];

export async function requireProjectMiddleware(
  ctx: BotContext,
  next: () => Promise<void>,
): Promise<void> {
  const text: string = (ctx as any).message?.text ?? '';
  const isGuarded = GUARDED_COMMANDS.some((cmd) => text.startsWith(cmd));

  if (isGuarded && !ctx.session?.activeRepo) {
    await ctx.reply('⚠️ No repository selected. Use /search <keyword> to find one first.');
    return;
  }

  return next();
}
