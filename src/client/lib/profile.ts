import type { PosterAvatarMode, PosterBackgroundMode } from "@/shared/poster";
import type {
  PosterPreference,
  PrideMetricKey,
  ProfileView,
  SoulPortraitResult,
} from "@/shared/types/profile";
import { ApiError } from "./api-client";

export const MAX_ARCHIVE_REPOS = 6;

export function selectedRepos(profile: ProfileView) {
  const all = [...profile.pinnedRepos, ...profile.flagshipRepos];
  return all.filter(
    (repo, i) => all.findIndex((r) => r.url === repo.url) === i
  );
}

export function pairedArchiveRepos(profile: ProfileView) {
  const featured = selectedRepos(profile).slice(0, MAX_ARCHIVE_REPOS);
  const recent = profile.recentRepos.slice(0, MAX_ARCHIVE_REPOS);
  if (featured.length > 0 && recent.length > 0) {
    const count = Math.min(featured.length, recent.length);
    return {
      featured: featured.slice(0, count),
      recent: recent.slice(0, count),
    };
  }
  return { featured, recent };
}

export const DAILY_CAP_MESSAGE = "今日全站解读名额已满，UTC 0 点恢复。";

export function requestMessage(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "DAILY_CAP_EXHAUSTED":
        return DAILY_CAP_MESSAGE;
      case "IP_DAILY_RATE_LIMITED":
        return "今日解读次数已用完，UTC 0 点恢复。";
      case "SOUL_IN_PROGRESS":
        return "这份解读正在生成，10 秒后再试。";
      case "TURNSTILE_REQUIRED":
        return "验证未通过，请重试。";
    }
    if (error.status === 429) return "请求有些频繁，请稍后再试。";
    if (error.status === 404 || error.status === 400)
      return "没有找到这个 GitHub 用户";
  }
  return fallback;
}

async function request(url: string, options: RequestInit) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      code?: string;
    } | null;
    throw new ApiError(response.statusText, response.status, body?.code);
  }
  return response;
}

export async function fetchProfile(
  login: string,
  signal: AbortSignal
): Promise<ProfileView> {
  const path = `/api/profile/${encodeURIComponent(login)}`;
  const read = () => request(path + "?locale=zh", { signal, credentials: "include" });
  const response = await read();
  const profile = await response.json() as ProfileView;
  if (profile.isOwner && response.headers.get("x-github-token-maintenance") === "required") {
    try {
      const maintenance = await request(path + "/github-token", {
        method: "POST", signal, credentials: "include",
        headers: { "Content-Type": "application/json" }, body: "{}",
      });
      const { reload } = await maintenance.json() as { reload: boolean };
      if (reload && !profile.meta.includesPrivate) return await (await read()).json();
    } catch (error) {
      // A usable public snapshot should survive a temporary refresh failure.
      if (signal.aborted) throw error;
    }
  }
  return profile;
}

export async function savePosterPreference(
  login: string,
  payload: {
    wallpaperId?: string | null;
    metrics?: PrideMetricKey[] | null;
    backgroundMode?: PosterBackgroundMode | null;
    portraitId?: string | null;
    avatarMode?: PosterAvatarMode | null;
  },
): Promise<PosterPreference | null> {
  try {
    const response = await fetch(
      `/api/profile/${encodeURIComponent(login)}/preference`,
      {
        method: "PUT",
        credentials: "include",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { preference?: PosterPreference };
    return data.preference ?? null;
  } catch {
    return null;
  }
}

export type SoulStatus = {
  type: "status";
  phase: "connecting" | "thinking" | "composing";
  elapsedMs: number;
};

type SoulEvent =
  | SoulStatus
  | { type: "done"; result: SoulPortraitResult }
  | { type: "error"; code: string };

export async function streamSoul(
  login: string,
  turnstileToken: string | undefined,
  signal: AbortSignal,
  onStatus: (event: SoulStatus) => void
): Promise<SoulPortraitResult> {
  const response = await request(
    `/api/profile/${encodeURIComponent(login)}/soul/stream`,
    {
      method: "POST",
      signal,
      // The soul cache is public and keyed only by login.
      credentials: "omit",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ locale: "zh", turnstileToken }),
    }
  );
  const reader = response.body?.getReader();
  if (!reader) throw new Error("无法读取灵魂解读数据流");
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = done ? "" : frames.pop()!;
      for (const frame of frames) {
        const data = frame
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (!data) continue;
        const event: SoulEvent = JSON.parse(data);
        if (event.type === "status") onStatus(event);
        if (event.type === "error")
          throw new ApiError("灵魂解读暂时中断", 0, event.code);
        if (
          event.type === "done" &&
          event.result?.tagline &&
          Array.isArray(event.result.traits)
        ) {
          return event.result;
        }
      }
      if (done) throw new Error("灵魂解读不完整");
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}
