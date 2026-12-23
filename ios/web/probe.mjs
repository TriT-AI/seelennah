// Thăm dò safaridriver trên Simulator: phiên, script, passkey ảo của WebDriver.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const UDID = process.env.UDID, OUT = process.env.SHOTS;
mkdirSync(OUT, { recursive: true });
const call = async (method, path, body) => {
  const res = await fetch(`http://localhost:4444${path}`, { method, ...(body && { body: JSON.stringify(body) }) });
  const { value } = await res.json();
  if (!res.ok) throw new Error(`${path}: ${JSON.stringify(value).slice(0, 400)}`);
  return value;
};
const shot = (name) => execFileSync("xcrun", ["simctl", "io", UDID, "screenshot", `${OUT}/w-${name}.png`]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const s = await call("POST", "/session", { capabilities: { alwaysMatch: { browserName: "Safari", platformName: "iOS", "safari:useSimulator": true, "safari:deviceUDID": UDID } } });
console.log("SESSION", JSON.stringify(s));
const at = `/session/${s.sessionId}`;
const run = (script, ...args) => call("POST", `${at}/execute/sync`, { script, args });
const attempt = async (name, job) => { try { console.log(name, JSON.stringify(await job())); } catch (e) { console.log(name, "HỎNG", e.message); } };
await call("POST", `${at}/url`, { url: "http://localhost:4173/" });
await sleep(4000);
shot("welcome");
await attempt("ENV", () => run("return {ua: navigator.userAgent, secure: isSecureContext, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, safe: getComputedStyle(document.documentElement).paddingTop, pk: typeof PublicKeyCredential}"));
await attempt("VIRTUAL", () => call("POST", `${at}/webauthn/authenticator`, { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, isUserConsenting: true }));
await attempt("PATCH", () => run("const o = navigator.credentials.create; navigator.credentials.create = () => 1; const ok = navigator.credentials.create() === 1; navigator.credentials.create = o; return ok"));
await attempt("CLICK", async () => {
  const el = await call("POST", `${at}/element`, { using: "xpath", value: "//button[contains(., 'Bắt đầu')]" });
  await call("POST", `${at}/element/${Object.values(el)[0]}/click`, {});
  await sleep(1500);
  const field = await call("POST", `${at}/element`, { using: "css selector", value: "input" });
  await call("POST", `${at}/element/${Object.values(field)[0]}/click`, {});
  await sleep(1500);
  shot("keyboard");
  await call("POST", `${at}/element/${Object.values(field)[0]}/value`, { text: "An Thử" });
  shot("typed");
  return run("return [document.querySelector('input').value, visualViewport.height, innerHeight]");
});
await call("DELETE", at);
