import { clearClassClavisSession, establishClassClavisSession, requestLicensedApplicationLaunch, verifyClassClavisSession } from "./classclavis-session.js";

// ClassAcervo — administra, num repositório do GitHub, os cursos publicados no GitHub Pages
// (os que o ClassAtelier envia em "Curso e GitHub…"). Página estática: fala direto com a API do
// GitHub a partir do navegador; o token fica só na sessão (ou neste navegador, se você pedir).
const APP_NAME = "ClassAcervo";
const APP_VERSION = "1.10.0"; // Versionamento Semântico; igual ao número em index.html e CHANGELOG.md
const CLASSPUENTE_URL = "https://rgbittencourt.github.io/classpuente/public/";
const CLASSELECHOS_URL = "https://rgbittencourt.github.io/classelenchos/";
const API = "https://api.github.com";
const MARKER = "gerado-pelo-classacervo";
const CADERNO_CONFIG = "caderno.classacervo.json";

const S = {
  authorized: false, classClavisSession: null, accessError: "",
  token: "", owner: "", repo: "", branch: "",
  conn: null,            // { owner, repo, branch, canPush }
  head: null,            // { commit, tree }
  files: new Map(),      // caminho -> { sha, size, mode }
  dirs: new Set(),       // todas as pastas ("" não entra)
  pages: undefined,      // undefined = ainda não consultado, null = desligado, objeto = ligado
  courses: [],           // [{ path, title, lessons:[{n,file,title}], size, files }]
  titles: new Map(),     // sha do index.html -> título
  view: "cursos", selected: "", open: new Set(), openLessons: new Set(),
  checked: new Set(),    // itens marcados na árvore (exclusão em lote)
  loadedAt: null,
  lastChange: new Map(), // pasta -> { date, message, sha } (último commit que mexeu nela)
  build: undefined,      // último build do GitHub Pages: { status, commit, updated, error } | null
  online: new Map(),     // endereço -> { ok, status, lastModified, at } (resultado do "Testar links")
  testing: new Set(),    // cursos com teste em andamento
  thumbs: true,          // miniaturas dos cursos ligadas
  loading: false, error: ""
};

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const enc = (p) => p.split("/").map(encodeURIComponent).join("/");
const sizeOf = (n) => n < 1024 ? n + " B" : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB";
const pad2 = (n) => String(n).padStart(2, "0");
const dirname = (p) => p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "";
const basename = (p) => p.slice(p.lastIndexOf("/") + 1);

/* ───────────── API do GitHub ───────────── */
function friendly(status, message) {
  if (status === 401) return "O GitHub não aceitou o token (inválido ou expirado). Gere outro e tente de novo.";
  if (status === 403) return "O token não tem permissão para isso. Ele precisa de Contents (leitura e escrita) e Pages no repositório. " + (message || "");
  if (status === 404) return "Não encontrei o repositório, a branch ou o caminho. Confira conta e nome, e se o token tem acesso a este repositório.";
  if (status === 409 || status === 422) return "O repositório mudou enquanto você trabalhava. Clique em Recarregar e repita a ação. " + (message || "");
  return "Erro do GitHub (" + status + "): " + (message || "sem detalhes");
}
async function api(path, { method = "GET", body } = {}) {
  await requireClassClavisAccess(method !== "GET");
  let res;
  try {
    res = await fetch(API + path, {
      method,
      cache: "no-store", // a API do GitHub envia max-age=60: sem isso o navegador reutiliza a leitura antiga
      headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + S.token, "X-GitHub-Api-Version": "2022-11-28", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (e) { throw new Error("Sem conexão com o GitHub. Verifique a internet e tente de novo."); }
  if (!res.ok) {
    let message = "";
    try { message = (await res.json()).message || ""; } catch (e) { /* sem corpo */ }
    const err = new Error(friendly(res.status, message)); err.status = res.status; throw err;
  }
  return res.status === 204 ? null : res.json();
}

async function requireClassClavisAccess(force = false) {
  try {
    S.classClavisSession = await verifyClassClavisSession(S.classClavisSession, fetch, { force });
    return true;
  } catch (error) {
    clearClassClavisSession();
    S.authorized = false; S.classClavisSession = null;
    S.accessError = error?.message === "application_not_licensed"
      ? "Sua licença do ClassAcervo foi revogada ou encerrada."
      : "A sessão do ClassAcervo está ausente ou venceu.";
    document.body.classList.add("classclavis-pending", "classclavis-denied");
    render();
    throw new Error(S.accessError);
  }
}
const repoPath = () => `/repos/${encodeURIComponent(S.conn.owner)}/${encodeURIComponent(S.conn.repo)}`;
const b64text = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

/* ───────────── carregar o repositório ───────────── */
async function loadRepo() {
  const base = repoPath();
  const ref = await api(`${base}/git/ref/heads/${enc(S.conn.branch)}`);
  const commit = await api(`${base}/git/commits/${ref.object.sha}`);
  const tree = await api(`${base}/git/trees/${commit.tree.sha}?recursive=1`);
  S.head = { commit: ref.object.sha, tree: commit.tree.sha, truncated: !!tree.truncated };
  S.files = new Map(); S.dirs = new Set();
  for (const e of tree.tree) {
    if (e.type !== "blob") continue;
    S.files.set(e.path, { sha: e.sha, size: e.size || 0, mode: e.mode || "100644" });
    let d = dirname(e.path);
    while (d) { S.dirs.add(d); d = dirname(d); }
  }
  try { S.pages = await api(`${base}/pages`); } catch (e) { S.pages = e.status === 404 ? null : S.pages === undefined ? null : S.pages; }
  await detectCourses();
  S.loadedAt = new Date();
  S.online = new Map(); S.lastChange = new Map(); S.build = undefined;
  loadPublishInfo(); // em segundo plano: datas das alterações e situação do GitHub Pages
  if (!S.treeInit) { S.treeInit = true; for (const d of S.dirs) if (!d.includes("/")) S.open.add(d); } // 1ª leitura: abre as pastas de cima, a árvore não parece vazia
  for (const p of [...S.checked]) if (!S.files.has(p) && !S.dirs.has(p)) S.checked.delete(p);
}

// Curso = pasta com index.html e ao menos uma aula-NN.html (o que o ClassAtelier publica).
async function detectCourses() {
  const found = [];
  for (const dir of S.dirs) {
    if (!S.files.has(dir + "/index.html")) continue;
    // Aulas = os outros .html da pasta (o nome pode ser qualquer um: aula-01.html, semana-03-….html…)
    const htmls = [...S.files.keys()].filter((p) => dirname(p) === dir && /\.html?$/i.test(p) && basename(p).toLowerCase() !== "index.html");
    if (!htmls.length) continue;
    let size = 0, count = 0;
    for (const [p, f] of S.files) if (p.startsWith(dir + "/")) { size += f.size; count += 1; }
    found.push({ path: dir, title: "", lessons: [], files: count, size, htmls, broken: [], unlisted: [] });
  }
  found.sort((a, b) => a.path.localeCompare(b.path, "pt-BR"));
  S.courses = found;
  await Promise.all(found.map(async (c) => {
    const info = await courseInfo(c.path);
    c.title = info.title;
    c.indexSha = info.sha;
    const weeks = weeksFromProjects(c.path); // [{week, slug}]
    const used = new Set(); const lessons = []; c.broken = [];
    const nameSlug = (f) => slugify(basename(f).replace(/\.html?$/i, "").replace(/^(aula|semana)[-_ ]?0*\d+[-_ ]?/i, ""));
    // 1) na ordem do índice: o arquivo existe? se não, procura o que tem o mesmo título no nome
    for (const e of info.entries) {
      let file = c.path + "/" + e.href;
      let fixable = false;
      if (!S.files.has(file) || used.has(file)) {
        file = "";
        const sl = slugify(e.label);
        if (sl) file = c.htmls.find((f) => !used.has(f) && !info.entries.some((x) => c.path + "/" + x.href === f) && (nameSlug(f).includes(sl) || (nameSlug(f) && sl.includes(nameSlug(f))))) || "";
        c.broken.push({ href: e.href, label: e.label, target: file ? basename(file) : "" });
        fixable = !!file;
      }
      if (file) { used.add(file); lessons.push({ file, title: e.label, fromIndex: !fixable }); }
    }
    // 2) arquivos que o índice não cita
    for (const f of c.htmls.slice().sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }))) {
      if (used.has(f)) continue;
      used.add(f); c.unlisted.push(basename(f));
      const pretty = basename(f).replace(/\.html?$/i, "").replace(/^(aula|semana)[-_ ]?0*\d+[-_ ]?/i, "").replace(/[-_]+/g, " ").trim();
      lessons.push({ file: f, title: pretty ? pretty.charAt(0).toUpperCase() + pretty.slice(1) : "", unlisted: true });
    }
    const taken = new Set();
    lessons.forEach((l, k) => {
      l.n = k + 1;
      const fm = /semana[-_ ]?0*(\d+)/i.exec(basename(l.file));
      const sl = slugify(l.title);
      const w = sl && weeks.find((x) => x.slug && !taken.has(x.path) && (sl.startsWith(x.slug) || x.slug.startsWith(sl)));
      if (w) taken.add(w.path);
      l.project = w || null; // arquivo de projeto desta aula (projetos/AulaNN-… ou SemanaNN-…)
      l.week = fm ? Number(fm[1]) : (w ? w.week : 0);
      l.weekKind = fm ? "Semana" : (w ? w.kind : "Semana");
    });
    c.lessons = lessons;
    c.caderno = await readCadernoConfig(c);
  }));
}

async function readCadernoConfig(course) {
  const path = `${course.path}/${CADERNO_CONFIG}`;
  const meta = S.files.get(path);
  const empty = { version: 1, lessons: {} };
  if (!meta) return empty;
  try {
    const blob = await api(`${repoPath()}/git/blobs/${meta.sha}`);
    const parsed = JSON.parse(b64text(blob.content));
    return { version: 1, lessons: parsed && typeof parsed.lessons === "object" ? parsed.lessons : {} };
  } catch (e) { return empty; }
}

function cadernoEntry(course, lesson) {
  return course.caderno?.lessons?.[basename(lesson.file)] || {};
}
const slugify = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
// Os arquivos em projetos/ se chamam SemanaNN-título-ClassAtelier.json (ou AulaNN-…, em curso organizado por aulas): dali sai o número de cada aula.
// (A semana NÃO é o número do aula-NN.html: aula-01 pode ser a Semana 3 se o curso começa nela.)
function weeksFromProjects(dir) {
  const out = [];
  for (const p of S.files.keys()) {
    if (dirname(p) !== dir + "/projetos") continue;
    const m = /^(Semana|Aula)(\d+)-(.+)-ClassAtelier\.json$/i.exec(basename(p));
    if (m) out.push({ week: Number(m[2]), slug: slugify(m[3]), kind: /^aula$/i.test(m[1]) ? "Aula" : "Semana", prefix: m[1], digits: m[2].length, rest: m[3], path: p });
  }
  return out;
}
const isGenericLabel = (t) => !t || /^aula\s*0*\d*$/i.test(t.trim());
const htmlText = (raw) => String(raw || "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
// O index.html do curso é a fonte do que o site mostra: título do curso e o título de cada aula.
async function courseInfo(dir) {
  const f = S.files.get(dir + "/index.html");
  const info = { title: basename(dir), entries: [], html: "", sha: f ? f.sha : "" };
  if (!f) return info;
  if (S.titles.has(f.sha)) return S.titles.get(f.sha);
  try {
    const blob = await api(`${repoPath()}/git/blobs/${f.sha}`);
    const html = b64text(blob.content); info.html = html;
    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html); const tt = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    const clean = htmlText((h1 && h1[1]) || (tt && tt[1]));
    if (clean) info.title = clean;
    const re = /<a[^>]*href="([^"#?]+\.html?)"[^>]*>([\s\S]*?)<\/a>/gi; let m;
    while ((m = re.exec(html))) {
      let href = m[1]; if (/^[a-z]+:|^\//i.test(href) || href.startsWith("../")) continue;
      href = href.replace(/^\.\//, ""); if (href.includes("/")) continue;
      try { href = decodeURIComponent(href); } catch (e) { /* mantém */ }
      const st = /<strong[^>]*>([\s\S]*?)<\/strong>/i.exec(m[2]);
      let label = htmlText(st ? st[1] : m[2].replace(/<span[^>]*>[\s\S]*?<\/span>/gi, ""));
      if (isGenericLabel(label)) label = "";
      if (href.toLowerCase() !== "index.html") info.entries.push({ href, label });
    }
  } catch (e) { /* mantém o nome da pasta */ }
  S.titles.set(f.sha, info);
  return info;
}

/* ───────────── o que está publicado: datas, build do Pages e teste dos links ───────────── */
const fmtDate = (d) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) + " às " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
function ago(d, now = Date.now()) {
  const s = Math.max(0, Math.round((now - d.getTime()) / 1000));
  if (s < 90) return "agora há pouco";
  const m = Math.round(s / 60); if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `há ${h} h`;
  const days = Math.round(h / 24); if (days < 31) return days === 1 ? "ontem" : `há ${days} dias`;
  const mo = Math.round(days / 30); if (mo < 12) return mo === 1 ? "há 1 mês" : `há ${mo} meses`;
  const y = Math.round(days / 365); return y === 1 ? "há 1 ano" : `há ${y} anos`;
}
async function loadPublishInfo() {
  const stamp = S.head && S.head.commit; const base = repoPath();
  const jobs = S.courses.map(async (c) => {
    try {
      const list = await api(`${base}/commits?sha=${encodeURIComponent(S.conn.branch)}&path=${encodeURIComponent(c.path)}&per_page=1`);
      const k = list && list[0];
      if (k) S.lastChange.set(c.path, { date: new Date((k.commit.committer && k.commit.committer.date) || (k.commit.author && k.commit.author.date)), message: String(k.commit.message || "").split("\n")[0], sha: k.sha });
    } catch (e) { /* sem a data: o cartão só não mostra o chip */ }
  });
  jobs.push((async () => {
    if (!S.pages) { S.build = null; return; }
    try {
      const b = await api(`${base}/pages/builds/latest`);
      S.build = { status: b.status, commit: b.commit || "", updated: b.updated_at ? new Date(b.updated_at) : null, error: b.error && b.error.message || "" };
    } catch (e) { S.build = null; }
  })());
  await Promise.all(jobs);
  if (S.head && S.head.commit === stamp && S.conn && S.view === "cursos") renderMain();
}
// Situação do site publicado em relação ao que está no repositório.
function buildChip() {
  const b = S.build;
  if (S.pages === null) return "";
  if (b === undefined) return '<span class="chip"><span class="spinner small"></span>Conferindo o GitHub Pages…</span>';
  if (!b) return "";
  const when = b.updated ? ` ${ago(b.updated)}` : "";
  if (b.status === "errored") return `<span class="chip bad" title="${esc(b.error || "O GitHub Pages não conseguiu publicar.")}">Última publicação falhou${esc(when)}</span>`;
  if (b.status !== "built") return `<span class="chip warn" title="O GitHub Pages ainda está montando o site. Costuma levar de 1 a 2 minutos.">Publicando…</span>`;
  if (b.commit && S.head && b.commit !== S.head.commit) return `<span class="chip warn" title="O repositório tem alterações mais novas do que o site. O GitHub Pages ainda vai publicá-las (1 a 2 minutos).">Site um pouco atrás do repositório</span>`;
  return `<span class="chip ok" title="O site está com a última versão do repositório.${b.updated ? " Publicado em " + esc(fmtDate(b.updated)) + "." : ""}">Site em dia${esc(when)}</span>`;
}
async function probe(url) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(url, { method: "HEAD", cache: "no-store", signal: ctl.signal });
    const lm = res.headers.get("last-modified");
    return { ok: res.ok, status: res.status, lastModified: lm ? new Date(lm) : null, at: new Date() };
  } catch (e) { return { ok: false, status: 0, at: new Date() }; }
  finally { clearTimeout(timer); }
}
const courseUrls = (c) => [{ key: "index", url: siteUrl(c.path, true), label: "Página do curso" }, ...c.lessons.map((l) => ({ key: l.file, url: siteUrl(l.file), label: lessonLabel(l) }))];
async function testCourse(path) {
  const c = S.courses.find((x) => x.path === path); if (!c || S.testing.has(path)) return;
  S.testing.add(path); S.openLessons.add(path); renderMain();
  const urls = courseUrls(c);
  const out = await Promise.all(urls.map((u) => probe(u.url)));
  urls.forEach((u, i) => S.online.set(u.url, out[i]));
  S.testing.delete(path); renderMain();
  const bad = out.filter((r) => !r.ok).length;
  toast(bad ? `${bad} de ${out.length} link(s) não abriram. Veja a lista do curso.` : `Os ${out.length} links do curso estão no ar.`);
}
async function testAll() { for (const c of S.courses) await testCourse(c.path); }
function statusChip(url) {
  const r = S.online.get(url);
  if (!r) return "";
  if (r.ok) return `<span class="chip ok" title="Respondeu ${r.status} em ${esc(fmtDate(r.at))}${r.lastModified ? ". Versão no ar de " + esc(fmtDate(r.lastModified)) : ""}">No ar</span>`;
  if (r.status === 404) return `<span class="chip bad" title="O endereço respondeu 404 (não encontrado). Se você acabou de publicar, espere 1 a 2 minutos e teste de novo.">Não encontrada</span>`;
  if (r.status === 0) return `<span class="chip warn" title="Sem resposta: pode ser falta de conexão, o site privado ou um bloqueio do navegador.">Sem resposta</span>`;
  return `<span class="chip bad" title="O endereço respondeu com erro ${r.status}.">Erro ${r.status}</span>`;
}
function courseOnline(c) {
  const rs = courseUrls(c).map((u) => S.online.get(u.url));
  if (S.testing.has(c.path)) return '<span class="chip"><span class="spinner small"></span>Testando os links…</span>';
  if (rs.every((r) => !r)) return "";
  const ok = rs.filter((r) => r && r.ok).length;
  return ok === rs.length ? `<span class="chip ok">${ok} de ${rs.length} links no ar</span>` : `<span class="chip bad">${ok} de ${rs.length} links no ar</span>`;
}
function fitThumbs() {
  document.querySelectorAll(".thumb iframe").forEach((f) => { const w = f.parentElement.clientWidth; if (w) f.style.transform = `scale(${w / 1280})`; });
}

/* ───────────── links do site ───────────── */
function pagesBase() {
  const url = S.pages && S.pages.html_url;
  if (url) return url.endsWith("/") ? url : url + "/";
  const { owner, repo } = S.conn;
  return repo.toLowerCase() === (owner + ".github.io").toLowerCase() ? `https://${owner}.github.io/` : `https://${owner}.github.io/${repo}/`;
}
const siteUrl = (path, isDir) => pagesBase() + enc(path) + (isDir ? "/" : "");

/* ───────────── alterações em um único commit ───────────── */
async function commitChanges(entries, message) {
  const base = repoPath();
  const ref = await api(`${base}/git/ref/heads/${enc(S.conn.branch)}`);
  if (ref.object.sha !== S.head.commit) throw Object.assign(new Error("O repositório mudou desde a última leitura. Clique em Recarregar e repita a ação."), { status: 409 });
  const parent = await api(`${base}/git/commits/${ref.object.sha}`);
  const tree = await api(`${base}/git/trees`, { method: "POST", body: { base_tree: parent.tree.sha, tree: entries } });
  const commit = await api(`${base}/git/commits`, { method: "POST", body: { message, tree: tree.sha, parents: [ref.object.sha] } });
  await api(`${base}/git/refs/heads/${enc(S.conn.branch)}`, { method: "PATCH", body: { sha: commit.sha } });
  return { sha: commit.sha, url: `https://github.com/${S.conn.owner}/${S.conn.repo}/commit/${commit.sha}` };
}
const filesUnder = (dir) => [...S.files.entries()].filter(([p]) => p.startsWith(dir + "/"));
const isDirPath = (p) => S.dirs.has(p);

function validateDest(to, from) {
  let dest = String(to || "").trim().replace(/^\/+|\/+$/g, "").replace(/\/{2,}/g, "/");
  if (!dest) return { error: "Informe o novo caminho." };
  if (/[\\:*?"<>|]/.test(dest) || dest.split("/").some((s) => s === ".." || s === "." || s === ".git" || !s.trim())) return { error: "O caminho tem caracteres ou partes não permitidos." };
  if (/\s/.test(dest)) return { error: "Evite espaços: use hífens (ex.: pasta/curso-2026). Assim o link do Moodle fica limpo." };
  if (dest === from) return { error: "O novo caminho é igual ao atual." };
  if (from && (dest + "/").startsWith(from + "/")) return { error: "Não dá para mover uma pasta para dentro dela mesma." };
  if (S.files.has(dest) || S.dirs.has(dest)) return { error: "Já existe algo em «" + dest + "». Escolha outro caminho." };
  let up = dirname(dest);
  while (up) { if (S.files.has(up)) return { error: "«" + up + "» é um arquivo, não uma pasta." }; up = dirname(up); }
  return { dest };
}
function planMove(from, dest, keepOld) {
  const entries = [];
  const items = isDirPath(from) ? filesUnder(from) : [[from, S.files.get(from)]];
  for (const [p, f] of items) {
    const np = isDirPath(from) ? dest + p.slice(from.length) : dest;
    entries.push({ path: np, mode: f.mode, type: "blob", sha: f.sha });
    if (!keepOld) entries.push({ path: p, mode: f.mode, type: "blob", sha: null });
  }
  return entries;
}
const planDelete = (path) => (isDirPath(path) ? filesUnder(path) : [[path, S.files.get(path)]]).map(([p, f]) => ({ path: p, mode: f.mode, type: "blob", sha: null }));

/* ───────────── índice do site ───────────── */
async function buildIndexHtml(folder, courses, { title, subtitle }) {
  const rel = (c) => (folder ? c.path.slice(folder.length + 1) : c.path);
  const groups = new Map();
  for (const c of courses) { const g = dirname(rel(c)); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(c); }
  const keys = [...groups.keys()].sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b, "pt-BR")));
  const today = new Date().toLocaleDateString("pt-BR");
  const body = keys.map((g) => {
    const items = groups.get(g).map((c) => {
      const n = c.lessons.length;
      return `<li><a href="./${enc(rel(c))}/"><span class="t">${esc(c.title)}</span><span class="m">${n} aula${n === 1 ? "" : "s"}</span></a></li>`;
    }).join("");
    return `<section>${g ? `<h2>${esc(g.split("/").join(" / "))}</h2>` : ""}<ul>${items}</ul></section>`;
  }).join("\n");
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<!-- ${MARKER} -->
<title>${esc(title)}</title>
<style>
:root{--paper:#fbf6ee;--ink:#1c1a17;--mute:#7a7265;--line:#e6dcc8;--navy:#14213D;--coral:#bf4c34}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:760px;margin:0 auto;padding:56px 22px 72px}
.eyebrow{font:600 12px/1 system-ui;letter-spacing:.14em;text-transform:uppercase;color:var(--coral);margin:0 0 10px}
h1{font:600 clamp(30px,5vw,42px)/1.1 Georgia,"Times New Roman",serif;margin:0 0 8px;letter-spacing:-.01em}
.sub{color:var(--mute);margin:0 0 34px}
section{margin:0 0 30px}h2{font:600 13px/1.2 system-ui;letter-spacing:.08em;text-transform:uppercase;color:var(--mute);margin:0 0 10px;border-bottom:1px solid var(--line);padding-bottom:8px}
ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
a{display:flex;justify-content:space-between;align-items:center;gap:14px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px;text-decoration:none;color:var(--ink)}
a:hover{border-color:var(--navy)}a:focus-visible{outline:2px solid var(--coral);outline-offset:2px}
.t{font:600 19px/1.25 Georgia,"Times New Roman",serif}.m{font-size:13px;color:var(--mute);white-space:nowrap}
footer{margin-top:44px;font-size:13px;color:var(--mute);border-top:1px solid var(--line);padding-top:16px}
</style></head><body><main>
<p class="eyebrow">Cursos</p><h1>${esc(title)}</h1>${subtitle ? `<p class="sub">${esc(subtitle)}</p>` : `<p class="sub"></p>`}
${body || "<p>Nenhum curso publicado ainda.</p>"}
<footer>Índice gerado com ${APP_NAME} ${APP_VERSION} · desenvolvido pelos Profs. Rogério Bittencourt &amp; Luís Lindner, INOVALAB - IFSC (Câmpus Florianópolis–Continente) · atualizado em ${today}</footer>
</main></body></html>
`;
}

/* ───────────── interface ───────────── */
const ICONS = {
  folder: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/></svg>',
  file: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/></svg>',
  image: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/></svg>',
  code: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 8-5 4 5 4M16 8l5 4-5 4M14 5l-4 14"/></svg>'
};
const iconFor = (p) => /\.(png|jpe?g|gif|webp|svg|ico)$/i.test(p) ? ICONS.image : /\.(html?|css|js|json|md|xml|txt)$/i.test(p) ? ICONS.code : ICONS.file;

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600);
}
async function copy(text, okMsg = "Copiado.") {
  try { await navigator.clipboard.writeText(text); }
  catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e2) { /* sem permissão */ } ta.remove(); }
  toast(okMsg);
}

/* ───────────── instalar como aplicativo (PWA) ───────────── */
let installEvent = null;
const isStandalone = () => (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
window.addEventListener("beforeinstallprompt", (ev) => { ev.preventDefault(); installEvent = ev; renderTop(); });
window.addEventListener("appinstalled", () => { installEvent = null; renderTop(); toast("ClassAcervo instalado."); });
function installHelp() {
  const ua = navigator.userAgent || "";
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const firefox = /Firefox/.test(ua) && !android;
  const safariMac = !ios && /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua);
  const steps = ios ? ["Abra esta página no <b>Safari</b>.", "Toque no botão <b>Compartilhar</b> (o quadrado com a seta para cima).", "Escolha <b>Adicionar à Tela de Início</b> e confirme em <b>Adicionar</b>."]
    : android ? ["No <b>Chrome</b> (ou Edge/Samsung Internet), abra o menu <b>⋮</b>.", "Toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).", "Confirme em <b>Instalar</b>."]
    : safariMac ? ["No menu do Safari, abra <b>Arquivo</b>.", "Escolha <b>Adicionar ao Dock…</b> e confirme."]
    : firefox ? ["O Firefox no computador não instala aplicativos web.", "Abra esta página no <b>Chrome</b> ou no <b>Edge</b> e use o ícone de instalar na barra de endereço."]
    : ["No <b>Chrome</b> ou <b>Edge</b>, clique no ícone <b>Instalar</b> no fim da barra de endereço (um monitor com uma seta).", "Se não aparecer, abra o menu <b>⋮</b> e escolha <b>Instalar ClassAcervo…</b> (no Edge: <b>Aplicativos → Instalar este site como um aplicativo</b>)."];
  dialog({ title: "Instalar o ClassAcervo", body: `<p>O ClassAcervo vira um aplicativo com ícone próprio, que abre em janela sozinha. Funciona em computador, tablet e celular.</p><ol class="steps">${steps.map((t) => `<li>${t}</li>`).join("")}</ol><p class="hint">Instalar não muda nada no seu repositório. Para usar, continue precisando de internet e do token do GitHub.</p>`, actions: [{ label: "Fechar", kind: "primary", onClick: closeDialog }] });
}
async function actInstall() {
  if (installEvent) {
    const ev = installEvent; installEvent = null;
    try { await ev.prompt(); await ev.userChoice; } catch (e) { /* recusou */ }
    renderTop(); return;
  }
  installHelp();
}

function renderTop() {
  const mark = '<img src="./assets/classacervo-mark.svg" alt="" width="34" height="34">';
  let right = "";
  if (S.conn) {
    const pages = S.pages === undefined ? "" : S.pages
      ? `<a class="chip ok" href="${esc(pagesBase())}" target="_blank" rel="noopener"><span class="dot"></span>Pages ligado</a>`
      : `<button class="chip warn" data-act="enable-pages" title="Ligar o GitHub Pages neste repositório"><span class="dot"></span>Pages desligado · ligar</button>`;
    right = `<div class="conn-info"><code>${esc(S.conn.owner)}/${esc(S.conn.repo)}@${esc(S.conn.branch)}</code>${pages}${S.loadedAt ? `<span title="Hora da última leitura do repositório">lido às ${S.loadedAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>` : ""}</div>
      <button class="btn small" data-act="reload">Recarregar</button><button class="btn small ghost" data-act="logout">Sair</button>`;
  }
  $("#top").innerHTML = `<a class="brand" href="./" aria-label="${APP_NAME}">${mark}<span><span class="wordmark"><b>Class</b><i>Acervo</i></span><span class="tagline">cursos publicados no GitHub Pages · v${APP_VERSION}</span></span></a><span class="top-spacer"></span>${S.authorized && !isStandalone() ? `<button class="btn" data-act="install" title="Instalar o ClassAcervo como aplicativo neste aparelho">Instalar app</button>` : ""}<a class="btn" href="manual/index.html#acervo" target="_blank" rel="noopener" title="Manual Class: guia de uso do ClassAcervo (abre em outra aba, no capítulo do ClassAcervo)">Manual ↗</a><a class="btn" href="https://rgbittencourt.github.io/classatrium/" target="_blank" rel="noopener" title="Abrir o portal do Ecossistema Class">ClassAtrium ↗</a>${S.authorized ? `<a class="btn primary" data-licensed-app="classatelier" href="https://rgbittencourt.github.io/classatelier/" target="_blank" rel="noopener" title="Validar a licença e abrir o ClassAtelier em outra aba">Abrir ClassAtelier ↗</a>${right}` : ""}`;
}

function renderAccessGate() {
  $("#main").innerHTML = `<section class="connect access-gate">
    <img src="./assets/classacervo-mark.svg" alt="">
    <p class="eyebrow">ACESSO PROTEGIDO PELO CLASSCLAVIS</p>
    <h1>${S.accessError ? "Abra o ClassAcervo pelo ClassAtrium" : "Validando seu acesso…"}</h1>
    <p class="lead">${esc(S.accessError || "Aguarde enquanto o ClassClavis confirma sua identidade e sua licença.")}</p>
    <a class="access-gate-action access-gate-denial" href="https://rgbittencourt.github.io/classatrium/">Ir para o ClassAtrium →</a>
    <small class="hint access-gate-denial">Conhecer o endereço do ClassAcervo não concede acesso. O ClassAtrium libera somente as ferramentas incluídas na licença do professor.</small>
  </section>`;
}

function renderConnect() {
  $("#main").innerHTML = `<section class="connect">
    <h1>Seus cursos publicados, <i>num só lugar</i></h1>
    <p class="lead">Veja o que está no GitHub, renomeie, mova, duplique ou apague pastas de cursos, copie os links das aulas para o Moodle e gere uma página-índice do site.</p>
    <form class="panel" id="connect-form" autocomplete="off">
      ${S.error ? `<p class="err" role="alert">${esc(S.error)}</p>` : ""}
      <div class="row3">
        <label class="field"><span>Conta ou organização</span><input type="text" name="owner" value="${esc(S.owner)}" placeholder="sua-conta" required></label>
        <label class="field"><span>Repositório</span><input type="text" name="repo" value="${esc(S.repo)}" placeholder="seu-repositorio" required></label>
        <label class="field"><span>Branch (opcional)</span><input type="text" name="branch" value="${esc(S.branch)}" placeholder="principal" title="Deixe em branco para usar a branch principal."></label>
      </div>
      <label class="field"><span>Token do GitHub</span><input type="password" name="token" value="${esc(S.token)}" placeholder="github_pat_…" required><small>Token fine-grained só deste repositório, com Contents e Pages em leitura e escrita.</small></label>
      <label class="check"><input type="checkbox" name="remember" ${(localStorage.getItem("acervo.token") || localStorage.getItem("acervo.repo")) ? "checked" : ""}><span>Lembrar conta, repositório e token neste navegador (marque só em computador seu). Sem marcar, nada fica guardado: os dados valem só enquanto a aba estiver aberta.</span></label>
      <button class="btn primary" type="submit" ${S.loading ? "disabled" : ""}>${S.loading ? '<span class="spinner"></span>Conectando…' : "Conectar"}</button>
      <p class="hint">O token vai direto do seu navegador para o GitHub e não passa por nenhum outro servidor. <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Criar token</a></p>
    </form></section>`;
}

function courseCard(c) {
  const parent = dirname(c.path);
  const crumbs = (parent ? parent.split("/").map(esc).join(" / ") + " / " : "") + `<b>${esc(basename(c.path))}</b>`;
  const open = S.openLessons.has(c.path);
  const lessons = open ? `<div class="lessons"><ol>${S.online.has(siteUrl(c.path, true)) ? `<li><span class="t"><span class="n">Curso</span>Página inicial ${statusChip(siteUrl(c.path, true))}</span></li>` : ""}${c.lessons.map((l) => { const cfg=cadernoEntry(c,l); const puente = CLASSPUENTE_URL + "?source=" + encodeURIComponent(siteUrl(l.file)); return `<li><span class="t"><span class="n">${esc(lessonNum(l))}</span>${esc(l.title || "(sem título)")} ${statusChip(siteUrl(l.file))}${cfg.enabled?'<span class="chip caderno-on">ClassNotlibro ativo</span>':''}</span><a class="btn small primary" href="${esc(puente)}" target="_blank" rel="noopener" title="Abrir esta aula no ClassPuente e preparar sua atividade no Moodle">Configurar no Moodle ↗</a>${cfg.enabled&&cfg.reportUrl?`<a class="btn small" href="${esc(cfg.reportUrl)}" target="_blank" rel="noopener" title="Abrir o relatório desta aula">Relatório ↗</a>`:''}<button class="btn small" data-act="copy-link" data-path="${esc(l.file)}">Copiar link</button><a class="btn small ghost" href="${esc(siteUrl(l.file))}" target="_blank" rel="noopener" aria-label="Abrir ${esc(lessonLabel(l))}">↗</a></li>`; }).join("")}</ol>
    <p style="margin:10px 0 0"><button class="btn small" data-act="copy-all-links" data-path="${esc(c.path)}">Copiar todos os links (lista para o Moodle)</button></p></div>` : "";
  const lc = S.lastChange.get(c.path);
  const changed = lc && !isNaN(lc.date) ? `<span class="chip" title="${esc(lc.message || "")}${lc.message ? " — " : ""}${esc(fmtDate(lc.date))}">Alterado ${esc(ago(lc.date))}</span>` : "";
  const thumb = S.thumbs && S.pages ? `<a class="thumb" href="${esc(siteUrl(c.path, true))}" target="_blank" rel="noopener" aria-label="Abrir o site de ${esc(c.title)}"><iframe src="${esc(siteUrl(c.path, true))}" title="Miniatura de ${esc(c.title)}" sandbox="allow-scripts" loading="lazy" referrerpolicy="no-referrer" tabindex="-1" aria-hidden="true"></iframe></a>` : "";
  const manifestPath = `${c.path}/classpuente.json`;
  const puenteSource = S.files.has(manifestPath) ? siteUrl(manifestPath) : siteUrl(c.path, true);
  const puenteUrl = CLASSPUENTE_URL + "?source=" + encodeURIComponent(puenteSource);
  return `<article class="course">${thumb}<div class="crumbs">${crumbs}</div><h3>${esc(c.title)}</h3>
    <div class="meta">${changed}${courseOnline(c)}<span class="chip">${c.lessons.length} aula${c.lessons.length === 1 ? "" : "s"}</span><span class="chip">${sizeOf(c.size)}</span><span class="chip">${c.files} arquivos</span>${c.broken.length ? `<span class="chip bad" title="O índice do curso aponta para arquivos que não existem mais">${c.broken.length} link${c.broken.length === 1 ? "" : "s"} quebrado${c.broken.length === 1 ? "" : "s"} no índice</span>` : ""}</div>
    ${c.broken.length ? `<p class="note">O <code>index.html</code> do curso ainda aponta para nomes antigos de aula.${c.broken.some((b) => b.target) ? ` <button class="btn small" data-act="fix-index" data-path="${esc(c.path)}">Consertar links do índice</button>` : " Não achei os arquivos novos correspondentes; confira em «Arquivos»."}</p>` : ""}
    <div class="course-actions">
      <a class="btn small primary" href="${esc(siteUrl(c.path, true))}" target="_blank" rel="noopener">Abrir site ↗</a>
      <a class="btn small primary" href="${esc(puenteUrl)}" target="_blank" rel="noopener" title="Levar as aulas habilitadas ao Moodle pelo ClassPuente">Configurar no Moodle ↗</a>
      <button class="btn small" data-act="copy-link" data-path="${esc(c.path)}" data-dir="1">Copiar link</button>
      <button class="btn small" data-act="test-course" data-path="${esc(c.path)}" ${S.testing.has(c.path) ? "disabled" : ""} title="Abre cada endereço do curso e diz se está no ar">Testar links</button>
      <button class="btn small" data-act="toggle-lessons" data-path="${esc(c.path)}" aria-expanded="${open}">${open ? "Ocultar aulas" : "Links das aulas"}</button>
      ${c.lessons.filter((l) => !l.unlisted).length >= 2 ? `<button class="btn small" data-act="reorder" data-path="${esc(c.path)}" title="Mudar a ordem das aulas na página do curso (e, se quiser, a numeração)">Reordenar aulas</button>` : ""}
      <button class="btn small" data-act="goto-files" data-path="${esc(c.path)}">Arquivos</button>
      <button class="btn small" data-act="move" data-path="${esc(c.path)}">Renomear/mover</button>
      <button class="btn small" data-act="duplicate" data-path="${esc(c.path)}">Duplicar</button>
      <button class="btn small danger" data-act="delete" data-path="${esc(c.path)}">Excluir</button>
    </div>${lessons}</article>`;
}

function childrenOf(dir) {
  const names = new Map();
  const prefix = dir ? dir + "/" : "";
  for (const d of S.dirs) if (d.startsWith(prefix) && !d.slice(prefix.length).includes("/")) names.set(d, "dir");
  for (const p of S.files.keys()) if (p.startsWith(prefix) && !p.slice(prefix.length).includes("/")) names.set(p, "file");
  return [...names.entries()].sort((a, b) => (a[1] === b[1] ? basename(a[0]).localeCompare(basename(b[0]), "pt-BR") : a[1] === "dir" ? -1 : 1));
}
function dirSize(dir) { let n = 0; for (const [p, f] of S.files) if (p.startsWith(dir + "/")) n += f.size; return n; }
function treeRows(dir, depth) {
  return childrenOf(dir).map(([p, kind]) => {
    const isDir = kind === "dir"; const open = S.open.has(p);
    const isCourse = isDir && S.courses.some((c) => c.path === p);
    const row = `<div class="node ${isDir ? "dir" : "file"}" role="treeitem" tabindex="0" data-act="select" data-path="${esc(p)}" data-kind="${kind}" aria-selected="${S.selected === p}" ${isDir ? `aria-expanded="${open}"` : ""} style="padding-left:${6 + depth * 18}px"><input type="checkbox" class="pick" data-act="check" data-path="${esc(p)}" ${S.checked.has(p) ? "checked" : ""} aria-label="Marcar ${esc(basename(p))}"><span class="twisty" ${isDir ? `data-act="toggle" data-path="${esc(p)}" title="${open ? "Recolher" : "Expandir"}"` : ""}>${isDir ? (open ? "▾" : "▸") : ""}</span>${isDir ? ICONS.folder : iconFor(p)}<span class="name">${esc(basename(p))}</span>${isCourse ? '<span class="chip ok">curso</span>' : ""}<span class="size">${sizeOf(isDir ? dirSize(p) : S.files.get(p).size)}</span></div>`;
    return row + (isDir && open ? treeRows(p, depth + 1) : "");
  }).join("");
}

function detailPanel() {
  const p = S.selected;
  if (!p) return `<aside class="detail"><h3>Selecione um item</h3><p class="path">Clique em uma pasta ou arquivo da árvore para ver os detalhes, abrir o link e escolher o que fazer.</p><div class="actions"><button class="btn small" data-act="index" data-path="">Gerar índice do site…</button></div></aside>`;
  const isDir = isDirPath(p); const f = S.files.get(p);
  const course = S.courses.find((c) => c.path === p);
  const count = isDir ? filesUnder(p).length : 0;
  const url = siteUrl(p, isDir);
  return `<aside class="detail"><h3>${esc(basename(p))}</h3><p class="path">${esc(p)}</p>
    <dl class="kv">
      <dt>Tipo</dt><dd>${isDir ? (course ? "Pasta de curso (ClassAtelier)" : "Pasta") : "Arquivo"}</dd>
      <dt>Tamanho</dt><dd>${sizeOf(isDir ? dirSize(p) : f.size)}${isDir ? ` · ${count} arquivo${count === 1 ? "" : "s"}` : ""}</dd>
      <dt>Link no site</dt><dd><a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a></dd>
    </dl>
    <div class="actions">
      <a class="btn small primary" href="${esc(url)}" target="_blank" rel="noopener">Abrir ↗</a>
      <button class="btn small" data-act="copy-link" data-path="${esc(p)}" ${isDir ? 'data-dir="1"' : ""}>Copiar link</button>
      ${!isDir && /\.json$/i.test(p) ? `<button class="btn small" data-act="classelenchos" data-path="${esc(p)}">Usar no ClassElenchos ↗</button>` : ""}
      <button class="btn small" data-act="move" data-path="${esc(p)}">Renomear/mover</button>
      ${isDir ? `<button class="btn small" data-act="duplicate" data-path="${esc(p)}">Duplicar</button><button class="btn small" data-act="index" data-path="${esc(p)}">Gerar índice aqui…</button>` : ""}
      <button class="btn small danger" data-act="delete" data-path="${esc(p)}">Excluir</button>
    </div>
    <div id="preview-slot"></div></aside>`;
}

function bulkBar() {
  const n = S.checked.size;
  if (!n) return "";
  return `<div class="bulk" role="region" aria-label="Itens marcados"><span><b>${n}</b> ${n === 1 ? "item marcado" : "itens marcados"}</span><button class="btn small danger" data-act="delete-checked">Excluir marcados…</button><button class="btn small" data-act="clear-checked">Desmarcar tudo</button></div>`;
}
function renderMain() {
  if (!S.conn) { renderConnect(); return; }
  const warn = S.head && S.head.truncated ? '<p class="note">O repositório é muito grande e a lista veio incompleta. Alguns arquivos podem não aparecer aqui.</p>' : "";
  const readOnly = S.conn && !S.conn.canPush ? '<p class="note">O GitHub informa que sua conta não pode alterar este repositório: dá para olhar, mas não mexer.</p>' : "";
  const tabs = `<div class="tabs" role="tablist"><button class="tab" role="tab" data-act="tab" data-view="cursos" aria-selected="${S.view === "cursos"}">Cursos (${S.courses.length})</button><button class="tab" role="tab" data-act="tab" data-view="arquivos" aria-selected="${S.view === "arquivos"}">Todos os arquivos</button></div>`;
  let body;
  if (S.view === "cursos") {
    body = `<div class="section-head"><div><h2>Cursos publicados</h2><p>Cada curso é uma pasta com um <code>index.html</code> e as páginas das aulas (<code>.html</code>), como o ClassAtelier publica. Os nomes das aulas podem ser livres.</p></div><div class="actions">${buildChip()}<button class="btn" data-act="report" title="Links das aulas de vários cursos e fóruns para o Moodle">Relatório para o Moodle…</button><button class="btn" data-act="test-all" title="Testa os links de todos os cursos">Testar todos os links</button><button class="btn" data-act="thumbs" aria-pressed="${S.thumbs}" title="Mostrar ou esconder as miniaturas dos cursos">Miniaturas: ${S.thumbs ? "sim" : "não"}</button><button class="btn" data-act="index" data-path="">Gerar índice do site…</button><a class="btn" href="${esc(pagesBase())}" target="_blank" rel="noopener">Abrir o site ↗</a></div></div>` +
      (S.courses.length ? `<div class="grid">${S.courses.map(courseCard).join("")}</div>` : `<div class="empty"><h3>Nenhum curso encontrado neste repositório</h3><p>Publique pelo ClassAtelier em Exportar → Curso e GitHub…, ou use a aba de arquivos para ver tudo o que há aqui.</p></div>`);
  } else {
    body = `<div class="section-head"><div><h2>Todos os arquivos</h2><p>${S.files.size} arquivos em ${S.dirs.size} pastas. <b>Clique</b> em um item para ver detalhes e ações. <b>Marque as caixas</b> para excluir vários de uma vez.</p></div></div>${bulkBar()}<div class="explorer"><div class="tree" role="tree" aria-label="Arquivos do repositório">${treeRows("", 0) || '<div class="empty">Repositório vazio.</div>'}</div>${detailPanel()}</div>`;
  }
  const keep = $(".tree") ? $(".tree").scrollTop : 0;
  $("#main").innerHTML = warn + readOnly + tabs + body;
  if ($(".tree")) $(".tree").scrollTop = keep;
  if (S.view === "arquivos" && S.selected && S.files.has(S.selected)) showPreview(S.selected);
  fitThumbs();
}
function render() { renderTop(); if (S.authorized) renderMain(); else renderAccessGate(); }

/* ───────────── pré-visualização ───────────── */
async function showPreview(path) {
  const slot = $("#preview-slot"); const f = S.files.get(path);
  if (!slot || !f) return;
  const isText = /\.(html?|css|js|json|md|xml|txt|svg|nojekyll)$/i.test(path) || basename(path) === ".nojekyll";
  const isImg = /\.(png|jpe?g|gif|webp|ico)$/i.test(path);
  if (!isText && !isImg) return;
  if (f.size > 400000 && !isImg) { slot.innerHTML = '<p class="hint">Arquivo grande demais para pré-visualizar aqui. Use Abrir ↗.</p>'; return; }
  slot.innerHTML = '<p class="hint"><span class="spinner"></span>Carregando pré-visualização…</p>';
  try {
    const blob = await api(`${repoPath()}/git/blobs/${f.sha}`);
    if (S.selected !== path) return;
    const html = isImg
      ? `<div class="preview"><img alt="" src="data:image/${path.split(".").pop().replace("jpg", "jpeg")};base64,${blob.content.replace(/\s/g, "")}"></div>`
      : `<div class="preview"><pre>${esc(b64text(blob.content).slice(0, 12000))}</pre></div>`;
    $("#preview-slot").innerHTML = html;
  } catch (e) { if ($("#preview-slot")) $("#preview-slot").innerHTML = `<p class="hint">${esc(e.message)}</p>`; }
}

let elenchosTransfer = null;
function sanitizeForElenchos(value, key = "", depth = 0) {
  if (depth > 12 || /token|secret|password|credential|authorization|api.?key|base64|image|thumbnail|avatar/i.test(key)) return undefined;
  if (Array.isArray(value)) return value.map((item) => sanitizeForElenchos(item, key, depth + 1)).filter((item) => item !== undefined);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([childKey, child]) => [childKey, sanitizeForElenchos(child, childKey, depth + 1)]).filter(([, child]) => child !== undefined));
  return value;
}
async function actClassElenchos(path) {
  const target = window.open(CLASSELECHOS_URL + "?from=classacervo", "_blank");
  if (!target) throw new Error("O navegador bloqueou a nova aba. Permita a abertura e tente novamente.");
  elenchosTransfer = { target, payload: null, ready: false };
  const f = S.files.get(path);
  if (!f) throw new Error("O arquivo selecionado não está mais disponível.");
  const blob = await api(`${repoPath()}/git/blobs/${f.sha}`);
  let project;
  try { project = JSON.parse(b64text(blob.content)); } catch { throw new Error("O arquivo selecionado não contém JSON válido."); }
  elenchosTransfer.payload = { name: basename(path), project: sanitizeForElenchos(project) };
  sendToClassElenchos();
}
function sendToClassElenchos() {
  if (!elenchosTransfer?.ready || !elenchosTransfer.payload) return;
  elenchosTransfer.target.postMessage({ type: "classelenchos:classacervo-material", payload: elenchosTransfer.payload }, "https://rgbittencourt.github.io");
  elenchosTransfer = null;
  toast("Conteúdo enviado ao ClassElenchos.");
}
window.addEventListener("message", (event) => {
  if (event.origin !== "https://rgbittencourt.github.io" || event.data?.type !== "classelenchos:ready" || !elenchosTransfer || event.source !== elenchosTransfer.target) return;
  elenchosTransfer.ready = true;
  sendToClassElenchos();
});

/* ───────────── diálogos ───────────── */
function dialog({ title, body, actions, wide }) {
  const root = $("#dialog-root");
  root.innerHTML = `<div class="scrim" data-act="scrim"><section class="dialog${wide ? " wide" : ""}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2></header><div class="body">${body}</div><footer>${(actions || []).map((a, i) => `<button class="btn ${a.kind || ""}" data-dlg="${i}" ${a.disabled ? "disabled" : ""}>${esc(a.label)}</button>`).join("")}</footer></section></div>`;
  dialog.actions = actions || [];
  const first = root.querySelector("input,button[data-dlg]"); if (first) first.focus();
}
const closeDialog = () => { $("#dialog-root").innerHTML = ""; dialog.actions = []; };
const dlgBusy = (msg) => dialog({ title: "Trabalhando…", body: `<p><span class="spinner"></span>${esc(msg)}</p>`, actions: [] });
function dlgDone(title, html) { dialog({ title, body: `<div class="result">${html}</div>`, actions: [{ label: "Fechar", kind: "primary", onClick: closeDialog }] }); }
function dlgError(e) { dialog({ title: "Não deu certo", body: `<p class="err">${esc(e.message || String(e))}</p>`, actions: [{ label: "Fechar", onClick: closeDialog }] }); }
const canWrite = () => { if (S.conn.canPush) return true; dlgError(new Error("Sua conta não tem permissão de escrita neste repositório.")); return false; };

function validHttpsUrl(value, host) {
  if (!value) return "";
  try { const url=new URL(value); return url.protocol==="https:"&&(!host||url.hostname===host)?url.href:""; }
  catch (e) { return ""; }
}

function actCaderno(path) {
  const course=S.courses.find(item=>item.lessons.some(lesson=>lesson.file===path));
  const lesson=course?.lessons.find(item=>item.file===path);
  if(!course||!lesson){dlgError(new Error("Não encontrei esta aula no curso."));return;}
  const cfg=cadernoEntry(course,lesson);
  dialog({
    title:`Caderno de Anotações · ${lessonLabel(lesson)}`,
    body:`<p>Este vínculo não altera o HTML da aula. O ClassAcervo guarda somente a configuração necessária para localizar a atividade do Moodle e seu relatório.</p>
      <label class="check"><input type="checkbox" id="cad-enabled" ${cfg.enabled?'checked':''}><span><b>Habilitar o Caderno nesta aula</b><br><small>A aula continua publicada normalmente; o Caderno será acessado pela atividade LTI correspondente no Moodle.</small></span></label>
      <label class="field"><span>Endereço da atividade no Moodle</span><input type="url" id="cad-moodle" value="${esc(cfg.moodleActivityUrl||'')}" placeholder="https://moodle.ifsc.edu.br/mod/lti/view.php?id=…"><small>É o link da versão “c/ Caderno de Anotações”.</small></label>
      <label class="field"><span>Endereço do relatório desta aula</span><input type="url" id="cad-report" value="${esc(cfg.reportUrl||'')}" placeholder="https://caderno-aula-lti-homologacao.vercel.app/reports?…"><small>Somente professores autenticados pelo Moodle conseguem abrir o relatório. O conteúdo das anotações permanece privado.</small></label>
      <p class="hint">Configuração salva em <code>${esc(course.path+'/'+CADERNO_CONFIG)}</code>. Não contém token, nome de aluno nem anotações.</p>`,
    actions:[
      {label:'Cancelar',onClick:closeDialog},
      {label:'Salvar configuração',kind:'primary',onClick:async()=>{
        if(!canWrite())return;
        const enabled=$('#cad-enabled').checked;
        const moodleRaw=$('#cad-moodle').value.trim(), reportRaw=$('#cad-report').value.trim();
        const moodleActivityUrl=validHttpsUrl(moodleRaw,'moodle.ifsc.edu.br');
        const reportUrl=validHttpsUrl(reportRaw,'caderno-aula-lti-homologacao.vercel.app');
        if(enabled&&!moodleActivityUrl){toast('Informe o endereço da atividade LTI no Moodle.');$('#cad-moodle').focus();return;}
        if(moodleRaw&&!moodleActivityUrl){toast('O endereço precisa ser uma atividade do Moodle IFSC.');$('#cad-moodle').focus();return;}
        if(reportRaw&&!reportUrl){toast('O endereço do relatório não é válido.');$('#cad-report').focus();return;}
        const next=JSON.parse(JSON.stringify(course.caderno||{version:1,lessons:{}})); next.version=1; next.lessons=next.lessons||{};
        next.lessons[basename(lesson.file)]={enabled,moodleActivityUrl,reportUrl,lessonUrl:siteUrl(lesson.file),updatedAt:new Date().toISOString()};
        const configPath=`${course.path}/${CADERNO_CONFIG}`;
        dlgBusy('Salvando o vínculo do Caderno…');
        try{
          const commit=await commitChanges([{path:configPath,mode:'100644',type:'blob',content:JSON.stringify(next,null,2)+'\n'}],`Configura Caderno de Anotações em ${lessonLabel(lesson)} (${APP_NAME})`);
          await afterChange('Caderno configurado',commit);
        }catch(e){dlgError(e);}
      }}
    ]
  });
}

async function afterChange(message, commit) {
  await loadRepo();
  if (S.selected && !S.files.has(S.selected) && !S.dirs.has(S.selected)) S.selected = "";
  render();
  dlgDone(message, `<p>Pronto, em um único commit. <a href="${esc(commit.url)}" target="_blank" rel="noopener">Ver no GitHub ↗</a></p><p class="hint">O GitHub Pages leva um ou dois minutos para refletir a mudança no site.</p>`);
}

function actMove(path, duplicate) {
  const isDir = isDirPath(path);
  const verb = duplicate ? "Duplicar" : "Renomear ou mover";
  const lessonIdx = !duplicate && !isDir && /\.html?$/i.test(path) && basename(path).toLowerCase() !== "index.html" && S.files.has(dirname(path) + "/index.html") && S.courses.some((c) => c.path === dirname(path)) ? dirname(path) + "/index.html" : "";
  dialog({
    title: `${verb} «${basename(path)}»`,
    body: `<p>${duplicate ? "Cria uma cópia completa, por exemplo para o próximo semestre." : "Os arquivos mudam de caminho em um único commit, sem perder nada."} Informe o <b>caminho novo</b> dentro do repositório.</p>
      <label class="field"><span>Novo caminho</span><input type="text" id="dest" value="${esc(path)}" spellcheck="false"></label>
      ${duplicate ? "" : `<p class="note">Os links do site mudam junto. Links já colados no Moodle para <code>${esc(path)}</code> deixam de funcionar até você trocá-los.</p>`}
      ${lessonIdx ? `<label class="check"><input type="checkbox" id="fix-idx" checked><span>Atualizar também o link desta aula no <code>index.html</code> do curso (recomendado).</span></label>` : ""}
      <div id="dest-err"></div>`,
    actions: [{ label: "Cancelar", onClick: closeDialog }, { label: verb, kind: "primary", onClick: async () => {
      if (!canWrite()) return;
      const v = validateDest($("#dest").value, path);
      if (v.error) { $("#dest-err").innerHTML = `<p class="err">${esc(v.error)}</p>`; return; }
      const entries = planMove(path, v.dest, duplicate);
      if (lessonIdx && $("#fix-idx") && $("#fix-idx").checked && dirname(v.dest) === dirname(path)) {
        try {
          const html = await indexHtmlOf(lessonIdx);
          const out = rewriteHref(html, basename(path), basename(v.dest));
          if (out !== html) entries.push({ path: lessonIdx, mode: S.files.get(lessonIdx).mode, type: "blob", content: out });
        } catch (e) { /* segue sem atualizar o índice; o aviso no cartão permite consertar depois */ }
      }
      dlgBusy("Enviando " + (entries.length / (duplicate ? 1 : 2)) + " arquivo(s)…");
      try {
        const commit = await commitChanges(entries, `${duplicate ? "Duplica" : "Move"} ${path} → ${v.dest} (${APP_NAME})`);
        S.selected = v.dest; if (isDir) S.open.add(dirname(v.dest));
        await afterChange(`${duplicate ? "Cópia criada" : "Movido"} para ${v.dest}`, commit);
      } catch (e) { dlgError(e); }
    } }]
  });
}
async function indexHtmlOf(path) {
  const f = S.files.get(path); const blob = await api(`${repoPath()}/git/blobs/${f.sha}`); return b64text(blob.content);
}
// troca href="antigo.html" (com ou sem ./, com ou sem %-escapes) por href="novo.html"
function rewriteHref(html, oldName, newName) {
  const olds = new Set([oldName, encodeURIComponent(oldName), enc(oldName)]);
  let out = html;
  for (const o of olds) for (const pre of ["", "./"]) out = out.split(`href="${pre}${o}"`).join(`href="${encodeURIComponent(newName).replace(/%28/g, "(").replace(/%29/g, ")")}"`);
  return out;
}
async function actFixIndex(coursePath) {
  const c = S.courses.find((x) => x.path === coursePath); if (!c || !canWrite()) return;
  const fixes = c.broken.filter((b) => b.target);
  dialog({
    title: "Consertar links do índice",
    body: `<p>Em <code>${esc(c.path)}/index.html</code>, vou trocar:</p><ul style="margin:0 0 12px;padding-left:20px">${fixes.map((b) => `<li><code>${esc(b.href)}</code> → <code>${esc(b.target)}</code></li>`).join("")}</ul><p class="hint">Só o índice do curso muda (um commit). As aulas não são tocadas.</p>`,
    actions: [{ label: "Cancelar", onClick: closeDialog }, { label: "Consertar", kind: "primary", onClick: async () => {
      dlgBusy("Atualizando o índice…");
      try {
        const idx = c.path + "/index.html"; let html = await indexHtmlOf(idx);
        for (const b of fixes) html = rewriteHref(html, b.href, b.target);
        const commit = await commitChanges([{ path: idx, mode: S.files.get(idx).mode, type: "blob", content: html }], `Conserta links do índice de ${c.path} (${APP_NAME})`);
        await afterChange("Índice consertado", commit);
      } catch (e) { dlgError(e); }
    } }]
  });
}
function actDelete(path) { actDeleteMany([path]); }
function actDeleteMany(paths) {
  // sem itens repetidos nem itens dentro de uma pasta que também será excluída
  const uniq = [...new Set(paths)].filter((p) => !paths.some((q) => q !== p && isDirPath(q) && p.startsWith(q + "/")));
  const entries = new Map();
  for (const p of uniq) for (const e of planDelete(p)) entries.set(e.path, e);
  const hasDir = uniq.some(isDirPath);
  const needType = hasDir || uniq.length > 1;
  const word = uniq.length === 1 ? basename(uniq[0]) : "excluir";
  const names = uniq.slice(0, 8).map((p) => `<li><code>${esc(p)}</code>${isDirPath(p) ? " (pasta)" : ""}</li>`).join("") + (uniq.length > 8 ? `<li>…e mais ${uniq.length - 8}</li>` : "");
  const courses = uniq.map((p) => S.courses.find((c) => c.path === p)).filter(Boolean);
  dialog({
    title: uniq.length === 1 ? `Excluir «${basename(uniq[0])}»` : `Excluir ${uniq.length} itens`,
    body: `<p>Vai remover <b>${entries.size}</b> arquivo(s) do repositório${courses.length ? `, incluindo ${courses.length === 1 ? "o curso" : "os cursos"} ${courses.map((c) => "“" + esc(c.title) + "”").join(", ")}` : ""}. Os links do site para eles deixam de funcionar.</p>
      <ul style="margin:0 0 12px;padding-left:20px">${names}</ul>
      <p class="hint">O histórico do GitHub guarda a versão anterior: dá para recuperar pelo GitHub se precisar.</p>
      ${needType ? `<label class="field"><span>Para confirmar, digite: <b>${esc(word)}</b></span><input type="text" id="confirm-name" spellcheck="false" autocomplete="off"></label>` : ""}<div id="del-err"></div>`,
    actions: [{ label: "Cancelar", onClick: closeDialog }, { label: "Excluir", kind: "danger", onClick: async () => {
      if (!canWrite()) return;
      if (needType && $("#confirm-name").value.trim().toLowerCase() !== word.toLowerCase()) { $("#del-err").innerHTML = `<p class="err">Digite exatamente “${esc(word)}” para confirmar.</p>`; return; }
      dlgBusy("Excluindo " + entries.size + " arquivo(s)…");
      try {
        const commit = await commitChanges([...entries.values()], uniq.length === 1 ? `Exclui ${uniq[0]} (${APP_NAME})` : `Exclui ${uniq.length} itens (${APP_NAME})`);
        uniq.forEach((p) => S.checked.delete(p));
        await afterChange("Excluído", commit);
      } catch (e) { dlgError(e); }
    } }]
  });
}
async function actIndex(folder) {
  const inside = S.courses.filter((c) => !folder || c.path.startsWith(folder + "/"));
  const target = (folder ? folder + "/" : "") + "index.html";
  const existing = S.files.get(target);
  let foreign = false;
  if (existing) { try { foreign = !b64text((await api(`${repoPath()}/git/blobs/${existing.sha}`)).content).includes(MARKER); } catch (e) { foreign = true; } }
  if (folder && S.courses.some((c) => c.path === folder)) { dlgError(new Error("Esta pasta já é um curso, com o próprio index.html. Gere o índice em uma pasta que contenha cursos.")); return; }
  dialog({
    title: "Gerar índice do site",
    body: `<p>Cria <code>${esc(target)}</code>: uma página com a lista dos cursos${folder ? ` de <code>${esc(folder)}</code>` : ""}, agrupados por pasta e com link para cada um.</p>
      ${foreign ? `<p class="note">Já existe um <code>${esc(target)}</code> que não foi gerado por esta ferramenta. Ele será <b>substituído</b>.</p>` : ""}
      <label class="field"><span>Título da página</span><input type="text" id="idx-title" value="Cursos publicados"></label>
      <label class="field"><span>Subtítulo (opcional)</span><input type="text" id="idx-sub" value="" placeholder="Ex.: nome do programa · instituição"></label>
      <p style="margin-bottom:6px"><b>Cursos no índice</b></p>
      ${inside.length ? `<div class="list-pick">${inside.map((c, i) => `<label><input type="checkbox" data-i="${i}" checked><span>${esc(c.title)}<br><code>${esc(c.path)}</code></span></label>`).join("")}</div>` : '<p class="hint">Nenhum curso encontrado nesta pasta.</p>'}`,
    actions: [{ label: "Cancelar", onClick: closeDialog }, { label: "Gerar e publicar", kind: "primary", disabled: !inside.length, onClick: async () => {
      if (!canWrite()) return;
      const chosen = inside.filter((_, i) => $(`input[data-i="${i}"]`).checked);
      if (!chosen.length) { toast("Marque ao menos um curso."); return; }
      const opts = { title: $("#idx-title").value.trim() || "Cursos publicados", subtitle: $("#idx-sub").value.trim() };
      dlgBusy("Montando e enviando o índice…");
      try {
        const html = await buildIndexHtml(folder, chosen, opts);
        const commit = await commitChanges([{ path: target, mode: "100644", type: "blob", content: html }], `Atualiza índice ${target} (${APP_NAME})`);
        await loadRepo(); render();
        dlgDone("Índice publicado", `<p>Endereço: <a href="${esc(siteUrl(target))}" target="_blank" rel="noopener">${esc(siteUrl(folder ? folder + "/" : "", false))}</a></p><p><a href="${esc(commit.url)}" target="_blank" rel="noopener">Ver o commit ↗</a></p><p class="hint">Rode de novo sempre que publicar ou mover um curso, para o índice acompanhar.</p>`);
      } catch (e) { dlgError(e); }
    } }]
  });
}
async function actEnablePages() {
  if (!canWrite()) return;
  dlgBusy("Ligando o GitHub Pages…");
  try {
    await api(`${repoPath()}/pages`, { method: "POST", body: { source: { branch: S.conn.branch, path: "/" } } });
    S.pages = await api(`${repoPath()}/pages`).catch(() => null);
    render(); dlgDone("Pages ligado", `<p>O site fica em <a href="${esc(pagesBase())}" target="_blank" rel="noopener">${esc(pagesBase())}</a> em um ou dois minutos.</p>`);
  } catch (e) { dlgError(e); }
}
const lessonNum = (l) => (l.week ? `${l.weekKind || "Semana"} ${l.week}` : `Aula ${pad2(l.n)}`);
const lessonLabel = (l) => lessonNum(l) + (l.title ? ` — ${l.title}` : "");
function allLinksText(coursePath) {
  const c = S.courses.find((x) => x.path === coursePath);
  return c.lessons.map((l) => `${lessonLabel(l)}: ${siteUrl(l.file)}`).join("\n");
}

/* ───────────── reordenar aulas ───────────── */
// A ordem das aulas é a ordem dos <li> no index.html do curso: o ClassAtelier escreve um
// <li><a href="aula-NN.html"><span>NN</span><strong>título</strong>…</a></li> por aula, um depois do outro.
// Reordenar = trocar esses <li> de lugar (e renumerar o <span>), num único commit. Opcionalmente:
// renumerar os arquivos de projetos/ (é deles que sai «Semana N»/«Aula N») e renomear os aula-NN.html.
const normHref = (h) => { let x = String(h || "").trim().replace(/^\.\//, ""); try { x = decodeURIComponent(x); } catch (e) { /* mantém */ } return x; };
const hrefFor = (name) => encodeURIComponent(name).replace(/%28/g, "(").replace(/%29/g, ")");
function indexLessonItems(html, dir, isLesson) {
  const re = /<li\b[^>]*>[\s\S]*?<\/li>/gi; const items = []; let m;
  while ((m = re.exec(html))) {
    const h = /<a\b[^>]*?\bhref\s*=\s*(["'])([^"'#?]+)\1/i.exec(m[0]);
    if (!h) continue;
    const href = normHref(h[2]);
    if (!href || href.includes("/") || /^[a-z]+:/i.test(href) || href.toLowerCase() === "index.html") continue;
    const file = (dir ? dir + "/" : "") + href;
    if (!isLesson(file)) continue;
    const num = /<span\b[^>]*>\s*(\d+)\s*<\/span>/i.exec(m[0]);
    items.push({ start: m.index, end: m.index + m[0].length, text: m[0], href, quote: h[1], rawHref: h[2], file, num: num ? Number(num[1]) : null, label: htmlText(((/<strong[^>]*>([\s\S]*?)<\/strong>/i.exec(m[0]) || [])[1]) || "") });
  }
  if (items.length < 2) return { error: "Não encontrei no index.html do curso uma lista com duas ou mais aulas para reordenar." };
  if (new Set(items.map((x) => x.file)).size !== items.length) return { error: "O index.html do curso cita a mesma aula mais de uma vez. Confira o índice antes de reordenar." };
  for (let i = 1; i < items.length; i++) if (html.slice(items[i - 1].end, items[i].start).trim()) return { error: "As aulas não estão numa lista única no index.html do curso (há outro conteúdo entre elas), por isso não dá para reordenar automaticamente." };
  return { items, seps: items.slice(1).map((it, i) => html.slice(items[i].end, it.start)) };
}
// Nomes dos arquivos das aulas, se todos seguem o mesmo molde (aula-01.html, aula-02.html…): a nova ordem herda esses nomes, do menor para o maior.
function sequentialNames(files) {
  const parts = files.map((f) => /^(.*?)(\d+)(\.html?)$/i.exec(basename(f)));
  if (parts.some((p) => !p)) return null;
  if (new Set(parts.map((p) => p[1].toLowerCase() + "|" + p[3].toLowerCase())).size !== 1) return null;
  return files.map((f, i) => ({ f, n: Number(parts[i][2]) })).sort((a, b) => a.n - b.n).map((x) => basename(x.f));
}
// Calcula tudo o que muda para uma ordem (lista de itens) e as opções escolhidas. Não grava nada.
function planReorder(ro, order, opts) {
  const dir = ro.course.path;
  const base = Math.min(...ro.parsed.items.map((x) => (x.num == null ? 1 : x.num)));
  const newFile = new Map(); // arquivo atual -> nome novo (só com a opção de renomear)
  if (opts.files && ro.fileNames) order.forEach((it, k) => { newFile.set(it.file, dir + "/" + ro.fileNames[k]); });
  // 1) index.html: <li> na nova ordem, com o número e (se for o caso) o link novo
  const lis = order.map((it, k) => {
    let t = it.text.replace(/(<span\b[^>]*>\s*)(\d+)(\s*<\/span>)/i, (all, a, d, b) => a + String(base + k).padStart(d.length, "0") + b);
    const nf = newFile.get(it.file);
    if (nf && nf !== it.file) t = t.replace(`href=${it.quote}${it.rawHref}${it.quote}`, `href=${it.quote}${hrefFor(basename(nf))}${it.quote}`);
    return t;
  });
  const items = ro.parsed.items;
  const html = ro.html.slice(0, items[0].start) + lis.map((t, k) => t + (k < ro.parsed.seps.length ? ro.parsed.seps[k] : "")).join("") + ro.html.slice(items[items.length - 1].end);
  // 2) arquivos de projeto: numeração na nova ordem
  const projects = [];
  if (opts.projects) {
    const withP = order.map((it, k) => ({ it, k, p: it.lesson && it.lesson.project })).filter((x) => x.p);
    const nums = withP.map((x) => x.p.week);
    const distinct = new Set(nums).size === nums.length && withP.length === order.length;
    const sorted = nums.slice().sort((a, b) => a - b);
    const start = nums.length ? Math.min(...nums) : 1;
    withP.forEach((x, j) => {
      const n = distinct ? sorted[j] : start + x.k;
      const name = `${x.p.prefix}${String(n).padStart(x.p.digits, "0")}-${x.p.rest}-ClassAtelier.json`;
      const to = dirname(x.p.path) + "/" + name;
      if (to !== x.p.path) projects.push({ from: x.p.path, to, n, kind: x.p.kind });
    });
    const moving = new Set(projects.map((x) => x.from));
    const clash = projects.find((x) => S.files.has(x.to) && !moving.has(x.to));
    if (clash) return { error: `Já existe «${basename(clash.to)}» em projetos/, que não é de nenhuma aula da lista. Renomeie ou apague esse arquivo antes.` };
  }
  // 3) LEIA-ME.md do curso (lista «Links para o Moodle»): mesma ordem, se as linhas estiverem juntas
  let readme = null;
  if (ro.readme != null) {
    const lines = ro.readme.split("\n");
    const at = items.map((it) => lines.findIndex((l) => /^\s*[-*]\s/.test(l) && (l.includes("/" + it.href + "`") || l.includes("/" + encodeURIComponent(it.href) + "`"))));
    const sortedAt = at.slice().sort((a, b) => a - b);
    if (at.every((i) => i >= 0) && new Set(at).size === at.length && sortedAt.every((i, k) => i === sortedAt[0] + k)) {
      const byFile = new Map(items.map((it, k) => [it.file, lines[at[k]]]));
      const block = order.map((it) => {
        let l = byFile.get(it.file); const nf = newFile.get(it.file);
        if (nf && nf !== it.file) l = l.split("/" + it.href + "`").join("/" + basename(nf) + "`");
        const title = (it.lesson && it.lesson.title) || it.label; // o título vem do índice: a linha não fica com o nome de outra aula
        const lm = /^(\s*[-*]\s+)(.*?)(:\s*`[^`]*`.*)$/.exec(l);
        return lm && title ? lm[1] + title + lm[3] : l;
      });
      lines.splice(sortedAt[0], block.length, ...block);
      const out = lines.join("\n");
      if (out !== ro.readme) readme = out;
    }
  }
  // 4) entradas do commit: primeiro o que sai, depois o que entra (assim dá para trocar nomes entre si)
  const out = new Map();
  const del = (p) => out.set(p, { path: p, mode: S.files.get(p).mode, type: "blob", sha: null });
  const put = (to, from) => out.set(to, { path: to, mode: S.files.get(from).mode, type: "blob", sha: S.files.get(from).sha });
  const renames = [...[...newFile].filter(([a, b]) => a !== b).map(([from, to]) => ({ from, to })), ...projects];
  renames.forEach((r) => del(r.from));
  renames.forEach((r) => put(r.to, r.from));
  if (html !== ro.html) out.set(ro.indexPath, { path: ro.indexPath, mode: S.files.get(ro.indexPath).mode, type: "blob", content: html });
  if (readme != null) out.set(ro.readmePath, { path: ro.readmePath, mode: S.files.get(ro.readmePath).mode, type: "blob", content: readme });
  return { entries: [...out.values()], html, newFile, projects, readmeChanged: readme != null, indexChanged: html !== ro.html, base };
}

// Reescreve meta.weekNumber/weekLabel de um projeto …-ClassAtelier.json e envia como blob novo. Devolve o sha (ou null se não deu para ler).
async function renumberProjectBlob(path, n) {
  const f = S.files.get(path); if (!f) return null;
  let data;
  try { data = JSON.parse(b64text((await api(`${repoPath()}/git/blobs/${f.sha}`)).content)); } catch (e) { return null; }
  if (!data || typeof data !== "object") return null;
  data.meta = data.meta || {};
  const label = String(data.meta.weekLabel || "");
  const unit = data.meta.unit === "aula" || /^aula\b/i.test(label) || /^aula/i.test(basename(path)) ? "Aula" : "Semana";
  data.meta.weekNumber = n;
  data.meta.weekLabel = /^(semana|aula)\s*\d+/i.test(label) ? label.replace(/^(semana|aula)\s*\d+/i, (all, w) => w + " " + n) : unit + " " + n;
  const bytes = new TextEncoder().encode(JSON.stringify(data, null, 2));
  let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  const blob = await api(`${repoPath()}/git/blobs`, { method: "POST", body: { content: btoa(bin), encoding: "base64" } });
  return blob.sha;
}

let RO = null; // estado do diálogo de reordenação
async function actReorder(coursePath) {
  const c = S.courses.find((x) => x.path === coursePath); if (!c || !canWrite()) return;
  if (c.broken.length) { dlgError(new Error("O índice deste curso tem links quebrados. Use primeiro «Consertar links do índice» no cartão do curso e depois reordene.")); return; }
  dlgBusy("Lendo o índice do curso…");
  try {
    const indexPath = c.path + "/index.html";
    const html = await indexHtmlOf(indexPath);
    const lessonFiles = new Set(c.htmls);
    const parsed = indexLessonItems(html, c.path, (f) => lessonFiles.has(f));
    if (parsed.error) throw new Error(parsed.error);
    const readmePath = c.path + "/LEIA-ME.md";
    let readme = null;
    if (S.files.has(readmePath)) { try { readme = await indexHtmlOf(readmePath); } catch (e) { readme = null; } }
    parsed.items.forEach((it) => { it.lesson = c.lessons.find((l) => l.file === it.file) || null; });
    RO = { course: c, indexPath, html, parsed, readme, readmePath, order: parsed.items.slice(), fileNames: sequentialNames(parsed.items.map((x) => x.file)), drag: -1 };
    const hasProjects = parsed.items.some((it) => it.lesson && it.lesson.project);
    const unlisted = c.lessons.filter((l) => l.unlisted);
    dialog({
      title: `Reordenar aulas · ${c.title}`, wide: true,
      body: `<p>Arraste as aulas ou use as setas. Ao gravar, a <b>página do curso</b> passa a mostrar as aulas nesta ordem, numeradas de novo. Tudo vai em um único commit.</p>
        <ol class="ro-list" id="ro-list" aria-label="Ordem das aulas"></ol>
        ${unlisted.length ? `<p class="note">${unlisted.length === 1 ? "Uma página não está" : unlisted.length + " páginas não estão"} no índice do curso (${unlisted.map((l) => "<code>" + esc(basename(l.file)) + "</code>").join(", ")}) e não ${unlisted.length === 1 ? "entra" : "entram"} na reordenação.</p>` : ""}
        <div class="ro-opts">
          ${hasProjects ? `<label class="check"><input type="checkbox" id="ro-proj" data-act="ro-opt" checked><span><b>Renumerar os arquivos de projeto</b> (<code>projetos/AulaNN-…</code> ou <code>SemanaNN-…</code>) na nova ordem: muda o nome do arquivo e o número salvo dentro dele. É deles que sai o «Semana N»/«Aula N» que o ClassAcervo mostra, e é com eles que o ClassAtelier reabre cada aula. (Recomendado.)</span></label>` : ""}
          ${RO.fileNames ? `<label class="check"><input type="checkbox" id="ro-files" data-act="ro-opt"><span><b>Renomear também os arquivos das aulas</b> (${esc(RO.fileNames[0])}, ${esc(RO.fileNames[1])}…) para seguirem a nova ordem. <span class="ro-warn">Muda os endereços: links já colados no Moodle passam a abrir outra aula.</span> Deixe desmarcado se o Moodle já aponta para eles.</span></label>` : ""}
        </div>
        <div id="ro-sum"></div>`,
      actions: [{ label: "Cancelar", onClick: () => { RO = null; closeDialog(); } }, { label: "Gravar nova ordem", kind: "primary", onClick: roApply }]
    });
    roRender();
  } catch (e) { RO = null; dlgError(e); }
}
const roOpts = () => ({ projects: !!($("#ro-proj") && $("#ro-proj").checked), files: !!($("#ro-files") && $("#ro-files").checked) });
function roRender(focus) {
  if (!RO || !$("#ro-list")) return;
  const plan = planReorder(RO, RO.order, roOpts());
  const pmap = new Map((plan.projects || []).map((p) => [p.from, p]));
  const n = RO.order.length;
  $("#ro-list").innerHTML = RO.order.map((it, k) => {
    const l = it.lesson; const title = (l && l.title) || it.label || basename(it.file);
    const nf = plan.newFile && plan.newFile.get(it.file);
    const p = l && l.project; const pc = p && pmap.get(p.path);
    const moved = RO.parsed.items[k] !== it;
    const fileInfo = nf && nf !== it.file ? `<code>${esc(basename(it.file))}</code> → <code>${esc(basename(nf))}</code>` : `<code>${esc(basename(it.file))}</code>`;
    const projInfo = p ? (pc ? ` · projeto: ${esc(p.kind)} ${p.week} → <b>${esc(p.kind)} ${pc.n}</b>` : ` · ${esc(p.kind)} ${p.week}`) : "";
    return `<li class="ro-row${moved ? " moved" : ""}" draggable="true" data-i="${k}"><span class="ro-grip" aria-hidden="true">⠿</span><span class="ro-n">${pad2((plan.base || 1) + k)}</span><span class="ro-t"><b>${esc(title)}</b><small>${fileInfo}${projInfo}</small></span><button class="btn small ghost" data-act="ro-up" data-i="${k}" ${k === 0 ? "disabled" : ""} aria-label="Subir ${esc(title)}" title="Subir">↑</button><button class="btn small ghost" data-act="ro-down" data-i="${k}" ${k === n - 1 ? "disabled" : ""} aria-label="Descer ${esc(title)}" title="Descer">↓</button></li>`;
  }).join("");
  let sum;
  if (plan.error) sum = `<p class="err">${esc(plan.error)}</p>`;
  else if (!plan.entries.length) sum = `<p class="hint">Nada muda ainda: a ordem e a numeração já são estas.</p>`;
  else {
    const renamed = [...plan.newFile].filter(([a, b]) => a !== b).length;
    const what = [plan.indexChanged && "a página do curso (<code>index.html</code>)", plan.projects.length && `${plan.projects.length} arquivo${plan.projects.length === 1 ? "" : "s"} de projeto (nome e número dentro dele)`, renamed && `${renamed} arquivo${renamed === 1 ? "" : "s"} de aula`, plan.readmeChanged && "o <code>LEIA-ME.md</code>"].filter(Boolean);
    sum = `<p class="hint">Ao gravar, muda${what.length > 1 ? "m" : ""}: ${what.join(", ")}. O conteúdo das aulas não é tocado.</p>`;
  }
  $("#ro-sum").innerHTML = sum;
  const save = [...document.querySelectorAll("#dialog-root [data-dlg]")].pop(); if (save) save.disabled = !!plan.error || !plan.entries.length;
  const list = $("#ro-list");
  list.ondragstart = (ev) => { const r = ev.target.closest(".ro-row"); if (!r) return; RO.drag = Number(r.dataset.i); r.classList.add("dragging"); try { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", r.dataset.i); } catch (e) { /* ok */ } };
  list.ondragover = (ev) => { if (RO.drag < 0) return; ev.preventDefault(); const r = ev.target.closest(".ro-row"); list.querySelectorAll(".over").forEach((x) => x.classList.remove("over")); if (r) r.classList.add("over"); };
  list.ondragend = () => { RO.drag = -1; list.querySelectorAll(".dragging,.over").forEach((x) => x.classList.remove("dragging", "over")); };
  list.ondrop = (ev) => { ev.preventDefault(); const r = ev.target.closest(".ro-row"); const from = RO.drag; RO.drag = -1; if (!r || from < 0) { roRender(); return; } const to = Number(r.dataset.i); if (to !== from) { const [it] = RO.order.splice(from, 1); RO.order.splice(to, 0, it); } roRender(); };
  if (focus) { const b = $(focus); if (b && !b.disabled) b.focus(); else { const r = $(`#ro-list .ro-row[data-i="${focus.match(/\d+/)[0]}"] button:not([disabled])`); if (r) r.focus(); } }
}
function roMove(i, d) {
  if (!RO) return; const j = i + d; if (j < 0 || j >= RO.order.length) return;
  [RO.order[i], RO.order[j]] = [RO.order[j], RO.order[i]];
  roRender(`#ro-list [data-act="${d < 0 ? "ro-up" : "ro-down"}"][data-i="${j}"]`);
}
async function roApply() {
  if (!RO || !canWrite()) return;
  const plan = planReorder(RO, RO.order, roOpts());
  if (plan.error) { $("#ro-sum").innerHTML = `<p class="err">${esc(plan.error)}</p>`; return; }
  if (!plan.entries.length) { RO = null; closeDialog(); return; }
  const c = RO.course; RO = null;
  dlgBusy("Gravando a nova ordem…");
  try {
    // O número também mora dentro do projeto (meta.weekNumber/weekLabel): é dele que o ClassAtelier tira o nome do
    // arquivo ao publicar de novo. Sem isso, a próxima publicação voltaria «Aula01-…» ao lado do «Aula03-…».
    const byPath = new Map(plan.entries.map((e) => [e.path, e]));
    let k = 0;
    for (const p of plan.projects) {
      k++; const el = $("#dialog-root .body p"); if (el) el.innerHTML = `<span class="spinner"></span>Corrigindo o número dentro dos projetos… ${k} de ${plan.projects.length}`;
      const sha = await renumberProjectBlob(p.from, p.n);
      if (sha) byPath.set(p.to, { ...byPath.get(p.to), sha });
    }
    const commit = await commitChanges([...byPath.values()], `Reordena as aulas de ${c.path} (${APP_NAME})`);
    S.openLessons.add(c.path);
    await afterChange("Nova ordem gravada", commit);
  } catch (e) { dlgError(e); }
}

/* ───────────── relatório para o Moodle ───────────── */
// A aula publicada guarda o projeto dentro dela (<script id="aula-lesson">), por isso dá para ler daqui os
// fóruns de cada aula: título, pergunta, prazos e o endereço do fórum que foi colado no bloco.
const stripHtml = (h) => String(h == null ? "" : h).replace(/<\s*br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const realUrl = (u) => /^https?:\/\/[^\s/$.?#]+\.[^\s]*$/i.test(String(u || "").trim());
function forumsIn(blocks, section, out) {
  for (const b of blocks || []) {
    const p = b.props || {}; const kids = Array.isArray(p.children) ? p.children : [];
    if (b.type === "forum") {
      out.push({ section: section || "", title: stripHtml(p.title) || "Fórum de discussão", prompt: stripHtml(p.prompt), dueInitial: stripHtml(p.dueInitial), dueReplies: stripHtml(p.dueReplies),
        rules: (p.rules || []).map(stripHtml).filter(Boolean), criteria: p.showCriteria ? stripHtml(p.criteria) : "", href: String(p.href || "").trim(), hasLink: realUrl(p.href) });
    }
    if (kids.length) { const t = kids.find((k) => k.type === "titulo"); forumsIn(kids, section || (t ? stripHtml((t.props || {}).text) : "") || stripHtml(p.title), out); }
  }
  return out;
}
const lessonCache = new Map(); // sha do arquivo -> { forums } | null (não é uma aula do ClassAtelier)
async function readLesson(file) {
  const meta = S.files.get(file); if (!meta) return null;
  if (lessonCache.has(meta.sha)) return lessonCache.get(meta.sha);
  let out = null;
  try {
    const html = b64text((await api(`${repoPath()}/git/blobs/${meta.sha}`)).content);
    const m = /<script type="application\/json" id="aula-lesson">\s*([\s\S]*?)\s*<\/script>/.exec(html);
    if (m) { const data = JSON.parse(m[1]); out = { forums: forumsIn(data.blocks, "", []) }; }
  } catch (e) { out = null; }
  lessonCache.set(meta.sha, out);
  return out;
}
async function buildReport(courses, onProgress) {
  const jobs = courses.flatMap((c) => c.lessons.map((l) => ({ c, l })));
  let done = 0, next = 0;
  const results = new Map();
  const worker = async () => {
    while (next < jobs.length) {
      const { l } = jobs[next++];
      results.set(l.file, await readLesson(l.file));
      onProgress && onProgress(++done, jobs.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return courses.map((c) => ({ course: c, lessons: c.lessons.map((l) => ({ lesson: l, url: siteUrl(l.file), label: lessonLabel(l), read: results.get(l.file) })) }));
}
const forumDesc = (f) => [f.prompt, f.dueInitial && "Contribuição inicial: " + f.dueInitial, f.dueReplies && "Respostas aos colegas: " + f.dueReplies, f.rules.length && "Como participar:\n" + f.rules.map((r) => "- " + r).join("\n"), f.criteria && "Como será avaliado:\n" + f.criteria].filter(Boolean).join("\n\n");
function reportParts(report) {
  const forums = report.flatMap((r) => r.lessons.flatMap((x) => ((x.read && x.read.forums) || []).map((f) => ({ ...f, course: r.course, lessonLabel: x.label, lessonUrl: x.url }))));
  const links = report.map((r) => [`CURSO: ${r.course.title} (${r.course.path})`, `  Página do curso: ${siteUrl(r.course.path, true)}`, ...r.lessons.map((x) => `  ${x.label}: ${x.url}`)].join("\n")).join("\n\n");
  const created = forums.filter((f) => f.hasLink), toCreate = forums.filter((f) => !f.hasLink);
  const forumLinks = created.map((f) => `${f.title} (${f.course.title} · ${f.lessonLabel}): ${f.href}`).join("\n");
  const forumTodo = toCreate.map((f, n) => `── ${n + 1}. ${f.title}\nCurso: ${f.course.title} · ${f.lessonLabel}\n\nDescrição:\n${forumDesc(f)}`).join("\n\n");
  const unread = report.reduce((n, r) => n + r.lessons.filter((x) => !x.read).length, 0);
  return { forums, created, toCreate, links, forumLinks, forumTodo, unread };
}
function reportText(report) {
  const P = reportParts(report); const when = fmtDate(new Date());
  const L = [`RELATÓRIO PARA O MOODLE — ${S.conn.owner}/${S.conn.repo}`, `Gerado em ${when} pelo ${APP_NAME}.`, "", "1. LINKS DAS AULAS (Recurso URL do Moodle)", "", P.links, "", `2. FÓRUNS JÁ CRIADOS (${P.created.length})`, "", P.forumLinks || "Nenhum fórum com endereço nas aulas lidas.", "", `3. FÓRUNS PARA CRIAR NO MOODLE (${P.toCreate.length})`, ""];
  if (P.toCreate.length) L.push("No curso do Moodle: Ativar edição → Adicionar uma atividade ou recurso → Fórum. Copie o nome e a descrição, ajuste as datas, salve e cole o endereço do fórum no bloco da aula (ClassAtelier); publique a aula de novo.", "", P.forumTodo);
  else L.push("Nenhum: todos os fóruns das aulas lidas já têm endereço.");
  if (P.unread) L.push("", `Observação: ${P.unread} página(s) não eram aulas do ClassAtelier (ou não foi possível lê-las), por isso não têm lista de fóruns.`);
  return L.join("\n") + "\n";
}
function reportCsv(report) {
  const q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  const rows = [["Curso", "Pasta", "Tipo", "Nome", "Aula", "Endereço", "Situação"]];
  for (const r of report) {
    rows.push([r.course.title, r.course.path, "Curso", r.course.title, "", siteUrl(r.course.path, true), ""]);
    for (const x of r.lessons) {
      rows.push([r.course.title, r.course.path, "Aula", x.lesson.title || x.label, x.label, x.url, ""]);
      for (const f of (x.read && x.read.forums) || []) rows.push([r.course.title, r.course.path, "Fórum", f.title, x.label, f.hasLink ? f.href : "", f.hasLink ? "Já criado" : "A criar no Moodle"]);
    }
  }
  return "\ufeff" + rows.map((r) => r.map(q).join(";")).join("\r\n") + "\r\n";
}
function saveText(name, text, type) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type || "text/plain;charset=utf-8" })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function actReport() {
  if (!S.courses.length) { dlgError(new Error("Nenhum curso encontrado neste repositório.")); return; }
  dialog({
    title: "Relatório para o Moodle",
    body: `<p>Reúne, de vários cursos de uma vez, os <b>links das aulas</b> (para criar os Recursos URL) e os <b>fóruns</b> que as aulas trazem: os que já têm endereço e os que ainda precisam ser criados no Moodle. Só lê; não altera nada.</p>
      <p style="margin-bottom:6px"><b>Cursos no relatório</b></p>
      <div class="list-pick">${S.courses.map((c, i) => `<label><input type="checkbox" data-i="${i}" checked><span>${esc(c.title)}<br><code>${esc(c.path)}</code> · ${c.lessons.length} aula${c.lessons.length === 1 ? "" : "s"}</span></label>`).join("")}</div>
      <p class="hint">Para achar os fóruns, o ClassAcervo lê o arquivo de cada aula do repositório. Com muitas aulas, leva alguns segundos.</p>`,
    actions: [{ label: "Cancelar", onClick: closeDialog }, { label: "Gerar relatório", kind: "primary", onClick: async () => {
      const chosen = S.courses.filter((_, i) => $(`input[data-i="${i}"]`).checked);
      if (!chosen.length) { toast("Marque ao menos um curso."); return; }
      dlgBusy("Lendo as aulas…");
      try {
        const report = await buildReport(chosen, (d, t) => { const el = $("#dialog-root .body p"); if (el) el.innerHTML = `<span class="spinner"></span>Lendo as aulas… ${d} de ${t}`; });
        showReport(report);
      } catch (e) { dlgError(e); }
    } }]
  });
}
function showReport(report) {
  const P = reportParts(report);
  const lessons = report.reduce((n, r) => n + r.lessons.length, 0);
  const forumRows = P.forums.map((f) => `<tr><td>${esc(f.title)}</td><td>${esc(f.course.title)}<br><span class="hint">${esc(f.lessonLabel)}</span></td><td>${f.hasLink ? `<span class="chip ok">Já criado</span><br><a href="${esc(f.href)}" target="_blank" rel="noopener">abrir ↗</a>` : '<span class="chip warn">A criar no Moodle</span>'}</td></tr>`).join("");
  dialog({
    title: "Relatório para o Moodle", wide: true,
    body: `<div class="meta" style="margin-bottom:12px"><span class="chip">${report.length} curso${report.length === 1 ? "" : "s"}</span><span class="chip">${lessons} aula${lessons === 1 ? "" : "s"}</span><span class="chip ${P.toCreate.length ? "warn" : "ok"}">${P.forums.length} ${P.forums.length === 1 ? "fórum" : "fóruns"} · ${P.toCreate.length} a criar</span>${P.unread ? `<span class="chip" title="Páginas que não são aulas do ClassAtelier ou que não foi possível ler.">${P.unread} sem leitura</span>` : ""}</div>
      <p style="margin-bottom:4px"><b>Links das aulas</b> <span class="hint">(um Recurso URL no Moodle para cada um)</span></p>
      <textarea class="report-box" readonly rows="8" data-rp="links">${esc(P.links)}</textarea>
      <p style="margin:14px 0 4px"><b>Fóruns</b></p>
      ${P.forums.length ? `<table class="report-table"><thead><tr><th>Fórum</th><th>Curso · aula</th><th>Situação</th></tr></thead><tbody>${forumRows}</tbody></table>` : '<p class="hint">Nenhuma das aulas lidas tem bloco de fórum.</p>'}
      ${P.toCreate.length ? `<p style="margin:14px 0 4px"><b>Fóruns para criar no Moodle</b> <span class="hint">(nome e descrição de cada um)</span></p><textarea class="report-box" readonly rows="8" data-rp="todo">${esc(P.forumTodo)}</textarea>` : ""}`,
    actions: [
      { label: "Copiar links das aulas", onClick: () => copy(P.links, "Links das aulas copiados.") },
      ...(P.toCreate.length ? [{ label: "Copiar fóruns a criar", onClick: () => copy(P.forumTodo, "Lista de fóruns copiada.") }] : []),
      { label: "Baixar .txt", onClick: () => saveText("relatorio-moodle.txt", reportText(report)) },
      { label: "Baixar .csv", onClick: () => saveText("relatorio-moodle.csv", reportCsv(report), "text/csv;charset=utf-8") },
      { label: "Fechar", kind: "primary", onClick: closeDialog }
    ]
  });
}

/* ───────────── conexão ───────────── */
async function connect(form) {
  const fd = new FormData(form);
  S.owner = String(fd.get("owner") || "").trim(); S.repo = String(fd.get("repo") || "").trim();
  S.branch = String(fd.get("branch") || "").trim(); S.token = String(fd.get("token") || "").trim();
  const remember = !!fd.get("remember");
  S.loading = true; S.error = ""; renderConnect();
  try {
    S.conn = { owner: S.owner, repo: S.repo, branch: S.branch, canPush: false };
    const info = await api(`${repoPath()}`);
    S.conn = { owner: info.owner && info.owner.login || S.owner, repo: info.name || S.repo, branch: S.branch || info.default_branch || "main", canPush: !(info.permissions && info.permissions.push === false) }; // tokens de granularidade fina muitas vezes não informam "permissions": só bloqueia se vier false explícito; no mais, tenta e mostra o erro real do GitHub
    try {
      const repoJson = JSON.stringify({ owner: S.owner, repo: S.repo, branch: S.branch });
      sessionStorage.setItem("acervo.repo", repoJson); sessionStorage.setItem("acervo.token", S.token);
      if (remember) { localStorage.setItem("acervo.repo", repoJson); localStorage.setItem("acervo.token", S.token); }
      else { localStorage.removeItem("acervo.repo"); localStorage.removeItem("acervo.token"); }
    } catch (e) { /* sem armazenamento */ }
    S.loading = true; $("#main").innerHTML = '<div class="loading"><span class="spinner"></span>Lendo o repositório…</div>'; renderTop();
    await loadRepo();
    S.loading = false; S.view = "cursos"; render();
  } catch (e) {
    S.loading = false; S.conn = null; S.error = e.message; render();
  }
}
function logout() {
  try { sessionStorage.removeItem("acervo.token"); localStorage.removeItem("acervo.token"); } catch (e) { /* ok */ }
  S.token = ""; S.conn = null; S.files = new Map(); S.dirs = new Set(); S.courses = []; S.selected = ""; S.error = ""; render();
}

/* ───────────── eventos ───────────── */
document.addEventListener("submit", (ev) => { if (ev.target.id === "connect-form") { ev.preventDefault(); connect(ev.target); } });
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && $("#dialog-root").innerHTML) closeDialog();
  if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches && ev.target.matches('.node[data-act="select"]')) { ev.preventDefault(); ev.target.click(); }
});
document.addEventListener("click", async (ev) => {
  const licensedLink = ev.target.closest?.("[data-licensed-app]");
  if (licensedLink) {
    ev.preventDefault();
    const popup = window.open("about:blank", licensedLink.target || "_blank");
    if (!popup) { toast("O navegador bloqueou a nova aba. Libere pop-ups e tente novamente."); return; }
    popup.document.write('<!doctype html><meta charset="utf-8"><title>Validando acesso</title><style>body{font:16px system-ui;display:grid;place-items:center;min-height:90vh;color:#17243d}</style><p>Validando seu acesso ao ClassAtelier…</p>');
    try { popup.location.replace(await requestLicensedApplicationLaunch(S.classClavisSession, licensedLink.dataset.licensedApp)); }
    catch (error) {
      popup.close();
      toast(error?.message === "application_not_licensed" ? "Sua licença não inclui o ClassAtelier. Solicite essa ferramenta no ClassClavis." : "Não foi possível validar o ClassAtelier. Entre novamente pelo ClassAtrium.");
    }
    return;
  }
  const dlg = ev.target.closest("[data-dlg]");
  if (dlg) { const a = dialog.actions[Number(dlg.dataset.dlg)]; if (a && a.onClick) a.onClick(); return; }
  const el = ev.target.closest("[data-act]"); if (!el) return;
  const act = el.dataset.act; const path = el.dataset.path;
  if (act === "scrim") { if (ev.target === el && !$("#dialog-root .spinner")) closeDialog(); return; }
  if (act === "tab") { S.view = el.dataset.view; renderMain(); return; }
  if (act === "reload") { $("#main").innerHTML = '<div class="loading"><span class="spinner"></span>Lendo o repositório…</div>'; try { await loadRepo(); render(); toast("Atualizado: " + S.courses.length + " curso(s), " + S.files.size + " arquivo(s)."); } catch (e) { render(); dlgError(e); } return; }
  if (act === "logout") { logout(); return; }
  if (act === "install") { actInstall(); return; }
  if (act === "enable-pages") { actEnablePages(); return; }
  if (act === "toggle") { if (S.open.has(path)) S.open.delete(path); else S.open.add(path); renderMain(); return; }
  if (act === "check") { if (el.checked) S.checked.add(path); else S.checked.delete(path); renderMain(); return; }
  if (act === "clear-checked") { S.checked.clear(); renderMain(); return; }
  if (act === "delete-checked") { actDeleteMany([...S.checked]); return; }
  if (act === "select") {
    S.selected = path;
    if (el.dataset.kind === "dir") S.open.add(path); // clicar abre a pasta; para recolher, use a setinha
    renderMain(); return;
  }
  if (act === "goto-files") { S.view = "arquivos"; S.selected = path; let d = path; while (d) { S.open.add(d); d = dirname(d); } renderMain(); return; }
  if (act === "fix-index") { actFixIndex(path); return; }
  if (act === "test-course") { testCourse(path); return; }
  if (act === "test-all") { testAll(); return; }
  if (act === "report") { actReport(); return; }
  if (act === "caderno") { actCaderno(path); return; }
  if (act === "thumbs") { S.thumbs = !S.thumbs; try { localStorage.setItem("acervo.thumbs", S.thumbs ? "1" : "0"); } catch (e) {} renderMain(); return; }
  if (act === "toggle-lessons") { if (S.openLessons.has(path)) S.openLessons.delete(path); else S.openLessons.add(path); renderMain(); return; }
  if (act === "copy-link") { copy(siteUrl(path, el.dataset.dir === "1" || isDirPath(path)), "Link copiado."); return; }
  if (act === "classelenchos") { try { await actClassElenchos(path); } catch (e) { dlgError(e); } return; }
  if (act === "copy-all-links") { copy(allLinksText(path), "Links de todas as aulas copiados."); return; }
  if (act === "move") { actMove(path, false); return; }
  if (act === "duplicate") { actMove(path, true); return; }
  if (act === "delete") { actDelete(path); return; }
  if (act === "index") { actIndex(path); return; }
  if (act === "reorder") { actReorder(path); return; }
  if (act === "ro-up" || act === "ro-down") { roMove(Number(el.dataset.i), act === "ro-up" ? -1 : 1); return; }
  if (act === "ro-opt") { roRender(); return; }
});

/* ───────────── início ───────────── */
(async function init() {
  render();
  try {
    S.classClavisSession = await establishClassClavisSession();
    S.authorized = true; S.accessError = "";
    document.body.classList.remove("classclavis-pending", "classclavis-denied");
  } catch (error) {
    S.authorized = false;
    S.accessError = error?.message === "application_not_licensed"
      ? "Sua licença do ClassAcervo foi revogada ou encerrada."
      : "O endereço direto não libera a área de gestão. Entre pelo ClassAtrium para confirmar sua licença.";
    document.body.classList.add("classclavis-denied");
    render();
    return;
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem("acervo.repo") || localStorage.getItem("acervo.repo") || "null");
    if (saved) { S.owner = saved.owner || ""; S.repo = saved.repo || ""; S.branch = saved.branch || ""; }
    S.token = sessionStorage.getItem("acervo.token") || localStorage.getItem("acervo.token") || "";
  } catch (e) { /* sem armazenamento */ }
  try { if (localStorage.getItem("acervo.thumbs") === "0") S.thumbs = false; } catch (e) { /* sem armazenamento */ }
  window.addEventListener("resize", fitThumbs);
  render();
  // Service worker: exigido por alguns navegadores para oferecer a instalação; só guarda a "casca" do app.
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch(() => { /* sem service worker: continua funcionando */ }); });
  }
})();
