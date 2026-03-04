import { Context } from 'telegraf';
import { GitLabProject } from '../gitlab/gitlab.service';

export interface SessionData {
  activeRepo?: GitLabProject;
}

export type BotContext = Context & { session: SessionData };
