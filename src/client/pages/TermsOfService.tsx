import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-mark";
import { REPO_URL } from "@/components/layout/gallery";
import "../styles/terms.css";

const topics = ["服务条款", "隐私政策", "联系我们"];

export default function TermsOfService() {
  const configured = import.meta.env.VITE_CONTACT_EMAIL?.trim();
  const contactEmail =
    configured && /^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(configured) ? configured : undefined;
  const root = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    const page = root.current;
    if (!page) return;
    const privacy = page.querySelectorAll("section")[1];
    function follow() {
      if (!page) return;
      const atEnd = page.getBoundingClientRect().bottom < window.innerHeight + 22;
      setCurrent(atEnd ? 2 : privacy.getBoundingClientRect().top < 100 ? 1 : 0);
    }
    follow();
    window.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow);
      window.removeEventListener("resize", follow);
    };
  }, []);
  function move(index: number) {
    const node =
      index < 0
        ? root.current?.querySelector("header")
        : root.current?.querySelectorAll("section")[index];
    if (!node) return;
    if (index < 0) window.scrollTo(0, 0);
    else node.scrollIntoView({ block: "start" });
    node.focus({ preventScroll: true });
    setCurrent(Math.max(0, index));
  }

  return (
    <article className="gp-law" ref={root}>
      <header className="gp-law-title" tabIndex={-1}>
        <span>
          <BrandMark size={16} variant="monochrome" optical="small" />
          条款与隐私
        </span>
        <h1>服务条款</h1>
        <time dateTime="2026-12-27">最后更新 · 2026年12月27日</time>
      </header>
      <nav className="gp-law-nav" aria-label="条款目录">
        {topics.map((name, i) => (
          <button
            key={name}
            aria-current={current === i ? "location" : undefined}
            onClick={() => move(i)}
          >
            <span aria-hidden>0{i + 1}</span>
            {name}
          </button>
        ))}
      </nav>
      <div className="gp-law-copy">
        <section aria-label="服务条款" tabIndex={-1}>
          <h2>服务条款</h2>
          <h3>1. 接受条款</h3>
          <p>
            通过访问和使用
            GitPortrait，您接受并同意受本服务条款的约束。如果您不同意这些条款，请不要使用我们的服务。
          </p>
          <h3>2. 服务描述</h3>
          <p>
            GitPortrait 将 GitHub 活动记录转化为可分享的开发者海报，免费提供贡献统计、AI
            角色解读和可选的电影肖像绘制。
          </p>
          <h3>3. 用户账户和责任</h3>
          <p>
            您有责任维护账户凭据的机密性。您同意在创建账户时提供准确信息，并在发现任何未经授权使用时立即通知我们。您对账户下发生的所有活动负责。
          </p>
          <h3>4. 可接受使用</h3>
          <p>
            您同意仅将 GitPortrait 用于合法目的并符合本条款。您不得：(a)
            使用服务违反任何法律法规；(b) 试图未经授权访问我们的系统；(c) 干扰或破坏服务；(d)
            未经许可使用自动化系统访问服务；(e) 分享或分发非法、有害或侵犯他人权利的内容。
          </p>
          <h3>5. 知识产权</h3>
          <p>
            GitPortrait 的所有内容、功能和特性，包括但不限于文本、图形、徽标和软件，均归 GitPortrait
            所有，并受国际版权、商标和其他知识产权法律保护。未经我们书面许可，您不得复制、分发或创建衍生作品。
          </p>
          <h3>6. 服务修改和终止</h3>
          <p>
            我们保留随时修改、暂停或停止服务的任何方面的权利。如果我们认为您的行为违反本条款或对其他用户、我们或第三方有害，我们可以在不事先通知的情况下立即终止或暂停您的账户。
          </p>
        </section>

        <section aria-label="隐私政策" tabIndex={-1}>
          <h2>隐私政策</h2>
          <h3>1. 我们收集的数据</h3>
          <p>
            当您使用 GitHub OAuth 登录时，我们会收集您的 GitHub
            个人资料信息，包括用户名、电子邮件、头像和仓库数据。我们还会收集使用数据，例如您使用的功能和访问服务的时间。
          </p>
          <h3>2. 数据存储</h3>
          <p>
            账号数据和剧照信息存放在 Cloudflare D1，剧照原图存放在 Cloudflare
            R2。生成剧照后，浏览器会在本机定位画中人物的脸部，向本站提交用于海报排版的矩形坐标。若结果未保存，您下次登录查看自己的海报时，浏览器最多自动补检一次。访客无需加载定位模型。此步骤不上传人脸关键点或识别人物身份。
          </p>
          <p>
            生成年度回顾时，本站将 GitHub 公开可见的用户名、注册日期、每日贡献数、公开评审统计和入选的公开仓库信息保存为当季快照，存放在
            Cloudflare R2。年度回顾不使用您授予本站的私有仓库权限。为限制重复查询，本站在 D1 中按小时保存 IP 地址摘要和查询次数，每日清理过期计数。
          </p>
          <p>
            连续贡献主题还可能从您拥有的公开非复刻仓库中，按最近推送时间选择至多 3 个，抽取您最多 180 次公开提交，按 Git 作者记录的时间统计夜间活动。
            年度快照只保留样本量、夜间提交次数和夜晚数，不保留这些提交的编号、具体时刻或时区。
          </p>
          <h3>3. 我们如何使用您的数据</h3>
          <p>
            我们使用您的 GitHub 数据来：(a) 基于公开 GitHub
            档案及您主动授权的可选私有仓库统计，生成个性化的开发者海报与数据可视化；(b) 执行 AI
            角色解读，提供关于您开发活动与代码特质的洞察；(c) 为登录用户本人提供可选的免费 AI
            电影肖像绘制；(d) 改进我们的服务与用户体验。
          </p>
          <h3>4. 数据分享</h3>
          <p>
            任何人都可以查看您的公开 GitHub
            档案、已完成的公开剧照及其排版坐标。分享链接还会保留您选择的背景和指标。私有仓库统计仅在您登录本人账户时可见。我们不会将您的个人数据出售给第三方，仅可能在脱敏汇总后用于服务稳定性与体验分析。
          </p>
          <p>
            任何拿到年度回顾链接或海报二维码的人都可以查看当季快照。限时入口关闭后，链接仍可访问至次年 11 月 30 日。北京时间 12 月 1 日零点，新一季上线，上一季回顾随即下线，过季快照由每日任务分批删除。之后在 GitHub 上更改公开范围不会自动更新已生成的回顾。
          </p>
          <h3>5. Cookie 和跟踪</h3>
          <p>
            我们使用会话 Cookie 来维护您的登录状态并提供无缝的用户体验。这些 Cookie
            对服务的正常运行至关重要，不会用于身份验证之外的跟踪目的。
          </p>
          <h3>6. 您的权利</h3>
          <p>
            {contactEmail
              ? `您有权：(a) 访问您的个人数据；(b) 随时在账户设置中关闭私有仓库统计或在 GitHub 撤销应用授权；(c) 请求删除您的账户和相关数据；(d) 请求您的数据副本。要行使这些权利，请通过 ${contactEmail} 联系我们。`
              : "您有权：(a) 访问您的个人数据；(b) 随时在账户设置中关闭私有仓库统计或在 GitHub 撤销应用授权；(c) 请求删除您的账户和相关数据；(d) 请求您的数据副本。要行使这些权利，请通过项目 GitHub 仓库 Issue 或联系当前站点部署方。"}
          </p>
        </section>

        <section aria-label="联系我们" tabIndex={-1}>
          <h2>联系我们</h2>
          {contactEmail ? (
            <>
              <p>如对服务条款或隐私政策有疑问，请联系我们。</p>
              <p style={{ marginTop: "10px" }}>
                <strong>电子邮件：</strong>
                <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
              </p>
            </>
          ) : (
            <p>
              如对服务条款或隐私政策有疑问，请通过
              <a href={REPO_URL + "/issues"} target="_blank" rel="noopener noreferrer">
                项目 GitHub 仓库提交 Issue
              </a>{" "}
              或联系当前站点部署方。
            </p>
          )}
        </section>
        <button className="gp-law-top" onClick={() => move(-1)}>
          回到页首 <ArrowUp size={16} aria-hidden />
        </button>
      </div>
    </article>
  );
}
