import { runDurableObjectAlarm } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { type User, b64, newUser, pairUp, request } from "./helpers";

const invite = async (u: User) => (await (await request("POST", "/api/invites", { user: u, body: { commit: b64(32) } })).json<{ id: string }>()).id;
const join = (id: string, user: User) => request("POST", `/api/invites/${id}/join`, { user, body: { publicKey: b64(32), mac: b64(32) } });
const reveal = (id: string, user: User) => request("POST", `/api/invites/${id}/reveal`, { user, body: { publicKey: b64(32), nonce: b64(32), mac: b64(32) } });
const confirm = (id: string, user: User) => request("POST", `/api/invites/${id}/confirm`, { user });
const me = async (user: User) => (await request("GET", "/api/me", { user })).json<any>();

test("ghép cặp thành công", async () => {
  const a = await newUser(), b = await newUser();
  const id = await pairUp(a, b);
  expect((await me(a)).room).toMatchObject({ id, partnerId: b.id });
  expect((await me(b)).room).toMatchObject({ id, partnerId: a.id });
});

test("một người xác nhận thì chưa thành cặp", async () => {
  const a = await newUser(), b = await newUser(), id = await invite(a);
  await join(id, b); await reveal(id, a); await confirm(id, a);
  expect((await me(a)).room).toBeNull();
  expect((await me(b)).room).toBeNull();
});

test("không ghép với chính mình", async () => {
  const a = await newUser();
  expect((await join(await invite(a), a)).status).toBe(409);
});

test("lời mời chỉ một người nhận được, người thứ ba không xem được", async () => {
  const a = await newUser(), b = await newUser(), c = await newUser(), id = await invite(a);
  expect((await join(id, b)).status).toBe(200);
  expect((await join(id, c)).status).toBe(404);
  expect((await request("GET", `/api/invites/${id}`, { user: c })).status).toBe(404);
  expect((await confirm(id, c)).status).toBe(404);
});

test("không nhảy cóc bước", async () => {
  const a = await newUser(), b = await newUser(), id = await invite(a);
  expect((await reveal(id, a)).status).toBe(409);
  await join(id, b);
  expect((await confirm(id, a)).status).toBe(409);
  expect((await reveal(id, b)).status).toBe(409);
  await reveal(id, a);
  expect((await reveal(id, a)).status).toBe(409);
});

test("người đang có cặp không mời hay nhận lời được", async () => {
  const a = await newUser(), b = await newUser(), c = await newUser();
  await pairUp(a, b);
  expect((await request("POST", "/api/invites", { user: a, body: { commit: b64(32) } })).status).toBe(409);
  expect((await join(await invite(c), a)).status).toBe(409);
});

test("hai lời mời cùng lúc: chỉ một thành cặp", async () => {
  const a = await newUser(), b = await newUser(), c = await newUser();
  const x = await invite(a), y = await invite(a);
  await join(x, b); await reveal(x, a); await join(y, c); await reveal(y, a);
  await confirm(x, b); await confirm(y, c);
  const status = [(await confirm(x, a)).status, (await confirm(y, a)).status].sort();
  expect(status).toEqual([200, 409]);
});

test("lời mời hết hạn", async () => {
  const a = await newUser(), b = await newUser(), id = await invite(a);
  await runDurableObjectAlarm(env.INVITES.getByName(id));
  expect((await join(id, b)).status).toBe(404);
});

test("hủy lời mời khi emoji không khớp", async () => {
  const a = await newUser(), b = await newUser(), id = await invite(a);
  await join(id, b);
  expect((await request("DELETE", `/api/invites/${id}`, { user: b })).status).toBe(200);
  expect((await reveal(id, a)).status).toBe(404);
});

test.each(["khong-co", crypto.randomUUID()])("lời mời lạ %s trả 404", async (id) =>
  expect((await join(id, await newUser())).status).toBe(404));

test.each([{}, { commit: "ngắn" }, { commit: 1 }, { commit: "a".repeat(5000) }])("commit rác %j", async (body) =>
  expect((await request("POST", "/api/invites", { user: await newUser(), body })).status).toBe(400));
