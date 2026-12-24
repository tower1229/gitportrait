import { BlurFade } from "@/components/blur-fade";
import { Footer } from "@/components/footer";
import { useEffect, useState, Suspense } from "react";
import { GitHubCalendar } from "@/components/github-calendar";
import { ShareButton } from "@/components/share-button";
import { BingImg } from "@/components/bing-img";
import { apiGet } from "@/lib/api-client";
import { CompleteUserResponse } from "@/types";
import Loading from "@/components/loading";
import { cn } from "@/client/lib/utils";
import {
  BookOpen,
  FolderOpen,
  ClipboardList,
  Package,
  Star,
  MapPin,
  Link as LinkIcon,
  Mail,
} from "lucide-react";

interface ProfileGitHubPageProps {
  username: string;
  hideMenu?: boolean;
  sharedData?: CompleteUserResponse;
  onDownloadStateChange?: (downloading: boolean) => void;
  backgroundId?: string;
  templateType?: string;
}

export function ProfileGitHubPage({
  username,
  hideMenu = false,
  sharedData,
  onDownloadStateChange,
  backgroundId,
  templateType = "github-profile",
}: ProfileGitHubPageProps) {
  const [data, setData] = useState<CompleteUserResponse | null>(null);
  const [loading, setLoading] = useState(!sharedData);
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    if (sharedData) {
      setData(sharedData);
      setLoading(false);
      return;
    }

    if (!username) return;

    const fetchUserData = async () => {
      try {
        setLoading(true);
        const result = await apiGet<CompleteUserResponse>("/api/github/data");
        if (result?.userData) {
          setData(result);
        } else {
          console.error("Error in API response: no userData");
        }
      } catch (error: unknown) {
        console.error("Error fetching user data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchUserData();
  }, [username, sharedData]);

  useEffect(() => {
    onDownloadStateChange?.(isDownloading);
  }, [isDownloading, onDownloadStateChange]);

  if (loading) return <Loading />;
  if (!data)
    return (
      <div className="bg-[#0d1117] flex min-h-screen text-[#c9d1d9] items-center justify-center">
        未找到该用户
      </div>
    );

  const { userData } = data;

  return (
    <div className={cn(
      "bg-[#0d1117] min-h-screen text-[#c9d1d9] pb-4 px-4 relative sm:pb-8",
      (hideMenu || isDownloading) ? "pt-4" : "pt-20"
    )}>
      {/* 宽度检查：仅支持 1024px 以上 */}
      <div className="hidden min-[1024px]:block">
        <BingImg
          className="h-full object-cover w-full top-0 left-0 absolute"
          backgroundId={backgroundId}
          templateType={templateType}
        />

        <div
          className={cn(
            "relative z-10 w-[1000px] mx-auto",
            isDownloading ? "bg-gray-900/70" : "bg-transparent"
          )}
        >
          {/* Settings button */}
          {!hideMenu && !isDownloading && (
            <BlurFade delay={100}>
              <div className="flex h-10 relative overflow-hidden justify-end mb-4">
                <ShareButton
                  templateType="github-profile"
                  setIsDownloadingAction={setIsDownloading}
                />
              </div>
            </BlurFade>
          )}

          <div className="flex gap-4 mt-4">
            {/* 左侧边栏 */}
            <div className="flex flex-col gap-4 flex-2 bg-[#161b22]/79 border border-[#30363d] rounded-lg">
              {/* 区块 1: Name + Bio */}
              <BlurFade delay={200} className="p-4">
                <h1 className="text-2xl font-semibold text-[#c9d1d9]">
                  {userData.name || userData.login}
                </h1>
                <p className="text-xl text-[#8b949e]">
                  {userData.login}
                </p>
                {userData.bio && (
                  <p className="text-sm text-[#c9d1d9] mt-2">
                    {userData.bio}
                  </p>
                )}
              </BlurFade>

              {/* 区块 2: 导航菜单 */}
              <BlurFade>
                <nav className="border-t border-[#30363d] pt-4">
                  <ul className="space-y-1">
                    <li>
                      <a
                        href="#"
                        className="flex items-center justify-between py-2 px-3 rounded-md bg-[#161b22]/79 text-[#c9d1d9] hover:bg-[#21262d]"
                      >
                        <span className="flex items-center gap-2">
                          <BookOpen className="w-4 h-4" />
                          概览
                        </span>
                      </a>
                    </li>
                    <li>
                      <a
                        href="#"
                        className="flex items-center justify-between py-2 px-3 rounded-md text-[#c9d1d9] hover:bg-[#161b22]/79"
                      >
                        <span className="flex items-center gap-2">
                          <FolderOpen className="w-4 h-4" />
                          仓库
                        </span>
                        <span className="text-xs text-[#8b949e] bg-[#21262d] px-2 py-0.5 rounded-full">
                          {userData.publicRepos}
                        </span>
                      </a>
                    </li>
                    <li>
                      <a
                        href="#"
                        className="flex items-center justify-between py-2 px-3 rounded-md text-[#c9d1d9] hover:bg-[#161b22]/79"
                      >
                        <span className="flex items-center gap-2">
                          <ClipboardList className="w-4 h-4" />
                          项目
                        </span>
                      </a>
                    </li>
                    <li>
                      <a
                        href="#"
                        className="flex items-center justify-between py-2 px-3 rounded-md text-[#c9d1d9] hover:bg-[#161b22]/79"
                      >
                        <span className="flex items-center gap-2">
                          <Package className="w-4 h-4" />
                          软件包
                        </span>
                      </a>
                    </li>
                    <li>
                      <a
                        href="#"
                        className="flex items-center justify-between py-2 px-3 rounded-md text-[#c9d1d9] hover:bg-[#161b22]/79"
                      >
                        <span className="flex items-center gap-2">
                          <Star className="w-4 h-4" />
                          星标
                        </span>
                        <span className="text-xs text-[#8b949e] bg-[#21262d] px-2 py-0.5 rounded-full">
                          {userData.totalStars}
                        </span>
                      </a>
                    </li>
                  </ul>
                </nav>
              </BlurFade>

              {/* 区块 3: 联系方式 */}
              <BlurFade delay={400} className="border-t border-[#30363d] p-4 ">
                {userData.company && (
                  <div className="flex items-center gap-2 text-sm text-[#c9d1d9]">
                    <span>{userData.company}</span>
                  </div>
                )}
                {userData.location && (
                  <div className="flex items-center gap-2 text-sm text-[#c9d1d9]">
                    <MapPin className="w-4 h-4 text-[#8b949e]" />
                    <span>{userData.location}</span>
                  </div>
                )}
                {userData.email && (
                  <div className="flex items-center gap-2 text-sm text-[#c9d1d9]">
                    <Mail className="w-4 h-4 text-[#8b949e]" />
                    <a
                      href={`mailto:${userData.email}`}
                      className="hover:text-[#58a6ff]"
                    >
                      {userData.email}
                    </a>
                  </div>
                )}
                {userData.blog && (
                  <div className="flex items-center gap-2 text-sm text-[#c9d1d9]">
                    <LinkIcon className="w-4 h-4 text-[#8b949e]" />
                    <a
                      href={userData.blog}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-[#58a6ff]"
                    >
                      {userData.blog.replace(/^https?:\/\//, "")}
                    </a>
                  </div>
                )}
                <div className="flex items-center gap-4 pt-2">
                  <div className="flex items-center gap-1 text-sm text-[#c9d1d9]">
                    <span className="font-semibold">{userData.followers.toLocaleString("zh-CN")}</span>
                    <span className="text-[#8b949e]">关注者</span>
                  </div>
                  <div className="flex items-center gap-1 text-sm text-[#c9d1d9]">
                    <span className="font-semibold">{userData.following.toLocaleString("zh-CN")}</span>
                    <span className="text-[#8b949e]">正在关注</span>
                  </div>
                </div>
              </BlurFade>
              <BlurFade delay={500}>
                <Footer showQrcode templateType={templateType} />
              </BlurFade>
            </div>

            {/* 右侧列 */}
            <div className="flex-7 flex flex-col gap-4 overflow-hidden">
              <div className="flex gap-4">
                {/* 区块 4: AI Portrait */}
                <div className="flex-2 ">
                  <BlurFade delay={200} className="aspect-square rounded-lg overflow-hidden border border-[#30363d]">
                    <img
                      src={userData.avatarUrl}
                      alt={userData.name || userData.login}
                      className="w-full h-full object-cover"
                    />
                  </BlurFade>
                </div>
                {/* 区块 5: README 样式内容 */}
                <div className="flex-5  aspect-5/2 overflow-hidden ">
                  <BlurFade delay={300} className="p-4 border border-[#30363d] rounded-lg bg-[#161b22]/79 h-full">
                    <div className="text-xs text-[#8b949e] mb-2">
                      {userData.login} / README.md
                    </div>
                    <h2 className="text-2xl font-bold text-[#c9d1d9] mb-4">
                      你好，我是 {userData.name || userData.login}
                    </h2>
                    <div className="text-sm text-[#c9d1d9] space-y-2">
                      <p>公开仓库 {userData.publicRepos} 个，共收获 {userData.totalStars} 个星标。</p>
                    </div>
                  </BlurFade>
                </div>
              </div>

              {/* 区块 7: Contributions 热力图 */}
              <div className="flex-5 overflow-hidden">
                <BlurFade delay={400} className="p-4 border border-[#30363d] rounded-lg bg-[#161b22]/79 h-full">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-base font-semibold text-[#c9d1d9]">
                      累计提交 {userData.commits.toLocaleString("zh-CN")} 次
                    </h2>
                    <select className="text-xs text-[#c9d1d9] bg-[#0d1117] border border-[#30363d] rounded px-2 py-1">
                      <option>{new Date().getFullYear()}</option>
                    </select>
                  </div>
                  <div className="mt-2">
                    <Suspense
                      fallback={
                        <div className="h-[128px] animate-pulse bg-[#21262d] rounded-lg" />
                      }
                    >
                      <GitHubCalendar
                        username={username}
                        colorScheme="dark"
                        fontSize={11}
                        blockSize={11}
                        blockMargin={3}
                        year={new Date().getFullYear()}
                      />
                    </Suspense>
                  </div>
                </BlurFade>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {[
                  {
                    title: "仓库数据",
                    entries: [
                      ["公开仓库", userData.publicRepos],
                      ["累计星标", userData.totalStars],
                      ["累计派生", userData.totalForks],
                    ],
                  },
                  {
                    title: "协作记录",
                    entries: [
                      ["拉取请求", userData.pullRequests],
                      ["议题", userData.issues],
                      ["代码审查", userData.reviews],
                    ],
                  },
                ].map(({ title, entries }, index) => (
                  <BlurFade
                    key={title}
                    delay={500 + index * 100}
                    className="p-4 border border-[#30363d] rounded-lg bg-[#161b22]/79"
                  >
                    <h2 className="text-base font-semibold mb-3">{title}</h2>
                    <dl className="space-y-2 text-sm">
                      {entries.map(([label, count]) => (
                        <div key={label} className="flex justify-between">
                          <dt className="text-[#8b949e]">{label}</dt>
                          <dd>{count?.toLocaleString("zh-CN") ?? "—"}</dd>
                        </div>
                      ))}
                    </dl>
                  </BlurFade>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 小于 1024px 的提示 */}
      <div className="min-[1024px]:hidden flex items-center justify-center min-h-screen">
        <div className="text-center px-4">
          <h2 className="text-xl font-semibold text-[#c9d1d9] mb-2">
            屏幕宽度不足
          </h2>
          <p className="text-[#8b949e]">
            请在屏幕宽度至少为 1024 像素的设备上查看此模板。
          </p>
        </div>
      </div>
    </div>
  );
}

