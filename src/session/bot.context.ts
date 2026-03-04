import { Context } from 'telegraf';
import { GitLabProject } from '../gitlab/gitlab.service';

export interface SessionData {
  activeRepo?: GitLabProject;
  projectPath?: string;
}

export type BotContext = Context & { session: SessionData };
