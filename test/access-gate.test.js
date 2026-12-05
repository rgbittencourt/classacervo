import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("portaria sem licença segue o padrão visual do ClassAuthor", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("../acervo.css", import.meta.url), "utf8");
  const app = readFileSync(new URL("../acervo.js", import.meta.url), "utf8");
  assert.match(html, /body class="classclavis-pending"/);
  assert.match(css, /background:#f4f2ed/);
  assert.match(css, /width:min\(680px,100%\)/);
  assert.match(css, /background:#fffdf9/);
  assert.match(css, /background:#e76f51/);
  assert.match(app, /Abra o ClassAcervo pelo ClassAtrium/);
  assert.match(app, /Conhecer o endereço do ClassAcervo não concede acesso/);
});
