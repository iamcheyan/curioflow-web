import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { accessVerifier } from './access.mjs';
import { AdminError, githubArchive, validId } from './store.mjs';

const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const style = `*{box-sizing:border-box}body{margin:0;background:#f6f3eb;color:#24241f;font:16px/1.55 system-ui,sans-serif}main{max-width:860px;padding:1.4rem 1rem 4rem;margin:auto}header,nav,.actions{display:flex;align-items:center;flex-wrap:wrap;gap:.7rem}header{justify-content:space-between;border-bottom:1px solid #d9d5ca;padding-bottom:1rem}h1,h2{font-family:Georgia,"Songti SC",serif;line-height:1.2}h1{font-size:clamp(2rem,6vw,3rem);margin:1.5rem 0 .4rem}h2{font-size:1.35rem;margin:.3rem 0 .65rem;overflow-wrap:anywhere}p{margin:.5rem 0 1rem}a{color:#863e30;text-underline-offset:3px}nav{margin:1rem 0}.action,button,nav a{display:inline-flex;min-height:44px;align-items:center;padding:.45rem .75rem;border:1px solid #bfb7a8;border-radius:.25rem;color:inherit;background:transparent;text-decoration:none;font:inherit;cursor:pointer}nav [aria-current],.primary{background:#863e30;color:#fff;border-color:#863e30}.danger{color:#9a3527}.row{padding:1rem 0;border-bottom:1px solid #d9d5ca;scroll-margin-top:1rem}.row:target{outline:2px solid #863e30;outline-offset:4px}.meta{font-size:.84rem;color:#615b50}.notice{padding:.75rem;background:#efe5d8}.actions form{margin:0}`;
function page(content, publicUrl) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>管理阅读档案 · Curioflow</title><style>${style}</style><main><header><a href="${escape(publicUrl)}">← 公开阅读档案</a><a href="/cdn-cgi/access/logout">退出登录</a></header>${content}</main></html>`;
}
const field = (name, value) => `<input type="hidden" name="${name}" value="${escape(value)}">`;
const rowKey = row => `${row.kind}-${row.id}`;
const form = (row, action, label, status = 'all', extra = '') => `<form action="/change" method="post">${field('kind', row.kind)}${field('id', row.id)}${field('action', action)}${field('status', status)}${extra}<button class="${action === 'delete' ? 'primary' : ''}" type="submit">${label}</button></form>`;
const filters = { all: '全部', unread: '待读', read: '读过' };
const filter = value => Object.hasOwn(filters, value) ? value : 'all';

export function createAdminServer({ origin, publicUrl, authenticate, archive }) {
  const expected = new URL(origin);
  if (expected.protocol !== 'https:' || expected.origin !== origin) throw new Error('Expected an HTTPS admin origin');
  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const send = (status, content, html = false) => {
      res.writeHead(status, { 'Content-Type': `${html ? 'text/html' : 'text/plain'}; charset=utf-8` });
      res.end(content);
    };
    try {
      if (req.headers.host !== expected.host || !await authenticate(req.headers['cf-access-jwt-assertion'])) {
        send(403, '需要通过 Cloudflare Access 登录。'); return;
      }
      if (!req.url?.startsWith('/') || req.url.startsWith('//')) throw new AdminError(400, '无效请求。');
      const url = new URL(req.url, origin);
      if (url.origin !== origin) throw new AdminError(400, '无效请求。');
      if (req.method === 'POST' && url.pathname === '/change') {
        if (req.headers.origin !== origin || !/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw new AdminError(403, '请从管理页面提交操作。');
        const chunks = [];
        let size = 0;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > 4096) throw new AdminError(413, '请求过大。');
          chunks.push(chunk);
        }
        const fields = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
        const action = fields.get('action');
        if (action === 'delete' && fields.get('confirm') !== 'yes') throw new AdminError(400, '请先确认删除。');
        const result = await archive.mutate({ kind: fields.get('kind'), id: fields.get('id'), action });
        const destination = new URLSearchParams({ status: filter(fields.get('status')), result: result.changed ? 'saved' : 'unchanged' });
        res.writeHead(303, { Location: `/?${destination}` }); res.end(); return;
      }
      if (req.method !== 'GET' || !['/', '/delete'].includes(url.pathname)) { send(404, '页面不存在。'); return; }
      const rows = await archive.list();
      const status = filter(url.searchParams.get('status'));
      const kind = url.searchParams.get('kind'), id = url.searchParams.get('id');
      const selected = validId(kind,id) && rows.find(row => row.kind === kind && row.id === id);
      if (url.pathname === '/delete') {
        if (!selected) throw new AdminError(404, '文章已移除或不存在。');
        send(200, page(`<h1>确认删除</h1><p>《${escape(selected.title)}》会从公开档案移除。Git 历史仍会保留此前的内容。</p><div class="actions">${form(selected, 'delete', '确认删除文章', status, field('confirm','yes'))}<a class="action" href="/?status=${status}">取消</a></div>`, publicUrl), true); return;
      }
      const list = rows.filter(row => status === 'all' || status === row.read_state);
      if (selected && list.includes(selected)) { list.splice(list.indexOf(selected), 1); list.unshift(selected); }
      const navigation = Object.entries(filters).map(([key, label]) => `<a href="/?status=${key}"${key === status ? ' aria-current="page"' : ''}>${label} ${rows.filter(row => key === 'all' || row.read_state === key).length}</a>`).join('');
      const result = url.searchParams.get('result');
      const notice = result === 'saved' ? '<p class="notice" role="status">已提交到 GitHub。公开阅读页会在 Pages 发布后更新。</p>' : result === 'unchanged' ? '<p class="notice" role="status">文章已处于这个状态。</p>' : '';
      const entries = list.map(row => {
        const deletion = new URLSearchParams({ kind: row.kind, id: row.id, status });
        const read = row.read_state === 'read';
        return `<article class="row" id="${escape(rowKey(row))}"><div class="meta">${read ? '已读' : '待读'} · ${escape(row.source)}</div><h2>${escape(row.title)}</h2><div class="actions">${form(row, read ? 'unread' : 'read', read ? '标为待读' : '标为已读', status)}<a class="action danger" href="/delete?${escape(deletion)}">删除</a></div></article>`;
      }).join('');
      send(200, page(`<h1>管理阅读档案</h1>${notice}<nav aria-label="阅读状态">${navigation}</nav>${entries || '<p>这个分类还没有文章。</p>'}`, publicUrl), true);
    } catch (error) {
      if (!req.complete) req.resume();
      const status = error instanceof AdminError ? error.status : 502;
      const message = error instanceof AdminError ? error.message : '管理服务暂时无法连接档案，请稍后重试。';
      send(status, page(`<h1>操作未完成</h1><p role="alert">${escape(message)}</p><a href="/">返回管理页</a>`, publicUrl), true);
    }
  });
}

async function gitCredential() {
  const result = promisify(execFile)('git', ['-c', 'core.askPass=', 'credential', 'fill'], { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: 5000 });
  result.child.stdin.on('error', () => {});
  result.child.stdin.end('protocol=https\nhost=github.com\n\n');
  const prefix = 'pass' + 'word=';
  const value = (await result).stdout.split('\n').find(line => line.startsWith(prefix))?.slice(prefix.length);
  if (!value) throw new Error('No GitHub credential');
  return value;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const e = process.env;
  const authenticate = accessVerifier({ issuer: e.ACCESS_ISSUER, audience: e.ACCESS_AUDIENCE, email: e.ADMIN_EMAIL });
  const archive = githubArchive({ repo: e.ARCHIVE_REPO, branch: e.ARCHIVE_BRANCH || 'main', token: gitCredential });
  const server = createAdminServer({ origin: e.ADMIN_ORIGIN, publicUrl: new URL(e.ARCHIVE_URL).href, authenticate, archive });
  server.listen(39292, '127.0.0.1', () => console.log('Curioflow archive administration is listening on loopback.'));
}
