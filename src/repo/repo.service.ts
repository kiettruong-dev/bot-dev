import { Injectable, Logger } from '@nestjs/common';
import { exec, spawn } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

const CLAUDE_PATH =
  process.env.CLAUDE_PATH ?? '/Users/truongkiet/.local/bin/claude';
const TIMEOUT_MS = 10 * 60 * 1000;

@Injectable()
export class RepoService {
  private readonly logger = new Logger(RepoService.name);
  private runningProcess: ReturnType<typeof spawn> | null = null;

  cancelTask(): boolean {
    if (!this.runningProcess) return false;
    this.runningProcess.kill('SIGKILL');
    this.runningProcess = null;
    return true;
  }

  isRunning(): boolean {
    return this.runningProcess !== null;
  }

  runClaude(prompt: string, projectPath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn(
        CLAUDE_PATH,
        [
          '-p',
          '--dangerously-skip-permissions',
          '--verbose',
          '--output-format',
          'stream-json',
          prompt,
        ],
        {
          cwd: projectPath,
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: {
            ...process.env,
            FORCE_COLOR: '0',
            TERM: 'dumb',
            CLAUDE_CODE_INTERACTIVE: '0',
          },
        },
      );

      this.runningProcess = child;

      const timeout = setTimeout(() => {
        child.kill('SIGKILL');
        this.runningProcess = null;
        reject(new Error('Timeout: Claude did not respond within 10 minutes'));
      }, TIMEOUT_MS);

      let lineBuffer = '';
      let finalResult = '';
      let errorOutput = '';

      child.stdout.on('data', (data: Buffer) => {
        lineBuffer += data.toString();
        const lines = lineBuffer.split('\n');
        lineBuffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const event = JSON.parse(trimmed);
            this.logClaudeEvent(event);
            if (event.type === 'result' && event.result) {
              finalResult = event.result;
            }
          } catch {
            this.logger.debug(trimmed.slice(0, 200));
          }
        }
      });

      child.stderr.on('data', (data: Buffer) => {
        errorOutput += data.toString();
      });

      child.on('close', (code: number | null) => {
        clearTimeout(timeout);
        this.runningProcess = null;

        if (lineBuffer.trim()) {
          try {
            const event = JSON.parse(lineBuffer.trim());
            if (event.type === 'result' && event.result) {
              finalResult = event.result;
            }
          } catch {}
        }

        if (code !== 0) {
          reject(new Error(errorOutput || `Claude exited with code ${code}`));
        } else {
          resolve(finalResult.trim());
        }
      });
    });
  }

  async isGitRepo(projectPath: string): Promise<boolean> {
    try {
      await execAsync('git rev-parse --git-dir', { cwd: projectPath });
      return true;
    } catch {
      return false;
    }
  }

  async hasChanges(projectPath: string): Promise<boolean> {
    const { stdout } = await execAsync('git status --porcelain', { cwd: projectPath });
    return stdout.trim().length > 0;
  }

  async gitCheckoutBranch(projectPath: string, branchName: string): Promise<void> {
    await execAsync(`git checkout -b "${branchName}"`, { cwd: projectPath });
  }

  async gitCommitAll(projectPath: string, message: string): Promise<void> {
    await execAsync(`git add . && git commit -m "${message}"`, { cwd: projectPath });
  }

  async gitRenameBranch(projectPath: string, oldName: string, newName: string): Promise<void> {
    await execAsync(`git branch -m "${oldName}" "${newName}"`, { cwd: projectPath });
  }

  async gitPush(projectPath: string, branchName: string): Promise<void> {
    await execAsync(`git push -u origin "${branchName}"`, { cwd: projectPath });
  }

  gitCommit(projectPath: string, message: string): Promise<void> {
    return new Promise((resolve, reject) => {
      exec(
        `git add . && git commit -m "${message}"`,
        { cwd: projectPath },
        (err) => {
          if (err) reject(err);
          else resolve();
        },
      );
    });
  }

  private logClaudeEvent(event: any): void {
    if (event.type === 'system' && event.subtype === 'init') {
      this.logger.log(`Claude started — model: ${event.model}`);
    } else if (event.type === 'result') {
      const cost = event.total_cost_usd?.toFixed(4) ?? '?';
      this.logger.log(`Claude done — cost: $${cost}`);
    }
  }
}
