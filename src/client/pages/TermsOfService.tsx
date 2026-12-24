import { useTranslation } from "react-i18next";
import { BrandMark } from "@/components/ui/brand-mark";

export default function TermsOfService() {
  const { t } = useTranslation();

  return (
    <article className="gp-doc">
      <header className="gp-doc-head">
        <div className="gp-kicker">
          <BrandMark size={16} variant="monochrome" optical="small" />
          LEGAL & PRIVACY
        </div>
        <h1>{t("terms.title")}</h1>
        <p>
          {t("terms.lastUpdated")} · {t("terms.lastUpdatedDate")}
        </p>
      </header>

      <section className="gp-doc-section">
        <h2>{t("terms.termsOfService.title")}</h2>
        <div className="gp-doc-list">
          <div>
            <h3>{t("terms.termsOfService.acceptance.title")}</h3>
            <p>{t("terms.termsOfService.acceptance.content")}</p>
          </div>
          <div>
            <h3>{t("terms.termsOfService.description.title")}</h3>
            <p>{t("terms.termsOfService.description.content")}</p>
          </div>
          <div>
            <h3>{t("terms.termsOfService.account.title")}</h3>
            <p>{t("terms.termsOfService.account.content")}</p>
          </div>
          <div>
            <h3>{t("terms.termsOfService.use.title")}</h3>
            <p>{t("terms.termsOfService.use.content")}</p>
          </div>
          <div>
            <h3>{t("terms.termsOfService.intellectualProperty.title")}</h3>
            <p>{t("terms.termsOfService.intellectualProperty.content")}</p>
          </div>
          <div>
            <h3>{t("terms.termsOfService.changes.title")}</h3>
            <p>{t("terms.termsOfService.changes.content")}</p>
          </div>
        </div>
      </section>

      <section className="gp-doc-section">
        <h2>{t("terms.privacyPolicy.title")}</h2>
        <div className="gp-doc-list">
          <div>
            <h3>{t("terms.privacyPolicy.dataCollection.title")}</h3>
            <p>{t("terms.privacyPolicy.dataCollection.content")}</p>
          </div>
          <div>
            <h3>{t("terms.privacyPolicy.dataStorage.title")}</h3>
            <p>{t("terms.privacyPolicy.dataStorage.content")}</p>
          </div>
          <div>
            <h3>{t("terms.privacyPolicy.dataUsage.title")}</h3>
            <p>{t("terms.privacyPolicy.dataUsage.content")}</p>
          </div>
          <div>
            <h3>{t("terms.privacyPolicy.dataSharing.title")}</h3>
            <p>{t("terms.privacyPolicy.dataSharing.content")}</p>
          </div>
          <div>
            <h3>{t("terms.privacyPolicy.cookies.title")}</h3>
            <p>{t("terms.privacyPolicy.cookies.content")}</p>
          </div>
          <div>
            <h3>{t("terms.privacyPolicy.userRights.title")}</h3>
            <p>{t("terms.privacyPolicy.userRights.content")}</p>
          </div>
        </div>
      </section>

      <section className="gp-doc-section">
        <h2>{t("terms.contact.title")}</h2>
        <p>{t("terms.contact.content")}</p>
        <p style={{ marginTop: "10px" }}>
          <strong>{t("terms.contact.email")}：</strong>
          <a href="mailto:tower1229@gmail.com" className="gp-doc-link">
            tower1229@gmail.com
          </a>
        </p>
      </section>
    </article>
  );
}
