// Secret không có trong wrangler.jsonc nên khai báo riêng. Thiếu secret nào thì tính năng đó tắt.
type Secrets = { SIGNUP_CODE?: string; VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_JWK?: string };
export type Bindings = Env & Secrets;
export type AppEnv = { Bindings: Bindings; Variables: { userId: string; signedInAt: number } };
