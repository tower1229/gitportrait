import { beforeEach, describe, expect, it, vi } from "vitest";

const { signInSocialMock, linkSocialMock, toastErrorMock } = vi.hoisted(() => ({
  signInSocialMock: vi.fn(),
  linkSocialMock: vi.fn(),
  toastErrorMock: vi.fn(),
}));

vi.mock("@/hooks/use-auth", () => ({
  signIn: {
    social: signInSocialMock,
  },
  linkSocial: linkSocialMock,
}));

vi.mock("react-hot-toast", () => ({
  default: {
    error: toastErrorMock,
  },
}));

import {
  githubAuthorizePrivateRepos,
  githubLogin,
} from "@/lib/github-login";

beforeEach(() => {
  signInSocialMock.mockReset();
  linkSocialMock.mockReset();
  toastErrorMock.mockReset();
});

describe("githubLogin", () => {
  it("calls signIn.social with github provider and callbackURL without repo scope", async () => {
    signInSocialMock.mockResolvedValue({ data: { redirect: true }, error: null });

    await githubLogin("/u/octocat");

    expect(signInSocialMock).toHaveBeenCalledTimes(1);
    expect(signInSocialMock).toHaveBeenCalledWith({
      provider: "github",
      callbackURL: "/u/octocat",
    });
    expect(signInSocialMock.mock.calls[0][0]).not.toHaveProperty("scopes");
    expect(linkSocialMock).not.toHaveBeenCalled();
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it("reserves the homepage welcome for registrations without changing normal sign-in", async () => {
    signInSocialMock.mockResolvedValue({ error: null });
    await githubLogin("/");
    expect(signInSocialMock).toHaveBeenCalledWith({
      provider: "github", callbackURL: "/", newUserCallbackURL: "/?welcome=1",
    });
  });

  it("shows login failure toast when signIn.social returns an error payload", async () => {
    signInSocialMock.mockResolvedValue({
      data: null,
      error: { message: "OAuth denied" },
    });

    await githubLogin("/u/octocat");

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith("GitHub 登录失败，请重试。");
  });

  it("shows login failure toast when signIn.social rejects", async () => {
    signInSocialMock.mockRejectedValue(new Error("Network error"));

    await expect(githubLogin("/u/octocat")).resolves.toBeUndefined();

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith("GitHub 登录失败，请重试。");
  });
});

describe("githubAuthorizePrivateRepos", () => {
  it("calls linkSocial with github provider, repo scope and callbackURL", async () => {
    linkSocialMock.mockResolvedValue({ data: { url: "https://github.com/...", redirect: true }, error: null });

    await githubAuthorizePrivateRepos("/u/octocat?refresh=1");

    expect(linkSocialMock).toHaveBeenCalledTimes(1);
    expect(linkSocialMock).toHaveBeenCalledWith({
      provider: "github",
      scopes: ["repo"],
      callbackURL: "/u/octocat?refresh=1",
    });
    expect(signInSocialMock).not.toHaveBeenCalled();
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: 403, code: "INVALID_ORIGIN" }, "当前访问地址不支持 GitHub 授权"],
    [{ status: 401, code: "UNAUTHORIZED" }, "登录已失效"],
  ] as const)("explains how to recover from %o", async (error, message) => {
    linkSocialMock.mockResolvedValue({ data: null, error });
    await githubAuthorizePrivateRepos("/");
    expect(toastErrorMock).toHaveBeenCalledWith(expect.stringContaining(message));
    expect(signInSocialMock).not.toHaveBeenCalled();
  });

  it("reports a missing redirect instead of leaving the user waiting", async () => {
    linkSocialMock.mockResolvedValue({ data: { redirect: false, url: "" }, error: null });
    await githubAuthorizePrivateRepos("/");
    expect(toastErrorMock).toHaveBeenCalledWith("GitHub 授权失败，请重试。");
  });

  it("shows authorization failure toast when linkSocial returns an error payload", async () => {
    linkSocialMock.mockResolvedValue({
      data: null,
      error: { message: "Forbidden" },
    });

    await githubAuthorizePrivateRepos("/u/octocat");

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith("GitHub 授权失败，请重试。");
  });

  it("shows authorization failure toast when linkSocial rejects", async () => {
    linkSocialMock.mockRejectedValue(new Error("Timeout"));

    await expect(githubAuthorizePrivateRepos("/u/octocat")).resolves.toBeUndefined();

    expect(toastErrorMock).toHaveBeenCalledTimes(1);
    expect(toastErrorMock).toHaveBeenCalledWith("GitHub 授权失败，请重试。");
  });
});
