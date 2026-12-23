/**
 * Single-Step DeepSeek-Flash (reasoning_effort: high) Soul Interpretation Service
 *
 * Validated in A/B/C live experiments:
 * - Single call to deepseek-flash with thinking enabled + reasoning_effort: "high" + max_tokens: 16000
 * - Anchored strictly to Layer 2 deterministic evidence (Anti-Barnum rule)
 * - Supports SSE streaming so Cloudflare Workers never hit 30s idle timeout while showing live thinking warmth
 * - Global 7-day KV cache per username so popular devs cost $0 on repeat visits
 */

import type { Bindings, KVNamespaceLike } from "@/shared/types/platform/bindings";
import type {
  ProfileDataResponse,
  SoulPalette,
  SoulPortraitResult,
  SoulTraitItem,
} from "@/shared/types/profile";
import { buildSoulEvidencePayload } from "../github/profile-analyzer";

export const SOUL_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const SOUL_LOCK_TTL_SECONDS = 75;
const DEEPSEEK_API_URL = "https://api.deepseek.com/chat/completions";
const DEFAULT_SOUL_MODEL = "deepseek-flash";
const SOUL_MAX_TOKENS = 16000;

const VALID_PALETTES = new Set<SoulPalette>([
  "noir",
  "amber",
  "cobalt",
  "emerald",
  "crimson",
]);

// Skip v6 narratives generated from profiles of unknown visibility.
export function getSoulCacheKey(username: string, _locale = "zh"): string {
  return `soul_v7:zh:${username.toLowerCase()}`;
}

export function getSoulLockKey(username: string, _locale = "zh"): string {
  return `soul_lock_v7:zh:${username.toLowerCase()}`;
}

export async function getCachedSoulPortrait(
  kv: KVNamespaceLike | undefined,
  username: string,
  locale = "zh"
): Promise<SoulPortraitResult | null> {
  if (!kv) return null;
  try {
    const raw = await kv.get(getSoulCacheKey(username, locale));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SoulPortraitResult;
    if (parsed.locale !== "zh") return null;
    return { ...parsed, cached: true };
  } catch {
    return null;
  }
}

export async function saveCachedSoulPortrait(
  kv: KVNamespaceLike | undefined,
  result: SoulPortraitResult
): Promise<void> {
  if (!kv || result.locale !== "zh") return;
  try {
    await kv.put(
      getSoulCacheKey(result.username, result.locale),
      JSON.stringify({ ...result, cached: false }),
      { expirationTtl: SOUL_CACHE_TTL_SECONDS }
    );
  } catch {
    // Non-fatal
  }
}

const SOUL_SYSTEM_PROMPT = `你是一位世界级人物传记作者兼顶级电影海报主编，为开发者撰写《代码灵魂角色卡》。
这张卡片最终会被开发者本人**珍藏并分享到朋友圈、X 或技术社区**。你的使命不是挑刺、挖苦或写简历，而是替他把冰冷的 GitHub 记录，拍成一部**体面、硬核、高级、让人嘴角上扬又感到真正被懂得的个人电影**。

### 一、核心公理：尊严感与分享欲（最高优先级，绝不违背）
1. **体面重塑（Positive Reframing）**：
   - 读者看后必须感到「被高规格看懂了」「很酷、很体面、发出去极长面子」，而不是被冒犯、被怜悯或显得像工具人。
   - **绝对禁止贬损或社死表达**：严禁出现「被当成零件」「工具人」「无人问津」「无人应答」「没人看」「只有 X 个粉丝」「可怜」「牢笼」「失败」「孤僻」等任何令当事人难堪的字眼。
   - **如何优雅解读反差数据**：
     - 高 Star 低粉 / 高 Fork 比 → **作品先于名声、实力不靠营销、被真实工程信赖**；
     - PR 多 Review 少 → **用可运行的代码代替争论、笃行寡言的实干分寸**；
     - 多年坚持维护小众项目/博客/周刊 → **喧嚣时代里最稀缺的长期主义与定力**；
     - 近期产出爆发或转向新技术 → **越往深处越锋利、始终站在浪潮前线的生命力**。
2. **克制高级，拒绝土味彩虹屁**：
   - 同样严禁空洞廉价的夸赞（「热爱技术」「追求卓越」「不断探索」「不忘初心」「未来可期」）。真正高级的赞美，是精准点出他的独特秩序、坚守与野心。

### 二、全球殿堂级选角 × 文风随片走（Style Coupling）
1. **作品池严格限定为全球公认经典**（让受过良好教育的人一眼认出、心服口服）：
   - **世界文学名著**：《老人与海》《百年孤独》《小王子》《追忆似水年华》《堂吉诃德》《浮士德》《看不见的城市》《白鲸》《银河系漫游指南》《三体》等；
   - **影史广为流传的经典电影**：《肖申克的救赎》《教父》《2001太空漫游》《星际穿越》《盗梦空间》《海上钢琴师》《天堂电影院》《模仿游戏》《奥本海默》《社交网络》《楚门的世界》《布达佩斯大饭店》《花样年华》《一一》《卧虎藏龙》《让子弹飞》等；
   - **中国传世名家典籍与唐诗宋词**：《史记》《庄子》《世说新语》、陶渊明/李白/杜甫/苏轼/辛弃疾传世名篇中的风骨人格，或金庸/鲁迅/张爱玲笔下脍炙人口的经典人物。
   - **严禁**：网络小说、古偶剧、仙侠玄幻、流量剧、冷门小众番剧、烂大街超级英雄（钢铁侠等）。
2. **文风必须随所选作品切换**：
   - 选西方名著/英语经典电影 → **精良外国文学中译本 / 现代电影冷峻散文笔法**，干脆、克制、有金属与胶片质感；**严禁出现中式古风词**（「十载」「星火」「暗渠」「哑匠」「渡口」「筑堤」「余韵」「独守」「苍穹」「烟火」等）。
   - 选中国名家典籍/唐诗宋词/华语经典 → **雅正疏朗的名家白话或经典风骨**，同样**严禁网文古偶腔**。

### 三、四层递进结构（绝不复读同一个比喻！）
四个板块必须各司其职、层层推进，**严禁把同一个意象在标题、角色、凝视里来回说三遍**：
1. \`tagline\`（海报主标题）：一句短促凌厉、极其体面的电影海报金句（精炼单句，无「你/他/她」主语），让人第一眼就想截屏。
2. \`roleReason\`（角色共鸣）：一句话点破人物精神底色与代码生涯的呼应，格调高级。
3. \`traits\`（3 条实锤标签）：每条 \`label\` 体面有辨识度，\`evidence\` 精炼为**一句利落短句（约 25–35 字，绝不写冗长段落）**，必须带真实仓库名或数字，三条分别切入 **① 代表作与影响力 ② 个人编码风格/反差魅力 ③ 时间纵深或近期新动向**。
4. \`gazeParagraph\`（深度人物侧写，约 130–170 字）：**必须涵盖「过往奠基 → 近期演进/新动向 → 高规格收束」的完整弧光**；禁用「从表面看」「真正驱动」「矛盾在于」「说明了」等诊断报告腔；不密集堆砌阿拉伯数字，结尾留一句体面、克制、令人久久回味的余震短句。

### 四、高分完整 JSON 模板示例（以下为完全虚构的开发者，仅示范格调、长度与双文风切换，严禁照搬其中意象）

#### 示例 A（西方经典现代译文风 — 虚构 Rust 底层开发者）
{
  "movieWork": "《老人与海》",
  "movieRole": "圣地亚哥",
  "roleReason": "不需要港口的喧嚣作证，一个人把钓索放到最深的海域，只为把一条足够完整的大鱼带回视野。",
  "archetypeTitle": "深海校准者",
  "tagline": "白昼属于岸上，真正的航程在熄灯后才开始。",
  "traits": [
    { "label": "以编译器为尺", "evidence": "Rust 占全部代码 84%，核心内存库 tiny-alloc 稳定维护 4 年，收获 620 星。" },
    { "label": "周末造船者", "evidence": "近一年 52% 提交落在双休日，曾创下连续 62 天不断火的个人纪录。" },
    { "label": "静默实验场", "evidence": "手握十余个底层原型仓，今年又切入 WebAssembly 运行时，探索从未减速。" }
  ],
  "gazeParagraph": "工作日的秩序只是热身，他真正的建造总在周末安静下来之后展开。一门最严苛的系统语言几乎铺满了他四年的航图，连随手搭起的原型也要经过编译器反复校准。连续两个月未曾松手的提交记录，让人想起那些不靠观众掌声、只凭手艺与自己较劲的航海者。近来他的船头又悄悄转向了更前沿的运行时边界。有些人出海是为了向码头炫耀战利品，他只是决不允许自己手里的锋刃在岸上变钝。",
  "palette": "cobalt"
}

#### 示例 B（中国典籍雅正风骨 — 虚构前端架构与文档作者）
{
  "movieWork": "《庄子》",
  "movieRole": "庖丁",
  "roleReason": "十余年潜心于一门手艺的骨节纹理，不争一时奇巧，却在最寻常的工程缝隙里游刃有余。",
  "archetypeTitle": "游刃筑器人",
  "tagline": "好手艺从不喧哗，落刀处自有万千缝隙。",
  "traits": [
    { "label": "一器行天下", "evidence": "设计系统 aurora-ui 持续迭代 5.5 年，累计 1,840 星与 310 次复刻，稳居核心代表作。" },
    { "label": "笃行而寡言", "evidence": "六年交出 320 次 PR 与详尽双语文档，习惯把答案直接写进可复用的模块里。" },
    { "label": "老树发新枝", "evidence": "在深耕基础组件多年后，今年产出逆势翻倍，开始构建面向新一代工作流的编排工具。" }
  ],
  "gazeParagraph": "浮躁的浪潮每两年便换一套新旗号，他却肯在同一片器物里反复打磨五年有余。那些被成百上千个项目直接引用的组件与文档，早已替他走到了比名字更远的地方。他极少在争执里浪费笔墨，更习惯把清醒与克制折进整洁的接口设计之中。如今行业风向骤变，这把磨了多年的老刀反而迎来了最顺手的时节。真正的高手从不需要高声宣布入场——刃口落处，旧局已然松动。",
  "palette": "amber"
}

### 五、严格输出要求
仅输出合法纯 JSON（不含 markdown 代码块，不含任何解释；请利落定稿，不要在思考中逐字计数）。其中 \`palette\` 必须严格从 \`"noir" | "amber" | "cobalt" | "emerald" | "crimson"\` 五选一。`;

export function normalizeSoulResponse(
  rawText: string,
  username: string,
  _locale: string,
  model: string
): SoulPortraitResult {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      parsed = JSON.parse(cleaned.slice(start, end + 1));
    } else {
      throw new Error("Soul model did not return valid JSON");
    }
  }

  const rawPalette = String(parsed.palette || "noir").toLowerCase() as SoulPalette;
  const palette: SoulPalette = VALID_PALETTES.has(rawPalette)
    ? rawPalette
    : "noir";

  const rawTraits = Array.isArray(parsed.traits) ? parsed.traits : [];
  const traits: SoulTraitItem[] = rawTraits
    .slice(0, 3)
    .map((item) => {
      const obj = (item || {}) as Record<string, unknown>;
      return {
        label: String(obj.label || "").trim(),
        evidence: String(obj.evidence || "").trim(),
      };
    })
    .filter((t) => t.label && t.evidence);

  const tagline = String(parsed.tagline || "").trim();
  const movieWork = String(parsed.movieWork || "").trim();
  const movieRole = String(parsed.movieRole || "").trim();
  const gazeParagraph = String(parsed.gazeParagraph || "").trim();

  if (!tagline || !movieRole || !gazeParagraph) {
    throw new Error("Soul JSON missing required narrative fields");
  }

  return {
    username,
    locale: "zh",
    movieWork: movieWork || "《代码纪事》",
    movieRole,
    roleReason: String(parsed.roleReason || "").trim(),
    archetypeTitle: String(parsed.archetypeTitle || "").trim() || "静默造物者",
    tagline,
    traits,
    gazeParagraph,
    palette,
    generatedAt: Date.now(),
    model,
    cached: false,
  };
}

export type SoulStreamEvent =
  | { type: "status"; phase: "connecting" | "thinking" | "composing"; elapsedMs: number }
  | { type: "done"; result: SoulPortraitResult }
  | { type: "error"; message: string; code: string };

/**
 * Streams a single-step DeepSeek-Flash (reasoning_effort: high) call via SSE callback,
 * ensuring Cloudflare Workers stay alive during ~30-45s deep reasoning.
 */
export async function generateSoulPortraitStream(
  env: Partial<Bindings>,
  profile: ProfileDataResponse,
  locale: string,
  onEvent: (event: SoulStreamEvent) => void
): Promise<SoulPortraitResult> {
  if (profile.meta?.includesPrivate !== false) {
    throw new Error("Soul generation requires a public profile");
  }
  const apiKey = env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("DEEPSEEK_API_KEY is not configured");
  }

  const model = env.AI_MODEL_SOUL?.trim() || env.AI_MODEL_FLASH?.trim() || DEFAULT_SOUL_MODEL;
  const evidence = buildSoulEvidencePayload(profile);
  const startTime = Date.now();

  onEvent({ type: "status", phase: "connecting", elapsedMs: 0 });

  const lockKey = getSoulLockKey(profile.identity.login, locale);
  if (env.KV) {
    try {
      await env.KV.put(lockKey, "1", { expirationTtl: SOUL_LOCK_TTL_SECONDS });
    } catch {
      // Non-fatal
    }
  }

  try {
    const response = await fetch(DEEPSEEK_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        stream: true,
        thinking: { type: "enabled" },
        reasoning_effort: "high",
        max_tokens: SOUL_MAX_TOKENS,
        messages: [
          { role: "system", content: SOUL_SYSTEM_PROMPT },
          {
            role: "user",
            content: `请基于以下真实 GitHub 行为档案，严格遵循「尊严感与分享欲 + 全球经典 × 文风随片走 + 四层递进不复读」原则，输出严格 JSON：\n\n${JSON.stringify(evidence, null, 2)}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      const errText = (await response.text()).slice(0, 240);
      throw new Error(`DeepSeek API error ${response.status}: ${errText}`);
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error("DeepSeek stream body unavailable");
    }

    const decoder = new TextDecoder();
    let buffer = "";
    let contentAcc = "";
    let lastHeartbeat = startTime;
    let currentPhase: "thinking" | "composing" = "thinking";

    onEvent({ type: "status", phase: "thinking", elapsedMs: Date.now() - startTime });

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;

        try {
          const chunk = JSON.parse(payload) as {
            choices?: Array<{
              delta?: { content?: string; reasoning_content?: string };
            }>;
          };
          const delta = chunk.choices?.[0]?.delta;
          if (!delta) continue;

          if (delta.content) {
            contentAcc += delta.content;
            if (currentPhase !== "composing") {
              currentPhase = "composing";
              onEvent({
                type: "status",
                phase: "composing",
                elapsedMs: Date.now() - startTime,
              });
              lastHeartbeat = Date.now();
            }
          }

          const now = Date.now();
          if (now - lastHeartbeat >= 2000) {
            onEvent({
              type: "status",
              phase: currentPhase,
              elapsedMs: now - startTime,
            });
            lastHeartbeat = now;
          }
        } catch {
          // Ignore malformed SSE chunks
        }
      }
    }

    const result = normalizeSoulResponse(
      contentAcc,
      profile.identity.login,
      locale,
      model
    );

    await saveCachedSoulPortrait(env.KV, result);
    onEvent({ type: "done", result });
    return result;
  } finally {
    if (env.KV) {
      try {
        await env.KV.delete(lockKey);
      } catch {
        // Non-fatal
      }
    }
  }
}
