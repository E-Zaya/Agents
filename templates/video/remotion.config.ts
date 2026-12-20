import fs from 'node:fs';
import {Config} from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setOverwriteOutput(true);
Config.setCodec('h264');
Config.setCrf(16);
Config.setPixelFormat('yuv420p');

// A cloud container has no Chrome that Remotion can download, so point it at the one that is there.
// On a Mac or PC leave REMOTION_BROWSER empty and Remotion fetches its own headless shell on the first render.
const browser = process.env.REMOTION_BROWSER ?? '/opt/pw-browsers/chromium';
if (fs.existsSync(browser)) {
  Config.setBrowserExecutable(browser);
  Config.setChromeMode('chrome-for-testing');
}
