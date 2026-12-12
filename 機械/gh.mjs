// 機械用の GitHub の呼び出し(設計書_使いながら直すAI 15-2)。
// - 行き先は https://api.github.com/repos/<この置き場>/ の下だけ(ほかの道は作れない)
// - 鍵は呼ぶ側が環境の値から渡す。字に出さない。送り直しはしない(1 回だけ)
// - 戻りは決まった形だけ(GitHub の返事をそのまま外に出さない)
import { kindOf, ownerOnly } from '../見張り.mjs';

// 段「全部」で書いてよい道(見張りの checkAll の守りと同じ)
const allPathOk = (p) => typeof p === 'string' && p !== '' && !p.includes('..') && !p.includes('\\') && !p.startsWith('/') && !/^[A-Za-z]:/.test(p) && !p.includes('\0') && !ownerOnly(p) && !/(^|\/)\.git(\/|$)/.test(p) && !/(^|\/)node_modules\//.test(p) && !/(^|\/)\.env/.test(p);

const API = 'https://api.github.com';
const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const NUM = (n) => Number.isInteger(n) && n > 0 && n < 1e9;
const SHA = /^[0-9a-f]{40}$/;
const LABEL = /^[a-z0-9:-]{1,40}$/;
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})(?:\[bot\])?$/;
const FILE = /^[a-z0-9-]{1,60}\.ya?ml$/;
const TAG = /^kobo-ban-\d{8}-\d{4}$/;
const BRANCH = /^[A-Za-z0-9._/-]{1,120}$/;
const WORK_BRANCH = /^claude\/issue-[0-9]{1,9}-[0-9]{1,20}$/;
// GitHub の返事から指紋を取る(形が違えば止まる)
const shaOf = (d) => { const s = String(d?.sha || ''); if (!SHA.test(s)) throw new Error('指紋の形'); return s; };
export const MAX_RUN_PAGES = 10; // 1 日 1000 回まで数える。超えたら門は止まる(閉じる側に倒す)

export class GhError extends Error {
  constructor(status, what) { super(`GitHub が ${status} を返しました(${what})`); this.status = status; }
}

export function makeGh({ token, repo, fetchFn = globalThis.fetch, timeoutMs = 20000 } = {}) {
  if (typeof token !== 'string' || token.length < 20) throw new Error('機械の鍵がありません');
  if (typeof repo !== 'string' || !REPO.test(repo) || repo.split('/').some((s) => s === '.' || s === '..')) throw new Error('置き場の名前の形が違います');
  const base = `${API}/repos/${repo}`;
  async function call(method, sub, body, okStatus = []) {
    if (typeof sub !== 'string' || !sub.startsWith('/') || sub.includes('..') || /[\s#]/.test(sub)) throw new Error('道の形が違います');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let res;
    try {
      res = await fetchFn(base + sub, {
        method,
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: ctl.signal,
      });
    } finally { clearTimeout(timer); }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if ((res.status >= 200 && res.status < 300) || okStatus.includes(res.status)) return { status: res.status, data };
    throw new GhError(res.status, `${method} ${sub.split('?')[0]}`);
  }
  const user = (u) => ({ login: String(u?.login || ''), type: String(u?.type || '') });
  const pullOf = (p) => ({
    number: p.number, state: p.state, user: user(p.user), merged: !!p.merged,
    head: { sha: p.head?.sha || '', ref: p.head?.ref || '', repo: p.head?.repo?.full_name || '' },
    base: { ref: p.base?.ref || '', repo: p.base?.repo?.full_name || '' },
    body: typeof p.body === 'string' ? p.body : '',
  });
  return {
    repo,
    async permission(login) {
      if (!LOGIN.test(login || '')) return 'none';
      const r = await call('GET', `/collaborators/${encodeURIComponent(login)}/permission`, null, [404]);
      return r.status === 404 ? 'none' : String(r.data?.permission || 'none');
    },
    async issue(n) {
      if (!NUM(n)) throw new Error('番号の形');
      const { data } = await call('GET', `/issues/${n}`);
      return { number: data.number, state: data.state, user: user(data.user), body: typeof data.body === 'string' ? data.body : '', isPull: !!data.pull_request, labels: (data.labels || []).map((l) => String(l?.name || l)) };
    },
    async comments(n) {
      if (!NUM(n)) throw new Error('番号の形');
      const out = [];
      for (let page = 1; page <= 5; page++) {
        const { data } = await call('GET', `/issues/${n}/comments?per_page=100&page=${page}`);
        const list = Array.isArray(data) ? data : [];
        for (const c of list) out.push({ id: c.id, body: typeof c.body === 'string' ? c.body : '', user: user(c.user), created_at: String(c.created_at || '') });
        if (list.length < 100) break;
      }
      return out;
    },
    // 決まった時刻(ISO・秒まで)から後に作られた欄(申し出を除く)を新しい順に。5 ページ(500 個)を超えたら tooMany(閉じる側に倒す。点検 M-3)
    async issuesCreatedSince(iso) {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(String(iso))) throw new Error('時刻の形');
      const out = [];
      for (let page = 1; page <= 5; page++) {
        const { data } = await call('GET', `/issues?state=all&sort=created&direction=desc&per_page=100&page=${page}`);
        const list = Array.isArray(data) ? data : [];
        for (const i of list) {
          if (String(i.created_at || '') < iso) return out;
          if (!i.pull_request) out.push({ number: i.number, body: typeof i.body === 'string' ? i.body : '', created_at: String(i.created_at || '') });
        }
        if (list.length < 100) return out;
      }
      const e = new Error('欄が多すぎて読みきれません'); e.tooMany = true; throw e;
    },
    async comment(n, body) {
      if (!NUM(n) || typeof body !== 'string' || body.length > 3000) throw new Error('書きこみの形');
      await call('POST', `/issues/${n}/comments`, { body });
    },
    async removeLabel(n, name) {
      if (!NUM(n) || !LABEL.test(name)) throw new Error('印の形');
      await call('DELETE', `/issues/${n}/labels/${encodeURIComponent(name)}`, null, [404]);
    },
    async closeIssue(n) { if (!NUM(n)) throw new Error('番号の形'); await call('PATCH', `/issues/${n}`, { state: 'closed' }); },
    async runs(file, { createdFrom, headSha, status } = {}) {
      if (!FILE.test(file)) throw new Error('決まりの名前の形');
      let q = '?per_page=100';
      if (status) { if (!['queued', 'in_progress', 'waiting'].includes(status)) throw new Error('状態の形'); q += `&status=${status}`; }
      if (createdFrom) q += `&created=${encodeURIComponent('>=' + createdFrom)}`;
      if (headSha) { if (!SHA.test(headSha)) throw new Error('指紋の形'); q += `&head_sha=${headSha}`; }
      const all = [];
      for (let page = 1; ; page++) {
        const { data } = await call('GET', `/actions/workflows/${file}/runs${q}&page=${page}`);
        const list = data?.workflow_runs || [];
        all.push(...list);
        if (list.length < 100) break;
        if (page >= MAX_RUN_PAGES) { const e = new Error('実行の記録が多すぎて数えきれません'); e.tooMany = true; throw e; }
      }
      return all.map((r) => ({ id: r.id, status: r.status, conclusion: r.conclusion, created_at: String(r.created_at || ''), head_sha: r.head_sha, event: r.event, actor: String(r.triggering_actor?.login || r.actor?.login || '') }));
    },
    async jobs(runId) {
      if (!(Number.isSafeInteger(runId) && runId > 0)) throw new Error('番号の形'); // 実行の番号は 10 億を超える
      const { data } = await call('GET', `/actions/runs/${runId}/jobs?per_page=50`);
      return (data?.jobs || []).map((j) => ({ name: String(j.name || ''), status: j.status, conclusion: j.conclusion }));
    },
    async pulls() {
      const { data } = await call('GET', '/pulls?state=open&per_page=100');
      return (Array.isArray(data) ? data : []).map(pullOf);
    },
    async pull(n) { if (!NUM(n)) throw new Error('番号の形'); return pullOf((await call('GET', `/pulls/${n}`)).data); },
    async merge(n, sha) {
      if (!NUM(n) || !SHA.test(sha)) throw new Error('形');
      const r = await call('PUT', `/pulls/${n}/merge`, { sha, merge_method: 'squash' }, [405, 409]);
      return r.status === 200 && r.data?.merged ? { ok: true, sha: String(r.data.sha || '') } : { ok: false, status: r.status };
    },
    async updateBranch(n, sha) {
      if (!NUM(n) || !SHA.test(sha)) throw new Error('形');
      const r = await call('PUT', `/pulls/${n}/update-branch`, { expected_head_sha: sha }, [422]);
      return r.status === 202 ? { ok: true } : { ok: false, status: r.status };
    },
    async closePull(n) { if (!NUM(n)) throw new Error('番号の形'); await call('PATCH', `/pulls/${n}`, { state: 'closed' }); },
    async branchSha(name) {
      if (!BRANCH.test(name)) throw new Error('枝の形');
      return String((await call('GET', `/branches/${encodeURIComponent(name)}`)).data?.commit?.sha || '');
    },
    async tag(name, sha) {
      if (!TAG.test(name) || !SHA.test(sha)) throw new Error('形');
      const r = await call('POST', '/git/refs', { ref: `refs/tags/${name}`, sha }, [422]);
      return r.status === 201;
    },
    // ---- 出す係が、git のコマンドを使わずに commit を作る口(設計書 18-4・18-16) ----
    async hasBranch(name) {
      if (!WORK_BRANCH.test(name)) throw new Error('枝の形');
      return (await call('GET', `/git/ref/heads/${name}`, null, [404])).status !== 404;
    },
    // その枝から出た申し出の番号(閉じた物も)。無ければ 0
    async pullOfBranch(name) {
      if (!WORK_BRANCH.test(name)) throw new Error('枝の形');
      const { data } = await call('GET', `/pulls?state=all&head=${encodeURIComponent(`${repo.split('/')[0]}:${name}`)}&per_page=5`);
      const p = (Array.isArray(data) ? data : []).find((x) => x?.head?.ref === name);
      return p && NUM(p.number) ? p.number : 0;
    },
    async treeOf(sha) {
      if (!SHA.test(sha)) throw new Error('指紋の形');
      return shaOf((await call('GET', `/git/commits/${sha}`)).data?.tree);
    },
    async createBlob(buf) {
      if (!Buffer.isBuffer(buf) || buf.length > 400 * 1024) throw new Error('中身の形');
      return shaOf((await call('POST', '/git/blobs', { content: buf.toString('base64'), encoding: 'base64' })).data);
    },
    // 書ける道は段 1 の形だけ。段「全部」(all)の時は、機械と守り・git・部品・環境の値のほか(呼ぶ側が見張りに当てたあとでも、ここでもう一度見る)
    async createTree(baseTree, files, all = false) {
      const okPath = (p) => (all ? allPathOk(p) : Boolean(kindOf(p)));
      if (!SHA.test(baseTree) || !Array.isArray(files) || files.length < 1 || files.length > (all ? 20 : 10) || files.some((f) => !okPath(f?.path) || !SHA.test(f?.sha))) throw new Error('形');
      const tree = files.map((f) => ({ path: f.path, mode: '100644', type: 'blob', sha: f.sha }));
      return shaOf((await call('POST', '/git/trees', { base_tree: baseTree, tree })).data);
    },
    async createCommit({ message, tree, parent }) {
      if (typeof message !== 'string' || !message || message.length > 100 || !SHA.test(tree) || !SHA.test(parent)) throw new Error('形');
      return shaOf((await call('POST', '/git/commits', { message, tree, parents: [parent] })).data);
    },
    // 新しい枝を作るだけ(今ある枝は動かさない)。作れる名前は AI の直しの枝の形だけ
    async createBranch(name, sha) {
      if (!WORK_BRANCH.test(name) || !SHA.test(sha)) throw new Error('枝の形');
      await call('POST', '/git/refs', { ref: `refs/heads/${name}`, sha });
    },
    async createPull({ title, head, body }) {
      if (typeof title !== 'string' || title.length > 100 || !BRANCH.test(head) || typeof body !== 'string' || body.length > 2000) throw new Error('形');
      return pullOf((await call('POST', '/pulls', { title, head, base: 'main', body, maintainer_can_modify: false })).data);
    },
  };
}
