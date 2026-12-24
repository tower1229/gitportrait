// Temporarily disabled image imports to avoid Sharp module issues
// import PreviewLinktree from "@/public/preview/linktree.png";
// import PreviewContribute from "@/public/preview/contribute.png";
// import PreviewFlomo from "@/public/preview/flomo.jpg";
// import PreviewMultiDimension from "@/public/preview/multidimension.jpg";
// import PreviewActivity from "@/public/preview/activity.png";
// import PreviewDimension from "@/public/preview/dimension.jpg";
// import PreviewStatistics from "@/public/preview/statistics.jpg";

// 模板类型定义
export type TemplateType =
  | "linktree"
  | "contribute"
  | "flomo"
  | "multidimension"
  | "activity"
  | "dimension"
  | "statistics"
  | "ai-portrait"
  | "github-profile";

// 模板配置接口
export interface TemplateConfig {
  name: string;
  description: string;
  color: string;
  image: any;
  value: TemplateType;
  tag?: string;
}

// 不在模板选择列表中显示的模板配置（但仍保留在系统中供其他功能使用）
const HIDDEN_TEMPLATES: TemplateConfig[] = [
  {
    name: "多维评分",
    description:
      "通过四个维度展示你的技术特长",
    image: "/preview/multidimension.jpg",
    value: "multidimension",
    color: "bg-blue-100 text-blue-800",
  },
];

// 统一的模板配置数据（用于模板选择界面）
export const TEMPLATES: TemplateConfig[] = [
  {
    name: "个人链接",
    description:
      "展示个人主页和社交链接",
    image: "/preview/linktree.png",
    value: "linktree",
    color: "bg-indigo-100 text-indigo-800",
  },
  {
    name: "贡献记录",
    description:
      "通过贡献日历展示你的开发记录",
    image: "/preview/contribute.png",
    value: "contribute",
    color: "bg-emerald-100 text-emerald-800",
  },
  {
    name: "开发手记",
    description:
      "用笔记样式展示你的开发数据",
    image: "/preview/flomo.jpg",
    value: "flomo",
    color: "bg-rose-100 text-rose-800",
  },
  {
    name: "AI 画像",
    description: "展示 AI 生成的开发者画像",
    image: "/preview/ai-portrait.png",
    tag: "AI",
    value: "ai-portrait",
    color: "bg-cyan-100 text-cyan-800",
  },
  {
    name: "活跃度",
    description:
      "展示你的 GitHub 活动和贡献",
    image: "/preview/activity.png",
    value: "activity",
    color: "bg-purple-100 text-purple-800",
  },
  {
    name: "能力分布",
    description:
      "比较多个维度的能力和贡献",
    image: "/preview/dimension.jpg",
    value: "dimension",
    color: "bg-pink-100 text-pink-800",
  },
  {
    name: "数据统计",
    description:
      "汇总你的 GitHub 贡献数据",
    image: "/preview/statistics.jpg",
    value: "statistics",
    color: "bg-green-100 text-green-800",
  },
  {
    name: "GitHub 主页",
    description:
      "用 GitHub 主页样式展示贡献、成就和仓库",
    image: "/preview/github-profile.png",
    value: "github-profile",
    color: "bg-gray-100 text-gray-800",
  },
];

// 从数组生成的映射对象，用于快速查找（包含所有模板，包括隐藏的）
export const TEMPLATE_CONFIGS: Record<TemplateType, TemplateConfig> = [
  ...TEMPLATES,
  ...HIDDEN_TEMPLATES,
].reduce((acc, template) => {
  acc[template.value] = template;
  return acc;
}, {} as Record<TemplateType, TemplateConfig>);

// 工具函数
export function getTemplateConfig(templateType: string): TemplateConfig | null {
  return TEMPLATE_CONFIGS[templateType as TemplateType] || null;
}

export function getTemplateName(templateType: string): string {
  return TEMPLATE_CONFIGS[templateType as TemplateType]?.name || "未知模板";
}

export function isValidTemplateType(
  templateType: string
): templateType is TemplateType {
  return templateType in TEMPLATE_CONFIGS;
}
