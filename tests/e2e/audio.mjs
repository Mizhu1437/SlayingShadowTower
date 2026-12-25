// 只载入游戏的Web Audio模块，独立测量两条总线，避免游戏画面帧率影响采样。
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', open: false, hmr: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch();
  const p = await browser.newPage();
  await p.route('**/probe.html', route => route.fulfill({contentType:'text/html', body:'<button>start</button>'}));
  await p.goto(server.resolvedUrls.local[0] + 'probe.html');
  await p.evaluate(async () => {
    const { sfx } = await import('/src/ui/audio.ts');
    const { prefs, savePrefs } = await import('/src/ui/preferences.ts');
    const taps = [];
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination) {
        const tap = this.context.createAnalyser();
        tap.fftSize = 4096;
        connect.call(this, tap);
        taps.push(tap);
      }
      return connect.call(this, destination, ...args);
    };
    document.querySelector('button').onclick = () => sfx.unlock();
    window.measure = async (sound, music) => {
      Object.assign(prefs, { sound, music });
      savePrefs();
      const wait = n => new Promise(done => setTimeout(done, n));
      await wait(1100);
      const peak = [0, 0], samples = new Float32Array(4096);
      sfx.clear();
      for (let i=0; i<18; i++) {
        await wait(50);
        taps.forEach((tap, index) => {
          tap.getFloatTimeDomainData(samples);
          for (const value of samples) peak[index] = Math.max(peak[index], Math.abs(value));
        });
      }
      return peak;
    };
  });
  await p.click('button');
  const effects = await p.evaluate(() => window.measure(70, 0));
  const music = await p.evaluate(() => window.measure(0, 40));
  console.log({effects, music});
  assert.ok(effects[0] > .001 && effects[1] < .00001);
  assert.ok(music[1] > .001 && music[0] < .00001);
} finally {
  await browser?.close();
  await server.close();
}
