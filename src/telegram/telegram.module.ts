import { Module } from '@nestjs/common';
import { TelegrafModule } from 'nestjs-telegraf';
import { session } from 'telegraf';
import { GitLabModule } from '../gitlab/gitlab.module';
import { RepoModule } from '../repo/repo.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { BotContext, SessionData } from '../session/bot.context';
import { requireProjectMiddleware } from './middleware/require-project.middleware';
import { TelegramService } from './telegram.service';
import { TelegramUpdate } from './telegram.update';

@Module({
  imports: [
    TelegrafModule.forRootAsync({
      useFactory: () => ({
        token: process.env.BOT_TOKEN!,
        middlewares: [
          session<SessionData, BotContext>({ defaultSession: () => ({}) }),
          requireProjectMiddleware,
        ],
      }),
    }),
    RepoModule,
    GitLabModule,
    WorkspaceModule,
  ],
  providers: [TelegramUpdate, TelegramService],
})
export class TelegramModule {}
