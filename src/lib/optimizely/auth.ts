interface TokenCache {
  token: string;
  expiresAt: number;
}

interface OAuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
}

let tokenCache: TokenCache | null = null;

const EXPIRY_BUFFER_MS = 30_000;
const TOKEN_ENDPOINT = "https://api.cms.optimizely.com/oauth/token";

// One token request at a time: callers that arrive while it is in flight share it, instead of
// each asking the token endpoint (which rate-limits) for its own.
let inflight: Promise<string> | null = null;

export async function getManagementToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + EXPIRY_BUFFER_MS) {
    return tokenCache.token;
  }
  inflight ??= requestToken().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function requestToken(): Promise<string> {
  const now = Date.now();
  const clientId = process.env.OPTIMIZELY_CMS_CLIENT_ID;
  const clientSecret = process.env.OPTIMIZELY_CMS_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "OPTIMIZELY_CMS_CLIENT_ID and OPTIMIZELY_CMS_CLIENT_SECRET must be set for management API calls"
    );
  }

  // The token endpoint answers 429 when several seed runs start at once; wait and retry.
  let response: Response;
  for (let attempt = 0; ; attempt++) {
    response = await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret,
      }),
      cache: "no-store",
    });
    if (response.status !== 429 || attempt >= 4) break;
    const retryAfter = Number(response.headers.get("retry-after"));
    await new Promise((r) => setTimeout(r, (retryAfter > 0 ? retryAfter : 2 ** attempt * 2) * 1000));
  }

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `Failed to obtain Optimizely management token: ${response.status} ${errorBody}`
    );
  }

  const data: OAuthTokenResponse = await response.json();

  tokenCache = {
    token: data.access_token,
    expiresAt: now + data.expires_in * 1000,
  };

  return tokenCache.token;
}
