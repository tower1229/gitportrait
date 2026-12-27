import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import type { FaceRequest } from "@/lib/portrait/face-regions";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock("@mediapipe/tasks-vision");
  vi.resetModules();
});

it("Face Landmarker 版本固定，专用 Worker 只允许同源模型和 WebAssembly", () => {
  const model = readFileSync("src/client/assets/face_landmarker.task");
  expect(createHash("sha256").update(model).digest("hex"))
    .toBe("64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff");
  const headers = readFileSync("public/_headers", "utf8");
  const [main, worker] = headers.split("/assets/face.worker-*.js");
  expect(main).not.toContain("wasm-unsafe-eval");
  expect(worker).toContain("! Content-Security-Policy");
  expect(worker).toContain("script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'");
  expect(worker).not.toContain("'unsafe-eval'");
});

it("初始化失败时清除失败的模型，重新加载成功后单图推理异常不影响后续任务", async () => {
  const detect = vi.fn()
    .mockReturnValueOnce({ faceLandmarks: [[{ x: 0.3, y: 0.2 }, { x: 0.6, y: 0.46 }]] })
    .mockImplementationOnce(() => { throw new Error("unsupported"); })
    .mockReturnValueOnce({ faceLandmarks: [[{ x: 0.1, y: 0.4 }, { x: 0.2, y: 0.6 }]] });
  const create = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ detect });
  vi.doMock("@mediapipe/tasks-vision", () => ({
    FaceLandmarker: {
      FACE_LANDMARKS_FACE_OVAL: [{ start: 0 }, { start: 1 }],
      createFromOptions: create,
    },
  }));
  const postMessage = vi.fn();
  const scope = { postMessage } as { postMessage: typeof postMessage; onmessage: (e: { data: FaceRequest }) => Promise<void> };
  vi.stubGlobal("self", scope);
  await import("@/lib/portrait/face.worker");
  for (const id of [0, 1, 2, 3]) {
    const bitmap = { width: 478, height: 640, close: vi.fn() } as unknown as ImageBitmap;
    await scope.onmessage({ data: { id, bitmap } });
    expect(bitmap.close).toHaveBeenCalledOnce();
  }
  expect(create).toHaveBeenCalledTimes(2);
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      wasmLoaderPath: expect.stringMatching(/^\/[^/].*\.js/),
      wasmBinaryPath: expect.stringMatching(/^\/[^/].*\.wasm/),
      crossOriginStorage: false,
    }),
    expect.objectContaining({
      baseOptions: { delegate: "CPU", modelAssetPath: expect.stringMatching(/^\/[^/].*\.task/) },
      runningMode: "IMAGE",
    }),
  );
  expect(postMessage.mock.calls).toEqual([
    [{ id: 0, faces: null }],
    [{ id: 1, faces: [{ left: 0.3, top: 0.2, right: 0.6, bottom: 0.46 }] }],
    [{ id: 2, faces: null }],
    [{ id: 3, faces: [{ left: 0.1, top: 0.4, right: 0.2, bottom: 0.6 }] }],
  ]);
});
