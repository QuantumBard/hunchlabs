import type { CreateProjectInput, ErrorEnvelope, ProjectDto } from '@hunchlabs/contracts';

export interface ApiClientOptions {
  baseUrl: string;
  getAccessToken?: () => Promise<string | null> | string | null;
  organisationId?: string;
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly envelope: ErrorEnvelope,
  ) {
    super(envelope.error.message);
    this.name = 'ApiClientError';
  }
}

export class HunchLabsApiClient {
  constructor(private readonly options: ApiClientOptions) {}

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.options.getAccessToken?.();
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (this.options.organisationId) {
      headers.set('X-Organisation-Id', this.options.organisationId);
    }

    const response = await fetch(`${this.options.baseUrl}/v1${path}`, {
      ...init,
      headers,
    });

    if (!response.ok) {
      const errorEnvelope = (await response.json()) as ErrorEnvelope;
      throw new ApiClientError(response.status, errorEnvelope);
    }

    return (await response.json()) as T;
  }

  async listProjects(): Promise<{ data: ProjectDto[]; requestId: string }> {
    return this.request('/projects', { method: 'GET' });
  }

  async createProject(input: CreateProjectInput): Promise<{ data: ProjectDto; requestId: string }> {
    return this.request('/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }
}
