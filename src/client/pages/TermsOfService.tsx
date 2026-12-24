import { BrandMark } from "@/components/ui/brand-mark";

export default function TermsOfService() {
  const contactEmail = import.meta.env.VITE_CONTACT_EMAIL?.trim();

  return (
    <article className="gp-doc">
      <header className="gp-doc-head">
        <div className="gp-kicker">
          <BrandMark size={16} variant="monochrome" optical="small" />
          LEGAL & PRIVACY
        </div>
        <h1>服务条款</h1>
        <p>最后更新 · 2026年12月24日</p>
      </header>

      <section className="gp-doc-section">
        <h2>服务条款</h2>
        <div className="gp-doc-list">
          <div>
            <h3>1. 接受条款</h3>
            <p>
              通过访问和使用 GitPortrait，您接受并同意受本服务条款的约束。如果您不同意这些条款，请不要使用我们的服务。
            </p>
          </div>
          <div>
            <h3>2. 服务描述</h3>
            <p>
              GitPortrait 将 GitHub 活动记录转化为可分享的开发者海报，免费提供贡献统计、AI 角色解读和可选的电影肖像绘制。
            </p>
          </div>
          <div>
            <h3>3. 用户账户和责任</h3>
            <p>
              您有责任维护账户凭据的机密性。您同意在创建账户时提供准确信息，并在发现任何未经授权使用时立即通知我们。您对账户下发生的所有活动负责。
            </p>
          </div>
          <div>
            <h3>4. 可接受使用</h3>
            <p>
              您同意仅将 GitPortrait 用于合法目的并符合本条款。您不得：(a) 使用服务违反任何法律法规；(b) 试图未经授权访问我们的系统；(c) 干扰或破坏服务；(d) 未经许可使用自动化系统访问服务；(e) 分享或分发非法、有害或侵犯他人权利的内容。
            </p>
          </div>
          <div>
            <h3>5. 知识产权</h3>
            <p>
              GitPortrait 的所有内容、功能和特性，包括但不限于文本、图形、徽标和软件，均归 GitPortrait 所有，并受国际版权、商标和其他知识产权法律保护。未经我们书面许可，您不得复制、分发或创建衍生作品。
            </p>
          </div>
          <div>
            <h3>6. 服务修改和终止</h3>
            <p>
              我们保留随时修改、暂停或停止服务的任何方面的权利。如果我们认为您的行为违反本条款或对其他用户、我们或第三方有害，我们可以在不事先通知的情况下立即终止或暂停您的账户。
            </p>
          </div>
        </div>
      </section>

      <section className="gp-doc-section">
        <h2>隐私政策</h2>
        <div className="gp-doc-list">
          <div>
            <h3>1. 我们收集的数据</h3>
            <p>
              当您使用 GitHub OAuth 登录时，我们会收集您的 GitHub 个人资料信息，包括用户名、电子邮件、头像和仓库数据。我们还会收集使用数据，例如您使用的功能和访问服务的时间。
            </p>
          </div>
          <div>
            <h3>2. 数据存储</h3>
            <p>
              您的数据使用 Cloudflare D1（SQLite 数据库）安全存储。我们实施行业标准的安全措施，以保护您的信息免受未经授权的访问、披露或破坏。
            </p>
          </div>
          <div>
            <h3>3. 我们如何使用您的数据</h3>
            <p>
              我们使用您的 GitHub 数据来：(a) 基于公开 GitHub 档案及您主动授权的可选私有仓库统计，生成个性化的开发者海报与数据可视化；(b) 执行 AI 角色解读，提供关于您开发活动与代码特质的洞察；(c) 为登录用户本人提供可选的免费 AI 电影肖像绘制；(d) 改进我们的服务与用户体验。
            </p>
          </div>
          <div>
            <h3>4. 数据分享</h3>
            <p>
              您生成的可分享海报链接仅展示公开 GitHub 档案及链接中锁定的背景与自选指标参数，不包含私有仓库数据，且可被任何访问该链接的人查看。私有仓库统计与本人免费电影肖像仅在您登录本人账户时可见。我们不会将您的个人数据出售给第三方，仅可能在脱敏汇总后用于服务稳定性与体验分析。
            </p>
          </div>
          <div>
            <h3>5. Cookie 和跟踪</h3>
            <p>
              我们使用会话 Cookie 来维护您的登录状态并提供无缝的用户体验。这些 Cookie 对服务的正常运行至关重要，不会用于身份验证之外的跟踪目的。
            </p>
          </div>
          <div>
            <h3>6. 您的权利</h3>
            <p>
              {contactEmail
                ? `您有权：(a) 访问您的个人数据；(b) 随时在账户设置中关闭私有仓库统计或在 GitHub 撤销应用授权；(c) 请求删除您的账户和相关数据；(d) 请求您的数据副本。要行使这些权利，请通过 ${contactEmail} 联系我们。`
                : "您有权：(a) 访问您的个人数据；(b) 随时在账户设置中关闭私有仓库统计或在 GitHub 撤销应用授权；(c) 请求删除您的账户和相关数据；(d) 请求您的数据副本。要行使这些权利，请通过项目 GitHub 仓库 Issue 或联系当前站点部署方。"}
            </p>
          </div>
        </div>
      </section>

      <section className="gp-doc-section">
        <h2>联系我们</h2>
        {contactEmail ? (
          <>
            <p>如对服务条款或隐私政策有疑问，请联系我们。</p>
            <p style={{ marginTop: "10px" }}>
              <strong>电子邮件：</strong>
              <a href={`mailto:${contactEmail}`} className="gp-doc-link">
                {contactEmail}
              </a>
            </p>
          </>
        ) : (
          <p>
            如对服务条款或隐私政策有疑问，请通过项目 GitHub 仓库提交 Issue 或联系当前站点部署方。
          </p>
        )}
      </section>
    </article>
  );
}
