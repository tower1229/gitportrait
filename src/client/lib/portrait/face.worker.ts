import { FaceLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";
import modelAssetPath from "../../assets/face_landmarker.task?url";
import { detectRegions, faceRegion, type FaceRequest, type FaceResult } from "./face-regions";

let task: Promise<FaceLandmarker> | undefined;

async function locate(bitmap: ImageBitmap) {
  const detector = await (task ??= FaceLandmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath, crossOriginStorage: false },
    {
      baseOptions: { modelAssetPath, delegate: "CPU" },
      runningMode: "IMAGE",
      numFaces: 3,
    },
  ).catch(error => {
    // Do not cache a rejected model load while other jobs are still pending.
    task = undefined;
    throw error;
  }));
  return detectRegions(bitmap, source => detector.detect(source).faceLandmarks
    .map(mesh => faceRegion(mesh, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL))
    .filter(face => face !== null));
}

self.onmessage = async ({ data: { id, bitmap } }: MessageEvent<FaceRequest>) => {
  try {
    const faces = await locate(bitmap);
    self.postMessage({ id, faces } satisfies FaceResult);
  } catch {
    self.postMessage({ id, faces: null } satisfies FaceResult);
  } finally {
    bitmap.close();
  }
};
