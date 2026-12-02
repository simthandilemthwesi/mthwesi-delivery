import 'zone.js/dist/zone-node';
import { ngExpressEngine } from '@angular/ssr';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import bootstrap from './src/main.server';

const serverDistFolder = dirname(fileURLToPath(import.meta.url));
const browserDistFolder = resolve(serverDistFolder, '../browser');
const indexHtml = join(serverDistFolder, 'index.html');

const app = express();

app.engine('html', ngExpressEngine({ bootstrap }));

app.set('view engine', 'html');
app.set('views', browserDistFolder);

app.get('*.*', express.static(browserDistFolder, { maxAge: '1y' }));

app.get('*', (req, res) => {
  res.render('index', { req, providers: [{ provide: 'REQUEST', useValue: req }, { provide: 'RESPONSE', useValue: res }] });
});

function run(): void {
  const port = process.env['PORT'] || 4000;
  app.listen(port, () => {
    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

run();
export default app;
