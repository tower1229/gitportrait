import { signIn } from "@/hooks/use-auth";
import toast from "react-hot-toast";
import i18n from "./i18n";

export async function githubLogin(callbackURL: string) {
  try {
    const result = await signIn.social({ provider: "github", callbackURL });
    if (result.error) throw result.error;
  } catch {
    toast.error(i18n.t("cinema.loginFailed"));
  }
}
