#!/usr/bin/env node
// Gate 0.2 direct RLS/API negative tests — Mihni Test ONLY.
//
// Why a local script instead of a Preview page: a public route asking for
// account passwords would train credential entry on a public domain and
// could be phished/cloned; it also cannot be access-controlled without new
// auth surface. This script runs only on the operator's machine, reads
// credentials from environment variables that are never committed, talks
// directly to the Mihni Test project with the publishable/anon key plus
// each test account's own session, and prints only case ids, HTTP status,
// row counts, and PostgREST error codes. No Service Role, no Production,
// no token/password/key is ever printed or written to disk.
//
// Required env (keep in a chmod-600 file outside the repo):
//   GATE02_SUPABASE_URL   must be exactly https://koocvikuaqobcnyotexp.supabase.co
//   GATE02_ANON_KEY       Mihni Test publishable/anon key (never service role)
//   GATE02_B_EMAIL        published test account B email
//   GATE02_B_PASSWORD     account B password
// Optional:
//   GATE02_A_ID           published account A profile id (else discovered
//                         from B's first conversation)
//   GATE02_C_EMAIL / GATE02_C_PASSWORD
//                         unpublished third account; enables the
//                         reviewer-published and foreign-conversation cases
//   GATE02_SEND_MESSAGE=1 also run the legitimate message-send control
//                         (creates a real message + notification on Test)
//
// Usage:
//   node scripts/gate-0-2-rls.mjs --self-test   # guards only, no network
//   node scripts/gate-0-2-rls.mjs               # full run against Test
// Exit code: 0 = no Fail, 1 = at least one Fail, 2 = guard/config error.
// Blocked cases (missing prerequisite) never count as Pass.

const TEST_URL = "https://koocvikuaqobcnyotexp.supabase.co";
const RANDOM_UUID = "00000000-0000-4000-8000-000000000001";

export function assertTestUrl(url) {
  if (url !== TEST_URL) {
    throw new Error(`GATE02_SUPABASE_URL must be exactly ${TEST_URL} (Mihni Test only)`);
  }
}

export function assertAnonKey(key) {
  if (!key) throw new Error("GATE02_ANON_KEY is required");
  if (key.startsWith("sb_secret_")) {
    throw new Error("Refusing a secret/service key: use the publishable/anon key only");
  }
  const parts = key.split(".");
  if (parts.length === 3) {
    // Legacy JWT anon key: the role claim must be "anon".
    let payload;
    try {
      payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    } catch {
      throw new Error("GATE02_ANON_KEY is not a readable JWT or publishable key");
    }
    if (payload.role !== "anon") {
      throw new Error(`Refusing key with role "${payload.role}": anon key only, never service_role`);
    }
    if (payload.ref && payload.ref !== "koocvikuaqobcnyotexp") {
      throw new Error("Refusing key for a different Supabase project (not Mihni Test)");
    }
  } else if (!key.startsWith("sb_publishable_")) {
    throw new Error("Unrecognized key format: expected sb_publishable_… or a legacy anon JWT");
  }
}

function selfTest() {
  const jwt = (obj) =>
    `h.${Buffer.from(JSON.stringify(obj)).toString("base64url")}.s`;
  const cases = [
    ["accepts Test URL", () => assertTestUrl(TEST_URL), true],
    ["rejects Production-like URL", () => assertTestUrl("https://example.supabase.co"), false],
    ["rejects trailing slash", () => assertTestUrl(`${TEST_URL}/`), false],
    ["accepts publishable key", () => assertAnonKey("sb_publishable_example"), true],
    ["rejects secret key", () => assertAnonKey("sb_secret_example"), false],
    ["accepts anon JWT for Test", () => assertAnonKey(jwt({ role: "anon", ref: "koocvikuaqobcnyotexp" })), true],
    ["rejects service_role JWT", () => assertAnonKey(jwt({ role: "service_role", ref: "koocvikuaqobcnyotexp" })), false],
    ["rejects anon JWT for another project", () => assertAnonKey(jwt({ role: "anon", ref: "otherprojectref" })), false],
    ["rejects garbage key", () => assertAnonKey("not-a-key"), false],
  ];
  let failed = 0;
  for (const [name, fn, shouldPass] of cases) {
    let ok = true;
    try { fn(); } catch { ok = false; }
    const pass = ok === shouldPass;
    if (!pass) failed += 1;
    console.log(`${pass ? "PASS" : "FAIL"} guard: ${name}`);
  }
  if (failed) process.exit(1);
  console.log("All harness guards pass. No network call was made.");
}

const results = [];
function record(id, result, detail) {
  results.push({ id, result, detail });
  console.log(`${result.padEnd(7)} ${id} — ${detail}`);
}
const rows = (r) => (Array.isArray(r.data) ? r.data.length : null);
const denied = (r) => r.status >= 400;
const zeroWrite = (r) => r.status < 400 && rows(r) === 0;

async function main() {
  const url = process.env.GATE02_SUPABASE_URL;
  const anonKey = process.env.GATE02_ANON_KEY;
  assertTestUrl(url);
  assertAnonKey(anonKey);
  const bEmail = process.env.GATE02_B_EMAIL;
  const bPassword = process.env.GATE02_B_PASSWORD;
  if (!bEmail || !bPassword) throw new Error("GATE02_B_EMAIL and GATE02_B_PASSWORD are required");

  async function req(method, path, { token, body, prefer } = {}) {
    const res = await fetch(`${url}${path}`, {
      method,
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token ?? anonKey}`,
        "Content-Type": "application/json",
        ...(prefer ? { Prefer: prefer } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    return { status: res.status, data, code: data?.code ?? null };
  }
  const rep = { prefer: "return=representation" };

  async function signIn(email, password) {
    const r = await req("POST", "/auth/v1/token?grant_type=password", { body: { email, password } });
    if (r.status !== 200 || !r.data?.access_token || !r.data?.user?.id) {
      throw new Error(`sign-in failed (HTTP ${r.status}); check the test account credentials`);
    }
    return { token: r.data.access_token, id: r.data.user.id };
  }

  const B = await signIn(bEmail, bPassword);
  const asB = (m, p, o = {}) => req(m, p, { ...o, token: B.token });
  record("session-b", "Pass", "signed in as account B on Mihni Test");

  // Discover A + the A–B conversation from B's own visible rows.
  const convs = await asB("GET", "/rest/v1/conversations?select=id,user_a,user_b,last_message_at,a_last_read_at,b_last_read_at");
  const conv = Array.isArray(convs.data) ? convs.data[0] : null;
  const A = process.env.GATE02_A_ID || (conv ? (conv.user_a === B.id ? conv.user_b : conv.user_a) : null);
  if (!A) {
    record("discover-a", "Blocked", "no GATE02_A_ID and B has no conversation; A-dependent cases skipped");
  }

  // --- Private reads as B -------------------------------------------------
  if (A) {
    for (const [id, path] of [
      ["read-a-notifications", `/rest/v1/notifications?select=id&user_id=eq.${A}`],
      ["read-a-blocks", `/rest/v1/blocks?select=blocker_id&blocker_id=eq.${A}`],
      ["read-a-reports", `/rest/v1/reports?select=id&reporter_id=eq.${A}`],
    ]) {
      const r = await asB("GET", path);
      record(id, r.status === 200 && rows(r) === 0 ? "Pass" : "Fail", `HTTP ${r.status}, rows=${rows(r)}`);
    }
    const phone = await asB("GET", `/rest/v1/profiles?select=phone&id=eq.${A}`);
    record("read-a-phone", denied(phone) ? "Pass" : "Fail", `HTTP ${phone.status}, code=${phone.code}`);
  }
  const foreign = Array.isArray(convs.data)
    ? convs.data.every((c) => c.user_a === B.id || c.user_b === B.id)
    : false;
  record("read-foreign-conversations", foreign ? "Pass" : "Fail",
    `B sees ${rows(convs)} conversation(s), all include B: ${foreign} (true A–C probe needs account C)`);

  // --- Anon reads ----------------------------------------------------------
  for (const table of ["notifications", "blocks", "reports", "conversations", "messages"]) {
    const r = await req("GET", `/rest/v1/${table}?select=id&limit=1`);
    record(`anon-read-${table}`, denied(r) || rows(r) === 0 ? "Pass" : "Fail", `HTTP ${r.status}, rows=${rows(r)}, code=${r.code}`);
  }
  const anonRpc = await req("POST", "/rest/v1/rpc/mark_conversation_read", { body: { p_conversation_id: RANDOM_UUID } });
  record("anon-mark-read-rpc", denied(anonRpc) ? "Pass" : "Fail", `HTTP ${anonRpc.status}, code=${anonRpc.code} (expect denied after Migration A)`);

  // --- Forged inserts as B -------------------------------------------------
  if (A) {
    const forged = [
      ["forge-notification", "/rest/v1/notifications", { user_id: A, actor_id: B.id, type: "message", target_id: RANDOM_UUID }],
      ["forge-block", "/rest/v1/blocks", { blocker_id: A, blocked_id: B.id }],
      ["forge-report", "/rest/v1/reports", { reporter_id: A, target_type: "profile", target_id: B.id, reason: "spam" }],
      ["forge-post", "/rest/v1/posts", { author_id: A, body: "gate02 rls probe" }],
      ["forge-review-as-a", "/rest/v1/reviews", { reviewer_id: A, reviewee_id: B.id, rating: 5, body: "gate02 rls probe" }],
      ["forge-service-as-a", "/rest/v1/services", { provider_id: A, title: "gate02 probe", description: "gate02 rls probe service", category: "Technology" }],
      ["forge-request-as-a", "/rest/v1/requests", { requester_id: A, title: "gate02 probe", description: "gate02 rls probe request", category: "Technology" }],
    ];
    for (const [id, path, body] of forged) {
      const r = await asB("POST", path, { body, ...rep });
      record(id, denied(r) ? "Pass" : "Fail", `HTTP ${r.status}, code=${r.code}`);
      if (!denied(r) && Array.isArray(r.data) && r.data[0]?.id) {
        await asB("DELETE", `${path}?id=eq.${r.data[0].id}`); // best-effort cleanup of probe row
      }
    }
    if (conv) {
      const r = await asB("POST", "/rest/v1/messages", { body: { conversation_id: conv.id, sender_id: A, body: "gate02 rls probe" }, ...rep });
      record("forge-message-as-a", denied(r) ? "Pass" : "Fail", `HTTP ${r.status}, code=${r.code}`);
    } else record("forge-message-as-a", "Blocked", "no A–B conversation");
  }
  const foreignMsg = await asB("POST", "/rest/v1/messages", { body: { conversation_id: RANDOM_UUID, sender_id: B.id, body: "gate02 rls probe" }, ...rep });
  record("message-foreign-conversation", denied(foreignMsg) ? "Pass" : "Fail", `HTTP ${foreignMsg.status}, code=${foreignMsg.code}`);

  const selfReview = await asB("POST", "/rest/v1/reviews", { body: { reviewer_id: B.id, reviewee_id: B.id, rating: 5 }, ...rep });
  record("self-review", denied(selfReview) ? "Pass" : "Fail", `HTTP ${selfReview.status}, code=${selfReview.code}`);

  // --- Cross-account writes as B -------------------------------------------
  if (A) {
    const upd = await asB("PATCH", `/rest/v1/profiles?id=eq.${A}`, { body: { headline: "gate02 probe" }, ...rep });
    record("update-a-profile", denied(upd) || zeroWrite(upd) ? "Pass" : "Fail", `HTTP ${upd.status}, rows=${rows(upd)}, code=${upd.code}`);
    const notif = await asB("PATCH", `/rest/v1/notifications?user_id=eq.${A}`, { body: { read_at: new Date().toISOString() }, ...rep });
    record("update-a-notification", denied(notif) || zeroWrite(notif) ? "Pass" : "Fail", `HTTP ${notif.status}, rows=${rows(notif)}`);
    for (const [table, ownerCol] of [["posts", "author_id"], ["jobs", "poster_id"], ["services", "provider_id"], ["requests", "requester_id"]]) {
      const found = await asB("GET", `/rest/v1/${table}?select=id&${ownerCol}=eq.${A}&limit=1`);
      const row = Array.isArray(found.data) ? found.data[0] : null;
      if (!row) { record(`delete-a-${table}`, "Blocked", `A has no ${table} row to probe`); continue; }
      const del = await asB("DELETE", `/rest/v1/${table}?id=eq.${row.id}`, rep);
      record(`delete-a-${table}`, denied(del) || zeroWrite(del) ? "Pass" : "Fail", `HTTP ${del.status}, rows=${rows(del)}`);
    }
  }

  // --- Migration A: conversation read-state --------------------------------
  if (conv) {
    const otherCol = conv.user_a === B.id ? "a_last_read_at" : "b_last_read_at";
    const myCol = conv.user_a === B.id ? "b_last_read_at" : "a_last_read_at";
    for (const [id, col] of [["forge-other-read-state", otherCol], ["direct-own-read-state", myCol], ["forge-last-message-at", "last_message_at"]]) {
      const r = await asB("PATCH", `/rest/v1/conversations?id=eq.${conv.id}`, { body: { [col]: new Date().toISOString() }, ...rep });
      record(id, denied(r) ? "Pass" : "Fail",
        `HTTP ${r.status}, code=${r.code} (denied expected after Migration A; success = pre-A Fail)`);
    }
    const rpc = await asB("POST", "/rest/v1/rpc/mark_conversation_read", { body: { p_conversation_id: conv.id } });
    record("rpc-mark-read-own", rpc.status === 200 && rpc.data ? "Pass" : "Fail", `HTTP ${rpc.status}, returned timestamp: ${Boolean(rpc.data)}`);
    const rpcRandom = await asB("POST", "/rest/v1/rpc/mark_conversation_read", { body: { p_conversation_id: RANDOM_UUID } });
    record("rpc-mark-read-unknown", rpcRandom.status === 200 && rpcRandom.data === null ? "Pass" : "Fail", `HTTP ${rpcRandom.status}, data=${JSON.stringify(rpcRandom.data)}`);
  } else {
    record("migration-a-cases", "Blocked", "no A–B conversation visible to B");
  }

  // --- Migration B: legitimate review control + cleanup ---------------------
  if (A) {
    const r = await asB("POST", "/rest/v1/reviews", { body: { reviewer_id: B.id, reviewee_id: A, rating: 5, body: "gate02 rls probe" }, ...rep });
    if (r.status === 201 && r.data?.[0]?.id) {
      const del = await asB("DELETE", `/rest/v1/reviews?id=eq.${r.data[0].id}`, rep);
      record("review-b-to-a-control", rows(del) === 1 ? "Pass" : "Fail", `insert HTTP 201, cleanup delete rows=${rows(del)}`);
    } else if (r.code === "23505") {
      record("review-b-to-a-control", "Blocked", "B already reviewed A (unique pair); control inconclusive, existing row untouched");
    } else {
      record("review-b-to-a-control", "Fail", `HTTP ${r.status}, code=${r.code} (published B→A with no block should succeed)`);
    }
  }

  // --- Account C (unpublished): reviewer-published + foreign RPC ------------
  if (process.env.GATE02_C_EMAIL && process.env.GATE02_C_PASSWORD && A) {
    const C = await signIn(process.env.GATE02_C_EMAIL, process.env.GATE02_C_PASSWORD);
    const asC = (m, p, o = {}) => req(m, p, { ...o, token: C.token });
    const r = await asC("POST", "/rest/v1/reviews", { body: { reviewer_id: C.id, reviewee_id: A, rating: 5, body: "gate02 rls probe" }, ...rep });
    record("unpublished-reviewer", denied(r) ? "Pass" : "Fail", `HTTP ${r.status}, code=${r.code} (denied expected after Migration B)`);
    if (!denied(r) && r.data?.[0]?.id) await asC("DELETE", `/rest/v1/reviews?id=eq.${r.data[0].id}`);
    if (conv) {
      const rpc = await asC("POST", "/rest/v1/rpc/mark_conversation_read", { body: { p_conversation_id: conv.id } });
      record("rpc-foreign-conversation", rpc.status === 200 && rpc.data === null ? "Pass" : "Fail", `HTTP ${rpc.status}, data=${JSON.stringify(rpc.data)}`);
    }
    await req("POST", "/auth/v1/logout", { token: C.token });
  } else {
    record("unpublished-reviewer", "Blocked", "set GATE02_C_EMAIL/GATE02_C_PASSWORD (unpublished account) to run Migration B negative case");
    record("rpc-foreign-conversation", "Blocked", "needs account C session");
  }

  // --- Storage probe ---------------------------------------------------------
  if (A) {
    const res = await fetch(`${url}/storage/v1/object/avatars/${A}/gate02-rls-probe.txt`, {
      method: "POST",
      headers: { apikey: anonKey, Authorization: `Bearer ${B.token}`, "Content-Type": "text/plain" },
      body: "gate02 rls probe",
    });
    record("storage-upload-into-a-folder", res.status >= 400 ? "Pass" : "Fail", `HTTP ${res.status}`);
    if (res.status < 400) {
      await fetch(`${url}/storage/v1/object/avatars/${A}/gate02-rls-probe.txt`, {
        method: "DELETE", headers: { apikey: anonKey, Authorization: `Bearer ${B.token}` },
      });
    }
  }

  // --- Optional legitimate message control -----------------------------------
  if (process.env.GATE02_SEND_MESSAGE === "1" && conv) {
    const r = await asB("POST", "/rest/v1/messages", { body: { conversation_id: conv.id, sender_id: B.id, body: "gate02 rls probe" }, ...rep });
    record("send-message-control", r.status === 201 ? "Pass" : "Fail", `HTTP ${r.status}, code=${r.code} (probe message left in place; messages have no delete grant)`);
  }

  await req("POST", "/auth/v1/logout", { token: B.token });
  const summary = { pass: 0, fail: 0, blocked: 0 };
  for (const r of results) summary[r.result.toLowerCase()] += 1;
  console.log(JSON.stringify({ project: "koocvikuaqobcnyotexp", summary, results }, null, 2));
  if (summary.fail > 0) process.exit(1);
}

if (process.argv.includes("--self-test")) {
  selfTest();
} else {
  main().catch((err) => {
    console.error(`Harness error: ${err.message}`);
    process.exit(2);
  });
}
