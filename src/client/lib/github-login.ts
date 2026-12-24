import { linkSocial, signIn } from "@/hooks/use-auth";
import toast from "react-hot-toast";

export async function githubLogin(callbackURL: string) {
  try {
    const result = await signIn.social({
      provider: "github",
      callbackURL,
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
    if (result.error) throw result.error;
  } catch {
    toast.error("GitHub 授权失败，请重试。");
  }
}
