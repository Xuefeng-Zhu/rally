// Central place for configuration. Every value comes from the environment; nothing secret is committed.
export const env = {
  get waKey() { return process.env.LINQ_WHATSAPP_API_KEY || ""; },
  get waSecret() { return process.env.LINQ_WHATSAPP_WEBHOOK_SECRET || ""; },
  get bridgeReady() { return Boolean(env.waKey && env.waSecret && env.linqApiKey && env.linqWebhookSecret && env.publicBaseUrl); },
  get linqApiKey() { return process.env.LINQ_API_KEY || ""; },
  get linqApiBase() { return (process.env.LINQ_API_BASE || "https://api.linqapp.com/api/partner/v3").replace(/\/+$/, ""); },
  get linqWebhookSecret() { return process.env.LINQ_WEBHOOK_SECRET || ""; },
  get linqPhone() { return process.env.LINQ_PHONE_E164 || process.env.NEXT_PUBLIC_LINQ_PHONE_E164 || ""; },
  get hashSecret() { return process.env.HASH_SECRET || ""; },
  get msIngestKey() { return process.env.MS_INGEST_KEY || ""; },
  get msProjectId() { return process.env.MS_PROJECT_ID || ""; },
  get msProjectSlug() { return process.env.MS_PROJECT_SLUG || ""; },
  get msUsersEndpoint() { return process.env.MS_USERS_ENDPOINT || "https://app.merryshipmas.com/api/v1/public/users"; },
  get publicBaseUrl() {
    const u = process.env.PUBLIC_BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
    return u.replace(/\/+$/, "");
  },
  get timezone() { return process.env.RALLY_TZ || "America/Los_Angeles"; },
  get proactiveDailyCap() { return Number(process.env.RALLY_PROACTIVE_DAILY_CAP || 6); },
  get hardDailyCap() { return Number(process.env.RALLY_HARD_DAILY_CAP || 40); },
  get nudgeAfterMin() { return Number(process.env.RALLY_NUDGE_AFTER_MIN || 60); },
  get cronSecret() { return process.env.CRON_SECRET || ""; },
  get storeDriver() { return process.env.RALLY_STORE || ""; },
};
