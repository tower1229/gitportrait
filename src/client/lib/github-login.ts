import { linkSocial, signIn } from "@/hooks/use-auth";
import toast from "react-hot-toast";

export async function githubLogin(callbackURL: string) {
  try {
    const result = await signIn.social({
      provider: "github",
      callbackURL,
      ...(callbackURL === "/" ? { newUserCallbackURL: "/?welcome=1" } : {}),
    });
    if (result.error) throw result.error;
  } catch {
    toast.error("GitHub 登录失败，请重试。");
  }
}

export async function githubAuthorizePrivateRepos(callbackURL: string) {
  try {
    const result = await linkSocial({
      provider: "github",
      scopes: ["repo"],
      callbackURL,
    });
    if (result.error?.code === "INVALID_ORIGIN") {
      toast.error("当前访问地址不支持 GitHub 授权，请从本站配置的地址打开后重试。");
      return;
    }
    if (result.error?.status === 401) {
      toast.error("登录已失效，请重新登录后再授权。");
      return;
    }
    if (result.error || !result.data?.url || !result.data.redirect) {
      toast.error("GitHub 授权失败，请重试。");
    }
  } catch {
    toast.error("GitHub 授权失败，请重试。");
  }
}
