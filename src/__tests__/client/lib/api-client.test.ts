import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiGet, apiPost, apiPut } from "@/lib/api-client";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiGet", () => {
  it("unwraps { success: true, data } responses and forwards credentials and signal", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { login: "octocat" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    const result = await apiGet<{ login: string }>("/api/me", { signal: controller.signal });

    expect(result).toEqual({ login: "octocat" });
    expect(fetchMock).toHaveBeenCalledWith("/api/me", {
      credentials: "include",
      signal: controller.signal,
    });
  });

  it("returns raw JSON objects directly when no data envelope is present", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status: "ok", count: 3 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
    );

    const result = await apiGet<{ status: string; count: number }>("/api/health");
    expect(result).toEqual({ status: "ok", count: 3 });
  });

  it("returns an empty object when the response body is empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("", { status: 200 }))
    );

    const result = await apiGet<Record<string, never>>("/api/empty");
    expect(result).toEqual({});
  });
});

describe("apiPost and apiPut", () => {
  it("serializes JSON bodies for apiPost and apiPut with include credentials", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { created: true } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { updated: true } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const postResult = await apiPost<{ created: boolean }>("/api/items", { name: "poster" });
    const putResult = await apiPut<{ updated: boolean }>("/api/items/1", { name: "poster-v2" });

    expect(postResult).toEqual({ created: true });
    expect(putResult).toEqual({ updated: true });
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/items", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "poster" }),
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/items/1", {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "poster-v2" }),
    });
  });

  it("serializes falsy body values such as false instead of dropping them", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await apiPost("/api/toggle", false);
    await apiPut("/api/toggle", false);
    await apiPost("/api/no-body");

    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/toggle", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "false",
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/toggle", {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "false",
    });
    expect(fetchMock).toHaveBeenNthCalledWith(3, "/api/no-body", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: undefined,
    });
  });
});

describe("error handling", () => {
  it("extracts error and message fields from HTTP 401 and 500 JSON responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ error: "未登录", message: "ignored", code: "UNAUTHORIZED" }),
            { status: 401, headers: { "Content-Type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ message: "上游服务不可用", code: "UPSTREAM_FAIL" }),
            { status: 500, headers: { "Content-Type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({}), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          })
        )
    );

    const err401 = await apiGet("/api/protected").catch((err: unknown) => err);
    expect(err401).toBeInstanceOf(ApiError);
    expect(err401).toMatchObject({
      name: "ApiError",
      message: "未登录",
      status: 401,
      code: "UNAUTHORIZED",
      privateAccessStatus: undefined,
    });

    const err500 = await apiPost("/api/generate", {}).catch((err: unknown) => err);
    expect(err500).toBeInstanceOf(ApiError);
    expect(err500).toMatchObject({
      message: "上游服务不可用",
      status: 500,
      code: "UPSTREAM_FAIL",
    });

    const errEmptyJson = await apiPut("/api/generate", {}).catch((err: unknown) => err);
    expect(errEmptyJson).toBeInstanceOf(ApiError);
    expect(errEmptyJson).toMatchObject({
      message: "发生未知错误",
      status: 500,
    });
  });

  it('sets privateAccessStatus to "needs_reauth" automatically when code is "needs_reauth"', async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: "请重新授权私有仓库权限", code: "needs_reauth" }),
          { status: 401, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const error = await apiGet("/api/private").catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: "请重新授权私有仓库权限",
      status: 401,
      code: "needs_reauth",
      privateAccessStatus: "needs_reauth",
    });
  });

  it("throws ApiError when payload has success: false even on HTTP 200", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: false,
            error: "配额不足",
            code: "QUOTA_EXCEEDED",
            privateAccessStatus: "disabled",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const error = await apiPost("/api/portrait", { id: 1 }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: "配额不足",
      status: 200,
      code: "QUOTA_EXCEEDED",
      privateAccessStatus: "disabled",
    });
  });

  it("uses fallback status message when error response body is not valid JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<html>502 Bad Gateway</html>", {
          status: 502,
          headers: { "Content-Type": "text/html" },
        })
      )
    );

    const error = await apiGet("/api/broken").catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      message: "请求失败（状态码 502）",
      status: 502,
      code: undefined,
    });
  });
});
