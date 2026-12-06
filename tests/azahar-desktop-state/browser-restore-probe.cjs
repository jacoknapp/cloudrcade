const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const build = process.argv[2];
if (!build) throw new Error('Pass the full-core build directory.');
const assets = {
  '/gaemboy3ds.js': 'text/javascript',
  '/gaemboy3ds.wasm': 'application/wasm',
  '/gaemboy3ds.data': 'application/octet-stream',
};
const pageSource = `<script>
  const worker = new Worker('/probe.js');
  worker.onmessage = event => console.log(event.data);
  worker.onerror = event => console.error(event.message);
</script>`;
const workerSource = `
  self.Module = {
    mainScriptUrlOrBlob: new URL('/gaemboy3ds.js', location.href).href,
    print: line => postMessage(line),
    printErr: line => postMessage(line),
  };
  importScripts('/gaemboy3ds.js');
`;

const server = http.createServer((req, res) => {
  const headers = {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
  };
  if (req.url === '/') {
    return res.writeHead(200, { ...headers, 'Content-Type': 'text/html' }).end(pageSource);
  }
  if (req.url === '/probe.js') {
    return res.writeHead(200, { ...headers, 'Content-Type': 'text/javascript' }).end(workerSource);
  }
  if (!Object.hasOwn(assets, req.url)) return res.writeHead(404).end();
  const name = path.join(build, 'bin/Release', path.basename(req.url));
  if (!fs.existsSync(name)) return res.writeHead(404).end();
  res.writeHead(200, { ...headers, 'Content-Type': assets[req.url], 'Content-Length': fs.statSync(name).size });
  fs.createReadStream(name).pipe(res);
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  for (const [engine, options] of [
    [chromium, { executablePath: process.env.CHROME, args: ['--no-sandbox'] }],
    [webkit, { executablePath: process.env.WEBKIT }],
  ]) {
    const browser = await engine.launch(options);
    try {
      const page = await browser.newPage();
      const observed = [];
      page.on('console', event => observed.push(event.text()));
      page.on('pageerror', error => observed.push(error.message));
      const restored = page.waitForEvent('console', {
        predicate: event => /^Official desktop CST restored into WebAssembly and presented [1-9][0-9]* further frames$/
          .test(event.text()),
        timeout: 30000,
      }).catch(error => { throw new Error(observed.join('\n') || error.message, { cause: error }); });
      await page.goto('http://127.0.0.1:' + server.address().port);
      assert(await page.evaluate(() => crossOriginIsolated));
      console.log(engine.name(), browser.version(), (await restored).text());
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => server.close());
