// Renders one loop of an animated SVG to PNG frames by stepping every animation to an exact time.
const { chromium } = require('playwright');
(async()=>{
  const [,, file, outDir, loopMs, frames, size] = process.argv;
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +size, height: +size }, deviceScaleFactor: 1 });
  await p.goto('file://' + file);
  await p.waitForTimeout(300);
  for (let i = 0; i < +frames; i++) {
    const t = (i * +loopMs) / +frames;
    await p.evaluate((t) => { document.getAnimations().forEach(a => { a.pause(); a.currentTime = t; }); }, t);
    await p.screenshot({ path: `${outDir}/f${String(i).padStart(3,'0')}.png`, omitBackground: true });
  }
  await b.close();
})();
