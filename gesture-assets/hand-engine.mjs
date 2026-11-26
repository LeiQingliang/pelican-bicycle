import { FilesetResolver, GestureRecognizer } from './vision_bundle.mjs';

// The classifier can label the back of an open hand as "None". Its detected
// finger joints still give an orientation-independent test for an extended palm.
function extendedPalm(points) {
  if (!points || points.length !== 21) return false;
  const straight = [5, 9, 13, 17].filter(i => {
    const base = points[i], middle = points[i+1], tip = points[i+3];
    const ax = middle.x-base.x, ay=middle.y-base.y, az=middle.z-base.z;
    const bx = tip.x-middle.x, by=tip.y-middle.y, bz=tip.z-middle.z;
    const norm = Math.hypot(ax,ay,az)*Math.hypot(bx,by,bz);
    return norm>0 && (ax*bx+ay*by+az*bz)/norm>0.78;
  });
  return straight.length === 4;
}

export async function createHandEngine() {
  const wasmRoot = new URL('./wasm/', import.meta.url);
  const fileset = await FilesetResolver.forVisionTasks(wasmRoot.href.replace(/\/$/, ''));
  const options = {
    baseOptions: {
      modelAssetPath: new URL('./gesture_recognizer.task', import.meta.url).href,
      delegate: 'CPU'
    },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: 0.52,
    minHandPresenceConfidence: 0.52,
    minTrackingConfidence: 0.55
  };
  if (typeof document === 'undefined') options.canvas = new OffscreenCanvas(16, 16);
  const model = await GestureRecognizer.createFromOptions(fileset, options);
  return {
    read(frame, timestamp) {
      const result = model.recognizeForVideo(frame, timestamp);
      const hand = result.landmarks[0];
      const gesture = result.gestures[0]?.[0];
      if (!hand || !gesture) return null;
      // Average wrist and knuckle positions so finger movement cannot steer by itself.
      const palmX = (hand[0].x + hand[5].x + hand[9].x + hand[13].x + hand[17].x) / 5;
      if ((gesture.categoryName === 'None' || gesture.score < 0.59) && extendedPalm(result.worldLandmarks[0])) {
        return {x: 1 - palmX, pose: 'Open_Palm', score: 0.75};
      }
      return {x: 1 - palmX, pose: gesture.categoryName, score: gesture.score};
    },
    close() { model.close(); }
  };
}
