import assert from "node:assert/strict";

type Variant = "merged" | "neutral" | "topic";
type Question = { type: "noul"; instructions: string } |
  { type: "choice"; instructions: string; criteria: Record<string, string> };
type Topic = {
  choice: string;
  confidence: number;
  probabilities: Record<string, number>;
  topic: string;
};

const model = "gemini-decision-2";
const positions = Array.from({ length: 32 }, (_, i) => i + 1);
const labels: Record<string, string> = {
  mountains: "山岳", forest: "林木", desert: "沙漠", coast_sea: "海岸", river_waterfall: "河瀑",
  snow_ice: "冰雪", fields_meadow: "田野", stars_night_sky: "星空", lake: "湖泊", canyon: "峡谷",
  fog_clouds: "云雾", sunrise_sunset: "晨昏", aurora: "极光", architecture: "建筑",
  flowers: "花卉", animals: "动物", other: "其他",
};
const subjects = Object.keys(labels);
const topicQuestion = "Pick the dominant photographic subject or scenery, ignoring the text and graphics. Use other if none fits.";
const neutralRubric = "Judge each labeled Chinese photo poster independently as a complete design for a premium gallery. The label immediately precedes its image. Be selective. Treat wildlife, flowers, architecture, landscapes and other subjects equally. Ignore the placeholder avatar and deliberately softened margins. Reward beautiful light, clean composition and typography working with the subject. Reject accidental blur, obstructed subjects, clutter and awkward cuts.";
const landscapeRubric = "Judge each labeled Chinese landscape poster independently for a premium gallery. The label immediately precedes its image. Be selective. Ignore gray avatar dots and judge the visible scenery, not the deliberately softened margins. Real mist is valid. Reject accidental blur, empty backgrounds and awkward cuts.";
const neutralChecks = [
  "Excellent crisp photograph of any subject?",
  "Well framed with an intact focal subject or convincing depth?",
  "Striking light, atmosphere or a memorable moment?",
  "Harmonious colors throughout?",
  "Type and layout integrated without covering the main subject?",
  "Distinctive and worth sharing?",
];
const landscapeChecks = [
  "Excellent crisp landscape photograph?",
  neutralChecks[1],
  "Evocative atmospheric scenery?",
  neutralChecks[3],
  "Type and layout integrated without covering the main scenery?",
  neutralChecks[5],
];
const differences = landscapeChecks.flatMap((q, j) => q === neutralChecks[j] ? [] : [j]);

function validateVariant(variant: Variant) {
  assert(variant === "merged" || variant === "neutral" || variant === "topic", "未知评分版本");
}

export function buildDecision(images: Buffer[], variant: Variant) {
  validateVariant(variant);
  assert(images.length === positions.length, "需要 32 张图");
  const landscape = variant === "topic";
  const input: object[] = [{ type: "text", text: landscape ? landscapeRubric : neutralRubric }];
  const questions: Record<string, Question> = {};
  for (const i of positions) {
    const image = images[i - 1];
    assert(Buffer.isBuffer(image) && image.length, "图片无效");
    input.push({ type: "text", text: "P" + i }, {
      type: "image", mime_type: "image/jpeg", resolution: "low", data: image.toString("base64"),
    });
    (landscape ? landscapeChecks : neutralChecks).forEach((q, j) => {
      questions[`p${i}_${j}`] = { type: "noul", instructions: `P${i}: ${q}` };
    });
  }
  // Preserve the original control requests down to JSON property order.
  for (const i of positions) {
    questions["topic" + i] = {
      type: "choice", instructions: `P${i}: ${topicQuestion}`,
      criteria: Object.fromEntries(subjects.map(key => [key, ""])),
    };
  }
  if (variant === "merged") {
    for (const i of positions) {
      for (const j of differences) {
        questions[`landscape${i}_${j}`] = { type: "noul", instructions: `P${i}: ${landscapeChecks[j]}` };
      }
    }
  }
  return { model, input, questions };
}

function record(value: unknown): asserts value is Record<string, unknown> {
  assert(value && typeof value === "object" && !Array.isArray(value), "Decision 响应结构无效");
}

function probability(value: unknown) {
  assert(typeof value === "number" && value >= 0 && value <= 1, "概率无效");
  return value;
}

function parseTopic(answer: unknown): Topic {
  record(answer);
  const { choice, probabilities } = answer;
  const confidence = probability(answer.confidence);
  assert(typeof choice === "string" && subjects.includes(choice), "未知题材");
  record(probabilities);
  assert(Object.keys(probabilities).length === subjects.length, "题材数量不符");
  const values: Record<string, number> = {};
  for (const key of subjects) {
    assert(Object.hasOwn(probabilities, key), "题材缺失");
    values[key] = probability(probabilities[key]);
  }
  const scores = Object.values(values);
  assert(Math.abs(scores.reduce((sum, p) => sum + p, 0) - 1) < 0.001, "题材概率和无效");
  assert(values[choice] === Math.max(...scores) && Math.abs(values[choice] - confidence) < 0.001,
    "题材选择或置信度不符");
  return { choice, confidence, probabilities: values, topic: labels[choice] };
}

export function parseDecision(response: unknown, variant: Variant): {
  neutral?: number[][]; landscape?: number[][]; topics: Topic[];
} {
  validateVariant(variant);
  record(response);
  if ("model" in response) {
    assert(response.model === model || response.model === "models/" + model, "Decision 模型不符");
  }
  const { answers } = response;
  record(answers);
  const count = neutralChecks.length + 1 + (variant === "merged" ? differences.length : 0);
  assert(Object.keys(answers).length === positions.length * count, "答案数量不符");
  const answer = (key: string) => {
    assert(Object.hasOwn(answers, key), "答案缺失");
    const value = answers[key];
    record(value);
    return value;
  };
  const topics = positions.map(i => parseTopic(answer("topic" + i)));
  const scores = positions.map(i =>
    neutralChecks.map((_, j) => probability(answer(`p${i}_${j}`).noul)));
  if (variant === "topic") return { landscape: scores, topics };
  if (variant === "neutral") return { neutral: scores, topics };
  const landscape = scores.map((row, i) => {
    const copy = [...row];
    for (const j of differences) copy[j] = probability(answer(`landscape${i + 1}_${j}`).noul);
    return copy;
  });
  return { neutral: scores, landscape, topics };
}
