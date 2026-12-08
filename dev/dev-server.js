// Vorschau am Computer: node dev/dev-server.js, dann http://127.0.0.1:8090 öffnen.
//
// Lädt service/service.js wie TizenBrew in einer vm-Sandbox, aber mit einem
// nachgebauten `tizen`-Objekt. Die Oberfläche spricht so mit dem echten Dienst.
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const vm = require('vm');

const PREVIEW_PORT = 8090;
const ROOT = path.resolve(__dirname, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png'
};

const FAKE_APPS = [
  ['3201812017479', 'MagentaTV'], ['111299001912', 'YouTube'], ['3201907018807', 'Netflix'], ['3201910019365', 'Prime Video'],
  ['3201901017640', 'Disney+'], ['3201807016597', 'ARD Mediathek'], ['3201807016598', 'ZDFmediathek'],
  ['3201606009684', 'Spotify'], ['org.tizen.browser', 'Internet'], ['org.tizen.gallery', 'Galerie'],
  ['org.tizen.e-manual', 'e-Manual'], ['org.tizen.hidden-service', 'Versteckter Dienst', false],
  ['xvvl3S1bvH.TizenBrewStandalone', 'TizenBrew', true, 'xvvl3S1bvH']
].map(([id, name, show = true, packageId = id.split('.')[0]]) => ({ id, name, show, packageId, iconPath: '' }));

const fakeTizen = {
  application: {
    getAppInfo: () => ({ id: 'xvvl3S1bvH.TizenBrewStandalone', packageId: 'xvvl3S1bvH' }),
    getAppsInfo: (ok) => setTimeout(() => ok(FAKE_APPS), 10),
    launch: (id, ok) => {
      console.log('[vorschau] launch', id);
      setTimeout(ok, 10);
    }
  }
};

const sandbox = { require, console, tizen: fakeTizen, module: { exports: {} } };
vm.runInContext(fs.readFileSync(path.join(ROOT, 'service/service.js'), 'utf8'), vm.createContext(sandbox));

http.createServer((req, res) => {
  if (req.url === '/') {
    res.writeHead(302, { Location: '/app/index.html' });
    return res.end();
  }
  const urlPath = req.url.split('?')[0];
  const file = path.join(ROOT, path.normalize(urlPath));
  if (!file.startsWith(path.join(ROOT, 'app'))) {
    res.writeHead(404);
    return res.end();
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PREVIEW_PORT, '127.0.0.1', () => {
  console.log(`[vorschau] http://127.0.0.1:${PREVIEW_PORT}  (Pfeiltasten, Enter, Enter halten oder m für Optionen, Esc)`);
});
