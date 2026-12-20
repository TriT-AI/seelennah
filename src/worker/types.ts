// Secret không có trong wrangler.jsonc nên khai báo riêng. Thiếu secret nào thì tính năng đó tắt.
type Secrets = { VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_JWK?: string; ADZUNA_APP_ID?: string; ADZUNA_APP_KEY?: string; JOBS_KEK?: string; JOBS_KEK_OLD?: string };
export type Bindings = Env & Secrets;
export type AppEnv = { Bindings: Bindings; Variables: { userId: string; signedInAt: number } };
