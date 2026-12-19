import { analyze, type Hints } from './stripSlicer';
self.onmessage = ({
  data,
}: MessageEvent<{ pixels: Uint8ClampedArray; width: number; height: number; hints: Hints }>) => {
  self.postMessage(analyze(data.pixels, data.width, data.height, data.hints));
};
