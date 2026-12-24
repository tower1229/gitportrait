import { useTranslation } from "react-i18next";
import type { UserData } from "@/shared/types/core/user";

interface GitHubDataTableProps {
    userData: UserData;
    className?: string;
}

export function GitHubDataTable({ userData, className = "" }: GitHubDataTableProps) {
    const { t } = useTranslation();

    const metrics = [
        { key: "commits", label: t("portrait.data.commits"), value: userData.commits, format: true },
        { key: "pullRequests", label: t("portrait.data.pullRequests"), value: userData.pullRequests, format: true },
        { key: "issues", label: t("portrait.data.issues"), value: userData.issues, format: true },
        { key: "reviews", label: t("portrait.data.reviews"), value: userData.reviews, format: true },
        { key: "totalStars", label: t("portrait.data.stars"), value: userData.totalStars, format: true },
        { key: "totalForks", label: t("portrait.data.forks"), value: userData.totalForks, format: true },
        { key: "followers", label: t("portrait.data.followers"), value: userData.followers, format: true },
        { key: "publicRepos", label: t("portrait.data.publicRepos"), value: userData.publicRepos, format: true },
        { key: "contributedRepos", label: t("portrait.data.contributedRepos"), value: userData.contributedRepos, format: true },
    ];

    return (
        <div className={`overflow-x-auto ${className}`}>
            <table className="table table-zebra w-full shadow-sm rounded-lg border border-base-200">
                <thead className="bg-base-200/50">
                    <tr>
                        <th className="w-1/2 md:w-2/5 pl-6">{t("insights.data.metric")}</th>
                        <th className="w-1/2 md:w-3/5 font-mono text-right pr-6">{t("insights.data.value")}</th>
                    </tr>
                </thead>
                <tbody>
                    {metrics.map((metric) => (
                        <tr key={metric.key} className="hover:bg-base-100">
                            <td className="font-medium pl-6">{metric.label}</td>
                            <td className="font-mono text-right pr-6 text-primary">
                                {metric.format ? metric.value.toLocaleString("zh-CN") : metric.value}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
