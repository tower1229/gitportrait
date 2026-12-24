import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { buildDecision, parseDecision } from "./decision";

const images = Array.from({ length: 32 }, (_, i) => Buffer.from([i]));
const neutral = buildDecision(images, "neutral");
const topic = buildDecision(images, "topic");
const merged = buildDecision(images, "merged");
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

test("control requests preserve the original JSON order and rubric", () => {
  assert.equal(digest(topic), "08435e4610709ec236721b5af9bed93cd79d6291504e5c0fa4505bbe5efa1899");
  assert.equal(digest(neutral), "1c9af91d54da5c594c8233b31013ef7f3b84ee7c0f915618c6e5d7944dc1fe26");
  assert.equal(Object.keys(topic.questions).length, 224);
  assert.equal(Object.keys(neutral.questions).length, 224);
  assert.notEqual(digest(buildDecision([...images].reverse(), "neutral")), digest(neutral));
  assert.throws(() => buildDecision(images.slice(1), "topic"));
  assert.throws(() => buildDecision([...images, images[0]], "merged"));
  assert.throws(() => buildDecision([Buffer.alloc(0), ...images.slice(1)], "neutral"));
});

test("merged appends exactly three landscape checks per poster after the neutral request", () => {
  assert.equal(merged.model, "gemini-decision-2");
  assert.deepEqual(merged.input, neutral.input);
  assert.equal(merged.input.length, 65);
  const entries = Object.entries(merged.questions);
  assert.equal(entries.length, 320);
  assert.deepEqual(entries.slice(0, 224), Object.entries(neutral.questions));
  assert.deepEqual(entries.slice(224), images.flatMap((_, i) =>
    [0, 2, 4].map(j => [`landscape${i + 1}_${j}`, topic.questions[`p${i + 1}_${j}`]])));
});

function fixture(request = merged) {
  const answers: Record<string, unknown> = {};
  Object.entries(request.questions).forEach(([key, q], i) => {
    if (q.type === "noul") {
      answers[key] = { noul: i / 319 };
    } else {
      const probabilities = Object.fromEntries(Object.keys(q.criteria).map(k => [k, 0]));
      const choice = key === "topic32" ? "snow_ice" : "other";
      probabilities[choice] = 0.75;
      probabilities.lake = 0.25;
      answers[key] = { choice, confidence: 0.75, probabilities };
    }
  });
  return Object.fromEntries(Object.entries(answers).reverse());
}

test("scores use poster and check indices, sharing the three identical answers", () => {
  const result = parseDecision({ answers: fixture(), model: "models/" + merged.model }, "merged");
  assert.equal(result.topics.length, 32);
  assert.equal(result.topics[0].topic, "其他");
  assert.equal(result.topics[31].topic, "冰雪");
  assert.equal(result.topics[31].confidence, 0.75);
  assert.equal(result.topics[31].probabilities.lake, 0.25);
  assert.deepEqual(result.neutral, images.map((_, i) =>
    [0, 1, 2, 3, 4, 5].map(j => (6 * i + j) / 319)));
  assert.deepEqual(result.landscape, images.map((_, i) =>
    [224 + i * 3, i * 6 + 1, 225 + i * 3, i * 6 + 3, 226 + i * 3, i * 6 + 5].map(n => n / 319)));
  assert.deepEqual(parseDecision({ answers: fixture(neutral) }, "neutral"),
    { neutral: result.neutral, topics: result.topics });
  assert.deepEqual(parseDecision({ answers: fixture(topic), model: topic.model }, "topic"),
    { landscape: result.neutral, topics: result.topics });
});

test("invalid models, answer keys, counts and numeric scores fail closed", () => {
  const answers = fixture();
  assert.throws(() => parseDecision({ answers, model: "unknown" }, "merged"));
  assert.throws(() => parseDecision({ answers }, "topic"));
  assert.throws(() => parseDecision({ answers: fixture(neutral) }, "merged"));
  assert.throws(() => parseDecision({ answers: { ...answers, extra: {} } }, "merged"));
  for (const key of ["topic2", "p32_5", "landscape4_0"]) {
    const renamed = { ...answers, typo: answers[key] };
    Reflect.deleteProperty(renamed, key);
    assert.throws(() => parseDecision({ answers: renamed }, "merged"));
  }
  for (const noul of [NaN, Infinity, -0.01, 1.01, "1", undefined]) {
    assert.throws(() => parseDecision({ answers: { ...answers, landscape1_4: { noul } } }, "merged"));
  }
});

test("topic selection requires all labels, normalized probabilities and a maximal choice", () => {
  const answers = fixture();
  const q = merged.questions.topic1;
  assert(q.type === "choice");
  const scores = Object.fromEntries(Object.keys(q.criteria).map(k => [k, 0]));
  const probabilities = { ...scores, other: 0.75, lake: 0.25 };
  const valid = { choice: "other", confidence: 0.75, probabilities };
  const renamed = { ...probabilities, typo: 0 };
  Reflect.deleteProperty(renamed, "forest");
  for (const patch of [
    { choice: "missing" }, { confidence: 1.1 }, { confidence: 0.7 },
    { choice: "lake", confidence: 0.25 }, { probabilities: renamed },
    { probabilities: { ...probabilities, lake: 0.2 } },
    { probabilities: { ...probabilities, lake: -0.01, forest: 0.26 } },
    { probabilities: { ...probabilities, lake: NaN } },
  ]) {
    const topic1 = { ...valid, ...patch };
    assert.throws(() => parseDecision({ answers: { ...answers, topic1 } }, "merged"));
  }
});
