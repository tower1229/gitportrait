import { BlurFade } from "@/components/blur-fade";
import { Footer } from "@/components/footer";
import { useEffect, useState, lazy, Suspense } from "react";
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

// Lazy import for GitHub Calendar
const GitHubCalendar = lazy(() =>
  import("react-github-calendar").then((mod) => ({
    default: mod.GitHubCalendar,
  }))
);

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
        User not found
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
            "relative z-10 max-w-[1280px] mx-auto",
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

          {/* GitHub 风格布局：3 列 Grid */}
          <div className="grid grid-cols-[300px_1fr_1fr] gap-4 mt-4">
            {/* 左侧边栏 */}
            <div className="flex flex-col gap-4">
              {/* 区块 1: Name + Bio */}
              <BlurFade delay={200}>
                <div className="space-y-2">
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
                </div>
              </BlurFade>

              {/* 区块 2: 导航菜单 */}
              <BlurFade delay={300}>
                <nav className="border-t border-[#30363d] pt-4">
                  <ul className="space-y-1">
                    <li>
                      <a
                        href="#"
                        className="flex items-center justify-between py-2 px-3 rounded-md bg-[#161b22] text-[#c9d1d9] hover:bg-[#21262d]"
                      >
                        <span className="flex items-center gap-2">
                          <BookOpen className="w-4 h-4" />
                          Overview
                        </span>
                      </a>
                    </li>
                    <li>
                      <a
                        href="#"
                        className="flex items-center justify-between py-2 px-3 rounded-md text-[#c9d1d9] hover:bg-[#161b22]"
                      >
                        <span className="flex items-center gap-2">
                          <FolderOpen className="w-4 h-4" />
                          Repositories
                        </span>
                        <span className="text-xs text-[#8b949e] bg-[#21262d] px-2 py-0.5 rounded-full">
                          {userData.publicRepos}
                        </span>
                      </a>
                    </li>
                    <li>
                      <a
                        href="#"
                        className="flex items-center justify-between py-2 px-3 rounded-md text-[#c9d1d9] hover:bg-[#161b22]"
                      >
                        <span className="flex items-center gap-2">
                          <ClipboardList className="w-4 h-4" />
                          Projects
                        </span>
                      </a>
                    </li>
                    <li>
                      <a
                        href="#"
                        className="flex items-center justify-between py-2 px-3 rounded-md text-[#c9d1d9] hover:bg-[#161b22]"
                      >
                        <span className="flex items-center gap-2">
                          <Package className="w-4 h-4" />
                          Packages
                        </span>
                      </a>
                    </li>
                    <li>
                      <a
                        href="#"
                        className="flex items-center justify-between py-2 px-3 rounded-md text-[#c9d1d9] hover:bg-[#161b22]"
                      >
                        <span className="flex items-center gap-2">
                          <Star className="w-4 h-4" />
                          Stars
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
              <BlurFade delay={400}>
                <div className="border-t border-[#30363d] pt-4 space-y-3">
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
                      <span className="font-semibold">{userData.followers.toLocaleString()}</span>
                      <span className="text-[#8b949e]">followers</span>
                    </div>
                    <div className="flex items-center gap-1 text-sm text-[#c9d1d9]">
                      <span className="font-semibold">{userData.following.toLocaleString()}</span>
                      <span className="text-[#8b949e]">following</span>
                    </div>
                  </div>
                </div>
              </BlurFade>
            </div>

            {/* 中间列 */}
            <div className="flex flex-col gap-4">
              {/* 区块 4: AI Portrait */}
              <BlurFade delay={500}>
                <div className="w-full aspect-square rounded-lg overflow-hidden border border-[#30363d]">
                  <img
                    src={userData.avatarUrl}
                    alt={userData.name || userData.login}
                    className="w-full h-full object-cover"
                  />
                </div>
              </BlurFade>

              {/* 区块 6: Achievements (左侧) */}
              <BlurFade delay={600}>
                <div className="border border-[#30363d] rounded-lg p-4 bg-[#161b22]">
                  <h2 className="text-base font-semibold text-[#c9d1d9] mb-3">
                    Achievements
                  </h2>
                  <div className="grid grid-cols-4 gap-2">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div
                        key={i}
                        className="w-16 h-16 rounded-full bg-[#21262d] border border-[#30363d] flex items-center justify-center"
                      >
                        <div className="w-12 h-12 rounded-full bg-gradient-to-br from-yellow-400 to-orange-500 opacity-60" />
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-[#8b949e] mt-3">
                    Beta Send feedback
                  </p>
                </div>
              </BlurFade>

              {/* 区块 8: Popular repositories */}
              <BlurFade delay={700}>
                <div className="border border-[#30363d] rounded-lg p-4 bg-[#161b22]">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-base font-semibold text-[#c9d1d9]">
                      Popular repositories
                    </h2>
                  </div>
                  <div className="space-y-3">
                    {/* Repository 1 */}
                    <div className="border border-[#30363d] rounded-md p-3 hover:border-[#30363d] transition-colors">
                      <div className="flex items-center gap-2 mb-2">
                        <FolderOpen className="w-4 h-4 text-[#8b949e]" />
                        <a
                          href="#"
                          className="text-sm font-semibold text-[#58a6ff] hover:underline"
                        >
                          My-Grunt-Boilerplate
                        </a>
                        <span className="text-xs text-[#8b949e] border border-[#30363d] px-2 py-0.5 rounded-full">
                          Public Archive
                        </span>
                      </div>
                      <p className="text-sm text-[#8b949e] mb-2">
                        Right. Like the title.
                      </p>
                      <div className="flex items-center gap-4 text-xs text-[#8b949e]">
                        <span className="flex items-center gap-1">
                          <span className="w-3 h-3 rounded-full bg-yellow-400" />
                          JavaScript
                        </span>
                        <span className="flex items-center gap-1">
                          <Star className="w-3 h-3" />
                          455
                        </span>
                        <span className="flex items-center gap-1">
                          <svg
                            className="w-3 h-3"
                            fill="currentColor"
                            viewBox="0 0 16 16"
                          >
                            <path d="M5 3.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm0 2.122a2.25 2.25 0 10-1.5 0v.878A2.25 2.25 0 005.75 8.5h1.5v2.128a2.251 2.251 0 101.5 0V8.5h1.5a2.25 2.25 0 002.25-2.25v-.878a2.25 2.25 0 10-1.5 0v.878a.75.75 0 01-.75.75h-4.5A.75.75 0 015 6.25v-.878z" />
                          </svg>
                          127
                        </span>
                      </div>
                    </div>

                    {/* Repository 2 */}
                    <div className="border border-[#30363d] rounded-md p-3 hover:border-[#30363d] transition-colors">
                      <div className="flex items-center gap-2 mb-2">
                        <FolderOpen className="w-4 h-4 text-[#8b949e]" />
                        <a
                          href="#"
                          className="text-sm font-semibold text-[#58a6ff] hover:underline"
                        >
                          Simple-Offline-Site
                        </a>
                        <span className="text-xs text-[#8b949e] border border-[#30363d] px-2 py-0.5 rounded-full">
                          Public
                        </span>
                      </div>
                      <p className="text-sm text-[#8b949e] mb-2">
                        Right. Like the title.
                      </p>
                      <div className="flex items-center gap-4 text-xs text-[#8b949e]">
                        <span className="flex items-center gap-1">
                          <span className="w-3 h-3 rounded-full bg-yellow-400" />
                          JavaScript
                        </span>
                        <span className="flex items-center gap-1">
                          <Star className="w-3 h-3" />
                          293
                        </span>
                        <span className="flex items-center gap-1">
                          <svg
                            className="w-3 h-3"
                            fill="currentColor"
                            viewBox="0 0 16 16"
                          >
                            <path d="M5 3.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm0 2.122a2.25 2.25 0 10-1.5 0v.878A2.25 2.25 0 005.75 8.5h1.5v2.128a2.251 2.251 0 101.5 0V8.5h1.5a2.25 2.25 0 002.25-2.25v-.878a2.25 2.25 0 10-1.5 0v.878a.75.75 0 01-.75.75h-4.5A.75.75 0 015 6.25v-.878z" />
                          </svg>
                          71
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </BlurFade>
            </div>

            {/* 右侧列 */}
            <div className="flex flex-col gap-4">
              {/* 区块 5: README 样式内容 */}
              <BlurFade delay={500}>
                <div className="border border-[#30363d] rounded-lg p-4 bg-[#161b22]">
                  <div className="text-xs text-[#8b949e] mb-2">
                    {userData.login} / README.md
                  </div>
                  <h2 className="text-2xl font-bold text-[#c9d1d9] mb-4">
                    Howdy!
                  </h2>
                  <div className="text-sm text-[#c9d1d9] space-y-2">
                    <p>
                      I'm a web designer and developer. I'm the co-founder of{" "}
                      <a href="#" className="text-[#58a6ff] hover:underline">
                        CodePen
                      </a>
                      , a playground for front-end web development. It's a social
                      development environment for front end designers and developers.
                    </p>
                    <p>
                      I ran the site{" "}
                      <a href="#" className="text-[#58a6ff] hover:underline">
                        CSS-Tricks
                      </a>{" "}
                      from 2007 - 2022. Along with Dave Rupert, I'm the co-host of
                      a podcast called{" "}
                      <a href="#" className="text-[#58a6ff] hover:underline">
                        ShopTalk
                      </a>
                      , a show about (you guessed it), building websites.
                    </p>
                    <p>
                      I've spoken at events and given workshops all over the world.
                      I've also written three books:{" "}
                      <a href="#" className="text-[#58a6ff] hover:underline">
                        The Greatest CSS Tricks Vol. I
                      </a>
                      ,{" "}
                      <a href="#" className="text-[#58a6ff] hover:underline">
                        Practical SVG
                      </a>
                      , and{" "}
                      <a href="#" className="text-[#58a6ff] hover:underline">
                        Digging Into WordPress
                      </a>
                      .
                    </p>
                  </div>
                </div>
              </BlurFade>

              {/* 区块 7: Contributions 热力图 */}
              <BlurFade delay={600}>
                <div className="border border-[#30363d] rounded-lg p-4 bg-[#161b22]">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-base font-semibold text-[#c9d1d9]">
                      {userData.commits.toLocaleString()} contributions in the last year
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
                </div>
              </BlurFade>

              {/* 区块 9: Achievements (右侧) */}
              <BlurFade delay={700}>
                <div className="border border-[#30363d] rounded-lg p-4 bg-[#161b22]">
                  <h2 className="text-base font-semibold text-[#c9d1d9] mb-3">
                    12 Achievements
                  </h2>
                  <div className="grid grid-cols-4 gap-2">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div
                        key={i}
                        className="w-16 h-16 rounded-full bg-[#21262d] border border-[#30363d] flex items-center justify-center relative"
                      >
                        <div className="w-12 h-12 rounded-full bg-gradient-to-br from-yellow-400 to-orange-500 opacity-60" />
                        {i < 3 && (
                          <span className="absolute -bottom-1 -right-1 bg-[#238636] text-white text-xs rounded-full w-5 h-5 flex items-center justify-center border-2 border-[#161b22]">
                            {i === 0 ? "3" : i === 1 ? "2" : "2"}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-[#8b949e] mt-3">
                    Beta Send feedback
                  </p>
                </div>
              </BlurFade>
            </div>
          </div>

          {/* Footer */}
          <BlurFade delay={1300}>
            <Footer showQrcode templateType={templateType} />
          </BlurFade>
        </div>
      </div>

      {/* 小于 1024px 的提示 */}
      <div className="min-[1024px]:hidden flex items-center justify-center min-h-screen">
        <div className="text-center px-4">
          <h2 className="text-xl font-semibold text-[#c9d1d9] mb-2">
            Screen width too small
          </h2>
          <p className="text-[#8b949e]">
            This template requires a screen width of at least 1024px.
          </p>
        </div>
      </div>
    </div>
  );
}

