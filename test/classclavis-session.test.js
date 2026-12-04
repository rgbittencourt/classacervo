import test from "node:test";
import assert from "node:assert/strict";
import { establishClassClavisSession, exchangeClassClavisLaunch, importClassClavisLaunch, requestLicensedApplicationLaunch, verifyClassClavisSession } from "../classclavis-session.js";

function storage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) || null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
}

test("importa a concessão pelo fragmento e limpa o endereço", () => {
  let cleaned = "";
  const result = importClassClavisLaunch({ hash: "#clavis=https%3A%2F%2Fclavis.example%2Fapi%2Fv1&grant=curta", pathname: "/classacervo/", search: "" }, { replaceState: (_state, _title, value) => { cleaned = value; } });
  assert.deepEqual(result, { apiBase: "https://clavis.example/api/v1", grant: "curta" });
  assert.equal(cleaned, "/classacervo/");
});

test("troca a concessão curta por sessão exclusiva do ClassAcervo", async () => {
  const session = await exchangeClassClavisLaunch({ apiBase: "https://clavis.example/api/v1", grant: "curta" }, async (url, init) => {
    assert.equal(url, "https://clavis.example/api/v1/application-sessions");
    assert.equal(init.headers.Authorization, "Bearer curta");
    return { ok: true, json: async () => ({ app: "classacervo", capabilities: ["app.launch"], sessionToken: "sessao", expiresAt: "2026-12-04T20:00:00Z" }) };
  });
  assert.equal(session.sessionToken, "sessao");
});

test("recusa sessão destinada a outra ferramenta", async () => {
  await assert.rejects(() => exchangeClassClavisLaunch({ apiBase: "https://clavis.example/api/v1", grant: "curta" }, async () => ({
    ok: true, json: async () => ({ app: "classauthor", capabilities: ["app.launch"], sessionToken: "sessao" })
  })), /classacervo_authorization_denied/);
});

test("persiste somente a sessão própria e a revalida", async () => {
  const store = storage();
  const calls = [];
  const session = await establishClassClavisSession({
    location: { hash: "#clavis=https%3A%2F%2Fclavis.example%2Fapi%2Fv1&grant=curta", pathname: "/classacervo/", search: "" },
    history: { replaceState() {} }, storage: store, now: Date.parse("2026-12-04T12:00:00Z"),
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.endsWith("/application-sessions")) return { ok: true, json: async () => ({ app: "classacervo", capabilities: ["app.launch"], sessionToken: "sessao", expiresAt: "2026-12-04T20:00:00Z" }) };
      return { ok: true, json: async () => ({ valid: true, app: "classacervo", capabilities: ["app.launch"], expiresAt: "2026-12-04T20:00:00Z" }) };
    }
  });
  assert.equal(session.sessionToken, "sessao");
  assert.deepEqual(calls, ["https://clavis.example/api/v1/application-sessions", "https://clavis.example/api/v1/application-sessions/verify"]);
  assert.doesNotMatch(store.getItem("classacervo.classclavisSession"), /curta/);
  await verifyClassClavisSession(session, async () => { throw new Error("cache deveria evitar chamada"); }, { now: Date.parse("2026-12-04T12:00:30Z") });
});

test("atalho para o ClassAtelier valida a licença antes de montar o endereço", async () => {
  const url = await requestLicensedApplicationLaunch({ apiBase: "https://clavis.example/api/v1", sessionToken: "sessao-acervo" }, "classatelier", async (_url, init) => {
    assert.equal(init.headers.Authorization, "Bearer sessao-acervo");
    return { ok: true, json: async () => ({ allowed: true, launchUrl: "https://rgbittencourt.github.io/classatelier/", grantToken: "curta" }) };
  });
  assert.match(url, /classatelier\/#clavis=/);
});
