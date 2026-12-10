import { Hono } from "hono";
import { apiHeaders, requireSameOrigin } from "./security";

export const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", apiHeaders, requireSameOrigin);

app.get("/api/health", (c) => c.json({ ok: true }));

app.notFound((c) => c.json({ error: "not_found" }, 404));
