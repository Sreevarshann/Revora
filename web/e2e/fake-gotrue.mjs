// A minimal local stand-in for Supabase Auth (GoTrue), for the sign-in and sign-out e2e tests.
// It never talks to Supabase. It answers the two calls the web server makes for a session:
//   GET  /auth/v1/user    -> the user for a known, not-revoked access token, else 401
//   POST /auth/v1/logout  -> revokes the token, 204
// plus GET /__state, which the tests read to confirm the server really signed out.
import http from "node:http";

const port = Number(process.argv[2] ?? 8199);
const revoked = new Set();
let logouts = 0;
const USER_DELAY_MS = 300;

function bearer(req) {
  const h = req.headers.authorization ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

function payload(token) {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

http
  .createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    const json = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (url.pathname === "/__state") return json(200, { logouts, revoked: revoked.size });
    if (url.pathname === "/auth/v1/user" && req.method === "GET") {
      const token = bearer(req);
      const claims = token && !revoked.has(token) ? payload(token) : null;
      if (!claims) return json(401, { code: 401, error_code: "bad_jwt", msg: "invalid token" });
      // Like a real network hop: the server-rendered page body streams in after the shell has
      // hydrated and its own queries have answered, which is the hydration race tested here.
      setTimeout(() => json(200, { id: claims.sub, aud: "authenticated", role: "authenticated", email: claims.email, app_metadata: {}, user_metadata: {} }), USER_DELAY_MS);
      return;
    }
    if (url.pathname === "/auth/v1/logout" && req.method === "POST") {
      const token = bearer(req);
      if (token) revoked.add(token);
      logouts += 1;
      res.writeHead(204);
      return res.end();
    }
    return json(404, { msg: "not found" });
  })
  .listen(port, "127.0.0.1", () => console.log(`fake gotrue on ${port}`));
