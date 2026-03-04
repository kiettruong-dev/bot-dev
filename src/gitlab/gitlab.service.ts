import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';

export interface GitLabProject {
  id: number;
  name: string;
  path: string;
  path_with_namespace: string;
  http_url_to_repo: string;
  ssh_url_to_repo: string;
  default_branch: string;
  namespace: {
    name: string;
    path: string;
  };
}

@Injectable()
export class GitLabService {
  private readonly logger = new Logger(GitLabService.name);

  private get baseUrl(): string {
    return process.env.GITLAB_URL ?? 'https://gitlab.com';
  }

  private get token(): string {
    return process.env.GITLAB_TOKEN ?? '';
  }

  private get headers() {
    return { 'PRIVATE-TOKEN': this.token };
  }

  async searchProjects(keyword: string): Promise<GitLabProject[]> {
    const { data } = await axios.get<GitLabProject[]>(
      `${this.baseUrl}/api/v4/projects`,
      {
        headers: this.headers,
        params: {
          search: keyword,
          membership: true,
          per_page: 10,
          order_by: 'last_activity_at',
          sort: 'desc',
        },
      },
    );
    return data;
  }

  async getProject(projectId: number): Promise<GitLabProject> {
    const { data } = await axios.get<GitLabProject>(
      `${this.baseUrl}/api/v4/projects/${projectId}`,
      { headers: this.headers },
    );
    return data;
  }

  async getBranches(projectId: number): Promise<string[]> {
    const { data } = await axios.get<{ name: string }[]>(
      `${this.baseUrl}/api/v4/projects/${projectId}/repository/branches`,
      { headers: this.headers },
    );
    return data.map((b) => b.name);
  }

  async createMergeRequest(
    projectId: number,
    sourceBranch: string,
    targetBranch: string,
    title: string,
  ): Promise<{ iid: number; web_url: string }> {
    const { data } = await axios.post(
      `${this.baseUrl}/api/v4/projects/${projectId}/merge_requests`,
      { source_branch: sourceBranch, target_branch: targetBranch, title },
      { headers: this.headers },
    );
    return { iid: data.iid, web_url: data.web_url };
  }
}
