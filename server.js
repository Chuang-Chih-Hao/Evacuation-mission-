import http from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const pages = new Map([
  ['/', ['text/html', 'index.html']], ['/style.css', ['text/css', 'style.css']],
  ['/teacher', ['text/html', 'teacher.html']], ['/student', ['text/html', 'student.html']]
]);
export function createServer() {
  return http.createServer((req, res) => {
    const path = (req.url || '/').split('?')[0];
    const send = (status, type, body) => {
      res.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (!['GET','HEAD'].includes(req.method)) return send(405,'text/plain','Method not allowed');
    if (path === '/health') return send(200,'application/json', JSON.stringify({ status: 'ok', version: '0.1.0', commit: process.env.RENDER_GIT_COMMIT || null }));
    const page = pages.get(path);
    if (!page) return send(404,'text/plain','找不到頁面');
    send(200,page[0],readFileSync(new URL('./public/' + page[1], import.meta.url)));
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createServer();
  server.listen(Number(process.env.PORT || 3000),'0.0.0.0', () => console.log('Evacuation Mission ready on port', server.address().port));
  process.on('SIGTERM', () => server.close());
}
