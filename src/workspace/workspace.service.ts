import { Injectable, Logger } from "@nestjs/common";
import { exec } from "child_process";
import { promisify } from "util";
import * as fs from "fs";
import * as path from "path";
import { GitLabProject } from "../gitlab/gitlab.service";

const execAsync = promisify(exec);
const WORKSPACE_ROOT = path.resolve(process.cwd(), "workspace");

@Injectable()
export class WorkspaceService {
  private readonly logger = new Logger(WorkspaceService.name);

  getWorkspacePath(repo: GitLabProject): string {
    const dirName = repo.path_with_namespace.replace(/\//g, "-");
    return path.join(WORKSPACE_ROOT, dirName);
  }

  async ensureCloned(repo: GitLabProject): Promise<string> {
    const workspacePath = this.getWorkspacePath(repo);
    const gitDir = path.join(workspacePath, ".git");

    if (fs.existsSync(gitDir)) {
      this.logger.log(`Pulling latest: ${repo.path_with_namespace}`);
      await execAsync("git pull", { cwd: workspacePath });
    } else {
      this.logger.log(`Cloning: ${repo.http_url_to_repo}`);
      fs.mkdirSync(workspacePath, { recursive: true });
      const token = process.env.GITLAB_TOKEN ?? "";
      const cloneUrl = repo.http_url_to_repo.replace(
        /^https?:\/\//,
        `https://oauth2:${token}@`,
      );
      await execAsync(`git clone "${cloneUrl}" "${workspacePath}"`);
    }

    return workspacePath;
  }
}
