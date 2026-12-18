import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision';
import type { HandFrameInput } from './gestureAnalyzer';

let recognizer: GestureRecognizer | null = null;

type WorkerInbound =
  | { type: 'INIT'; baseUrl: string }
  | { type: 'FRAME'; bitmap: ImageBitmap; timestamp: number }
  | { type: 'CLOSE' };

self.onmessage = async (event: MessageEvent<WorkerInbound>) => {
  const msg = event.data;

  if (msg.type === 'INIT') {
    try {
      const wasmUrl = `${msg.baseUrl}/mediapipe/wasm`;
      const modelUrl = `${msg.baseUrl}/mediapipe/models/gesture_recognizer.task`;
      const vision = await FilesetResolver.forVisionTasks(wasmUrl);

      let delegate: 'GPU' | 'CPU' = 'GPU';
      try {
        recognizer = await GestureRecognizer.createFromOptions(vision, {
          baseOptions: { modelAssetPath: modelUrl, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 4,
          minHandDetectionConfidence: 0.52,
          minHandPresenceConfidence: 0.52,
          minTrackingConfidence: 0.5,
        });
      } catch {
        delegate = 'CPU';
        recognizer = await GestureRecognizer.createFromOptions(vision, {
          baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numHands: 4,
        });
      }

      self.postMessage({ type: 'READY', delegate });
    } catch (err) {
      self.postMessage({
        type: 'ERROR',
        message: err instanceof Error ? err.message : 'Worker 初始化失败',
      });
    }
    return;
  }

  if (msg.type === 'FRAME') {
    const { bitmap, timestamp } = msg;
    try {
      if (!recognizer) {
        self.postMessage({ type: 'RESULT', hands: [], inferMs: 0 });
        return;
      }
      const t0 = performance.now();
      const result = recognizer.recognizeForVideo(bitmap, timestamp);
      const inferMs = performance.now() - t0;

      const hands: HandFrameInput[] = (result.landmarks || []).map((lms, idx) => ({
        landmarks: lms.map((p) => ({ x: p.x, y: p.y, z: p.z })),
        categoryName: result.gestures?.[idx]?.[0]?.categoryName ?? 'None',
        categoryScore: result.gestures?.[idx]?.[0]?.score ?? 0,
      }));

      self.postMessage({ type: 'RESULT', hands, inferMs });
    } catch (err) {
      self.postMessage({
        type: 'ERROR',
        message: err instanceof Error ? err.message : '推理异常',
      });
    } finally {
      // CRITICAL: always free GPU/bitmap memory immediately!
      bitmap.close();
    }
    return;
  }

  if (msg.type === 'CLOSE') {
    recognizer?.close();
    recognizer = null;
  }
};
