import { useTranslation } from "react-i18next";

export default function TermsOfService() {
  const { t } = useTranslation();

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <div className="mb-8">
        <h1 className="text-4xl font-bold mb-4">{t("terms.title")}</h1>
        <p className="text-base-content/70">
          {t("terms.lastUpdated")}: {t("terms.lastUpdatedDate")}
        </p>
      </div>

      <div className="prose prose-lg max-w-none">
        {/* Terms of Service Section */}
        <section className="mb-12">
          <h2 className="text-3xl font-bold mb-6">{t("terms.termsOfService.title")}</h2>
          
          <div className="space-y-4 text-base-content/90">
            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.termsOfService.acceptance.title")}</h3>
              <p>{t("terms.termsOfService.acceptance.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.termsOfService.description.title")}</h3>
              <p>{t("terms.termsOfService.description.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.termsOfService.account.title")}</h3>
              <p>{t("terms.termsOfService.account.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.termsOfService.use.title")}</h3>
              <p>{t("terms.termsOfService.use.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.termsOfService.intellectualProperty.title")}</h3>
              <p>{t("terms.termsOfService.intellectualProperty.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.termsOfService.changes.title")}</h3>
              <p>{t("terms.termsOfService.changes.content")}</p>
            </div>
          </div>
        </section>

        {/* Privacy Policy Section */}
        <section className="mb-12">
          <h2 className="text-3xl font-bold mb-6">{t("terms.privacyPolicy.title")}</h2>
          
          <div className="space-y-4 text-base-content/90">
            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.privacyPolicy.dataCollection.title")}</h3>
              <p>{t("terms.privacyPolicy.dataCollection.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.privacyPolicy.dataStorage.title")}</h3>
              <p>{t("terms.privacyPolicy.dataStorage.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.privacyPolicy.dataUsage.title")}</h3>
              <p>{t("terms.privacyPolicy.dataUsage.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.privacyPolicy.dataSharing.title")}</h3>
              <p>{t("terms.privacyPolicy.dataSharing.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.privacyPolicy.cookies.title")}</h3>
              <p>{t("terms.privacyPolicy.cookies.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.privacyPolicy.userRights.title")}</h3>
              <p>{t("terms.privacyPolicy.userRights.content")}</p>
            </div>
          </div>
        </section>

        {/* Refund Policy Section */}
        <section className="mb-12">
          <h2 className="text-3xl font-bold mb-6">{t("terms.refundPolicy.title")}</h2>
          
          <div className="space-y-4 text-base-content/90">
            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.refundPolicy.guarantee.title")}</h3>
              <p>{t("terms.refundPolicy.guarantee.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.refundPolicy.process.title")}</h3>
              <p>{t("terms.refundPolicy.process.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.refundPolicy.conditions.title")}</h3>
              <p>{t("terms.refundPolicy.conditions.content")}</p>
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">{t("terms.refundPolicy.contact.title")}</h3>
              <p>{t("terms.refundPolicy.contact.content")}</p>
            </div>
          </div>
        </section>

        {/* Contact Section */}
        <section className="mb-8">
          <h2 className="text-3xl font-bold mb-6">{t("terms.contact.title")}</h2>
          <p className="text-base-content/90">{t("terms.contact.content")}</p>
          <p className="text-base-content/90 mt-2">
            <strong>{t("terms.contact.email")}</strong>:{" "}
            <a 
              href="mailto:tower1229@gmail.com" 
              className="link link-primary"
            >
              tower1229@gmail.com
            </a>
          </p>
        </section>
      </div>
    </div>
  );
}
