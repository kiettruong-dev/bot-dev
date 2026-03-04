import { Action, Command, Ctx, Start, Update } from "nestjs-telegraf";
import { BotContext } from "../session/bot.context";
import { TelegramService } from "./telegram.service";

@Update()
export class TelegramUpdate {
  constructor(private readonly telegramService: TelegramService) {}

  @Start()
  async onStart(@Ctx() ctx: BotContext): Promise<void> {
    await ctx.reply(
      "👋 Welcome!\n\nUse /search <keyword> to find a GitLab repository, then /task <description> to run a task.\n\nType /help to see all available commands.",
    );
  }

  @Command("help")
  async onHelp(@Ctx() ctx: BotContext): Promise<void> {
    await ctx.reply(
      `📖 *Hướng dẫn sử dụng Bot Backend*\n\n` +
        `*Các lệnh có sẵn:*\n\n` +
        `🔍 /search \\<keyword\\>\n` +
        `Tìm kiếm repository GitLab theo tên hoặc từ khóa\\.\n` +
        `_Ví dụ: /search my\\-project_\n\n` +
        `📁 /path \\<absolute path\\>\n` +
        `Đặt đường dẫn thư mục dự án local \\(không cần GitLab\\)\\.\n` +
        `_Ví dụ: /path /home/user/my\\-project_\n\n` +
        `🤖 /task \\<description\\>\n` +
        `Chạy task với Claude AI trên dự án đang chọn\\.\n` +
        `Bot sẽ tự tạo branch, commit và merge request \\(nếu dùng GitLab\\)\\.\n` +
        `_Ví dụ: /task thêm endpoint GET /users_\n\n` +
        `📊 /status\n` +
        `Xem project đang active và trạng thái task\\.\n\n` +
        `🛑 /cancel\n` +
        `Hủy task Claude AI đang chạy\\.\n\n` +
        `*Quy trình sử dụng:*\n` +
        `1\\. /search để tìm và chọn repo _hoặc_ /path để chỉ định thư mục local\n` +
        `2\\. /task để giao việc cho Claude AI\n` +
        `3\\. /status để kiểm tra tiến trình, /cancel để hủy nếu cần\n` +
        `4\\. Bot tự động tạo branch, commit và MR trên GitLab`,
      { parse_mode: "MarkdownV2" },
    );
  }

  @Command("search")
  async onSearch(@Ctx() ctx: BotContext): Promise<void> {
    const text = (ctx.message as any)?.text ?? "";
    const keyword = text.replace(/^\/search\s*/i, "").trim();

    if (!keyword) {
      await ctx.reply("Usage: /search <repo name or keyword>");
      return;
    }

    await this.telegramService.handleSearch(ctx, keyword);
  }

  @Command("path")
  async onPath(@Ctx() ctx: BotContext): Promise<void> {
    const text = (ctx.message as any)?.text ?? "";
    const path = text.replace(/^\/path\s*/i, "").trim();

    if (!path) {
      await ctx.reply("Usage: /path <absolute path to project>");
      return;
    }

    await this.telegramService.handleSetPath(ctx, path);
  }

  @Command("status")
  async onStatus(@Ctx() ctx: BotContext): Promise<void> {
    await this.telegramService.handleStatus(ctx);
  }

  @Command("cancel")
  async onCancel(@Ctx() ctx: BotContext): Promise<void> {
    await this.telegramService.handleCancel(ctx);
  }

  @Command("task")
  async onTask(@Ctx() ctx: BotContext): Promise<void> {
    const text = (ctx.message as any)?.text ?? "";
    const task = text.replace(/^\/task\s*/i, "").trim();

    if (!task) {
      await ctx.reply("Usage: /task <description>");
      return;
    }

    await this.telegramService.handleTask(ctx, task);
  }

  @Action(/^select_repo:(\d+)$/)
  async onSelectRepo(@Ctx() ctx: BotContext): Promise<void> {
    const cbData = (ctx.callbackQuery as any)?.data ?? "";
    const match = cbData.match(/^select_repo:(\d+)$/);
    const projectId = parseInt(match?.[1] ?? "0", 10);

    if (!projectId) {
      await ctx.answerCbQuery("❌ Invalid repository ID.");
      return;
    }

    await this.telegramService.handleRepoSelect(ctx, projectId);
  }
}
