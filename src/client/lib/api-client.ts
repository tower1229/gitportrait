import type { APIResponse, BaseErrorResponse, PrivateAccessStatus } from "@/shared/types/api";

export class ApiError extends Error {
  public privateAccessStatus?: PrivateAccessStatus;

  constructor(
    message: string,
    public status: number,
    public code?: string,
    privateAccessStatus?: PrivateAccessStatus
  ) {
    super(message);
    this.name = "ApiError";
    this.privateAccessStatus = privateAccessStatus;
  }
}

async function parseJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  if (!text) {
    return {} as T;
  }
  return JSON.parse(text) as T;
}

function extractErrorMessage(
  data: BaseErrorResponse | { error?: string; message?: string }
): string {
  if ("error" in data && data.error) return data.error;
  if ("message" in data && data.message) return data.message;
  return "发生未知错误";
}

interface ApiErrorPayload {
  success?: boolean;
  code?: string;
  message?: string;
  error?: string;
  privateAccessStatus?: PrivateAccessStatus;
}

function createApiError(response: Response, data: ApiErrorPayload): ApiError {
  const message = extractErrorMessage(data);
  const privateAccessStatus =
    data.privateAccessStatus ??
    (data.code === "needs_reauth" ? "needs_reauth" : undefined);

  return new ApiError(message, response.status, data.code, privateAccessStatus);
}

async function handleErrorResponse(response: Response): Promise<never> {
  try {
    const errorData = await parseJson<ApiErrorPayload>(response);
    throw createApiError(response, errorData);
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(
      `请求失败（状态码 ${response.status}）`,
      response.status
    );
  }
}

function assertSuccessResponse<T>(
  response: Response,
  data: APIResponse<T>
): T {
  if (typeof data === "object" && data !== null) {
    if ("success" in data && data.success === false) {
      throw createApiError(response, data as ApiErrorPayload);
    }
    if ("data" in data && data.data !== undefined) {
      return data.data as T;
    }
  }
  return data as T;
}

export async function apiGet<T>(
  url: string,
  options?: { signal?: AbortSignal }
): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    signal: options?.signal,
  });

  if (!response.ok) {
    await handleErrorResponse(response);
  }

  const data = await parseJson<APIResponse<T>>(response);
  return assertSuccessResponse(response, data);
}

export async function apiPost<T, B = unknown>(
  url: string,
  body?: B,
  options?: { signal?: AbortSignal }
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    credentials: "include",
    signal: options?.signal,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    await handleErrorResponse(response);
  }

  const data = await parseJson<APIResponse<T>>(response);
  return assertSuccessResponse(response, data);
}

export async function apiPut<T, B = unknown>(
  url: string,
  body?: B,
  options?: Pick<RequestInit, "keepalive" | "signal">
): Promise<T> {
  const response = await fetch(url, {
    method: "PUT",
    keepalive: options?.keepalive,
    signal: options?.signal,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    await handleErrorResponse(response);
  }

  const data = await parseJson<APIResponse<T>>(response);
  return assertSuccessResponse(response, data);
}
