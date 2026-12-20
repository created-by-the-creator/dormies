import { getAdminClient, corsHeaders } from "../_shared/anonymize-user.ts";

type JsonRecord = Record<string, unknown>;
type PushKind = "announcement" | "notification" | "helpies" | "helpies_normal" | "bill";
type PreferenceColumn = "board" | "packages" | "bills" | "lost_found" | "helpies";
type UserNotificationPreferences = {
  user_id: string;
  board: boolean;
  packages: boolean;
  bills: boolean;
  lost_found: boolean;
  helpies: boolean;
  routine_sound: boolean;
  emergency_sound: boolean;
};

type FirebaseServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

const textEncoder = new TextEncoder();
let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAt = 0;

function respond(body: JsonRecord, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-dormies-push-secret",
      "Content-Type": "application/json",
    },
  });
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : "";
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function encodeJson(value: JsonRecord) {
  return base64Url(textEncoder.encode(JSON.stringify(value)));
}

function decodePrivateKey(pem: string) {
  const contents = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");
  const binary = atob(contents);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function getFirebaseAccessToken(account: FirebaseServiceAccount) {
  if (cachedAccessToken && Date.now() < cachedAccessTokenExpiresAt - 60_000) {
    return cachedAccessToken;
  }

  const issuedAt = Math.floor(Date.now() / 1000);
  const unsignedAssertion = [
    encodeJson({ alg: "RS256", typ: "JWT" }),
    encodeJson({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: issuedAt,
      exp: issuedAt + 3600,
    }),
  ].join(".");
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    decodePrivateKey(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    privateKey,
    textEncoder.encode(unsignedAssertion),
  ));
  const assertion = `${unsignedAssertion}.${base64Url(signature)}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) throw new Error("Firebase authorization failed. Check the service-account configuration.");

  const tokenResponse: unknown = await response.json();
  if (!isRecord(tokenResponse) || typeof tokenResponse.access_token !== "string") {
    throw new Error("Firebase did not return an access token.");
  }
  const expiresIn = typeof tokenResponse.expires_in === "number" ? tokenResponse.expires_in : 3600;
  cachedAccessToken = tokenResponse.access_token;
  cachedAccessTokenExpiresAt = Date.now() + expiresIn * 1000;
  return cachedAccessToken;
}

function getServiceAccount(): FirebaseServiceAccount {
  const rawAccount = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if (!rawAccount) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must be configured.");
  const parsed: unknown = JSON.parse(rawAccount);
  if (
    !isRecord(parsed)
    || typeof parsed.project_id !== "string"
    || typeof parsed.client_email !== "string"
    || typeof parsed.private_key !== "string"
  ) {
    throw new Error("The Firebase service-account secret is missing required fields.");
  }
  return {
    project_id: parsed.project_id,
    client_email: parsed.client_email,
    private_key: parsed.private_key,
  };
}

async function getRecipients(admin: ReturnType<typeof getAdminClient>["client"], table: string, record: JsonRecord) {
  if (table === "notifications") {
    if (record.kind === "alert") return [];
    const userId = stringValue(record.user_id);
    return userId ? [userId] : [];
  }

  const householdId = stringValue(record.household_id);
  const senderId = stringValue(table === "announcements" ? record.author_id : record.reporter_id);
  if (!householdId) throw new Error("A household event was missing its household identifier.");

  const { data, error } = await admin.from("household_members").select("user_id").eq("household_id", householdId);
  if (error) throw error;
  return [...new Set((data || []).map((member) => member.user_id).filter((userId) => userId && userId !== senderId))];
}

function getPreferenceColumn(table: string, record: JsonRecord): PreferenceColumn | null {
  if (table === "announcements") return "board";
  if (table === "emergency_alerts") return "helpies";
  const kind = stringValue(record.kind);
  if (kind === "announcement" || kind === "board") return "board";
  if (kind === "package" || kind === "packages") return "packages";
  if (kind === "bill" || kind === "bills") return "bills";
  if (kind === "lost_found" || kind === "lost-found") return "lost_found";
  if (kind === "alert" || kind === "helpies" || kind === "helpies_normal") return "helpies";
  return null;
}

async function sendToDevice(
  token: string,
  accessToken: string,
  projectId: string,
  title: string,
  body: string,
  route: string,
  kind: PushKind,
  channelId: string,
  soundEnabled: boolean,
) {
  const urgent = kind === "helpies";
  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          token,
          notification: { title, body },
          android: {
            priority: urgent ? "HIGH" : "NORMAL",
            notification: {
              channel_id: channelId,
              ...(soundEnabled ? { sound: "default" } : {}),
            },
          },
          apns: {
            headers: { "apns-priority": urgent ? "10" : "5" },
            payload: { aps: soundEnabled ? { sound: "default" } : {} },
          },
          data: { kind, route },
        },
      }),
    },
  );

  if (response.ok) return { delivered: true, invalidToken: false };
  let status = "";
  try {
    const errorResponse: unknown = await response.json();
    if (isRecord(errorResponse) && isRecord(errorResponse.error)) {
      status = stringValue(errorResponse.error.status);
      const details = errorResponse.error.details;
      if (Array.isArray(details)) {
        const unregistered = details.some((detail) =>
          isRecord(detail) && detail.errorCode === "UNREGISTERED"
        );
        if (unregistered) return { delivered: false, invalidToken: true };
      }
    }
  } catch {
    status = "";
  }
  console.error("Firebase message delivery failed:", response.status, status || "unknown");
  return { delivered: false, invalidToken: false };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  const expectedSecret = Deno.env.get("DORMIES_PUSH_SECRET");
  if (!expectedSecret || request.headers.get("X-Dormies-Push-Secret") !== expectedSecret) {
    return respond({ error: "Push dispatch is not authorized." }, 401);
  }

  try {
    const payload: unknown = await request.json();
    if (!isRecord(payload) || payload.type !== "INSERT" || payload.schema !== "public") {
      return respond({ error: "Unsupported push event." }, 400);
    }
    const table = stringValue(payload.table);
    const record = payload.record;
    if (!["announcements", "emergency_alerts", "notifications"].includes(table) || !isRecord(record)) {
      return respond({ error: "Unsupported push event." }, 400);
    }

    const { client: admin } = getAdminClient();
    let recipients = await getRecipients(admin, table, record);
    if (!recipients.length) return respond({ delivered: 0 });

    const preferenceColumn = getPreferenceColumn(table, record);
    const { data: preferenceRows, error: preferenceError } = await admin.from("notification_preferences")
      .select("user_id, board, packages, bills, lost_found, helpies, routine_sound, emergency_sound")
      .in("user_id", recipients);
    if (preferenceError) throw preferenceError;
    const preferencesByUser = new Map(((preferenceRows || []) as UserNotificationPreferences[]).map((row) => [row.user_id, row]));
    if (preferenceColumn) {
      recipients = recipients.filter((userId) => preferencesByUser.get(userId)?.[preferenceColumn] !== false);
    }
    if (!recipients.length) return respond({ delivered: 0, suppressed: "recipient preferences" });

    const { data: devices, error: deviceError } = await admin.from("device_push_tokens")
      .select("token, user_id").in("user_id", recipients);
    if (deviceError) throw deviceError;
    const devicesByToken = new Map<string, string>();
    for (const device of devices || []) {
      if (device.token && device.user_id) devicesByToken.set(device.token, device.user_id);
    }
    const tokens = [...devicesByToken.keys()];
    if (!tokens.length) return respond({ delivered: 0 });

    let title: string;
    let body: string;
    let route: string;
    let kind: PushKind;
    if (table === "emergency_alerts") {
      const emergency = record.urgency !== "normal";
      title = emergency ? "Helpies emergency alert" : "Helpies assistance request";
      body = emergency
        ? "A housemate sent an emergency Helpies request. Open Dormies for details."
        : "A housemate asked for assistance. Open Dormies to respond.";
      route = "/app/helpies";
      kind = emergency ? "helpies" : "helpies_normal";
    } else if (table === "announcements") {
      title = "New Board post";
      body = stringValue(record.title) || "A housemate shared a household update.";
      route = "/app/board";
      kind = "announcement";
    } else {
      // DueBuddy reminders are stored as per-user notification rows so every
      // housemate gets one. Show the bill details and open the bills page.
      const billReminder = stringValue(record.kind) === "bill";
      title = stringValue(record.title) || (billReminder ? "Bill reminder" : "Dormies notification");
      body = stringValue(record.message) || (billReminder
        ? "An upcoming household bill needs attention."
        : "You have a new household notification. Open Dormies to view it.");
      route = billReminder ? "/app/bills" : "/app/notifications";
      kind = billReminder ? "bill" : "notification";
    }

    const serviceAccount = getServiceAccount();
    const accessToken = await getFirebaseAccessToken(serviceAccount);
    const results = await Promise.all(tokens.map((token) => {
      const preferences = preferencesByUser.get(devicesByToken.get(token) || "");
      const urgent = kind === "helpies";
      const soundEnabled = urgent ? preferences?.emergency_sound !== false : preferences?.routine_sound !== false;
      const channelId = urgent
        ? soundEnabled ? "helpies_emergency" : "helpies_emergency_silent"
        : soundEnabled ? "household_updates" : "household_updates_silent";
      return sendToDevice(token, accessToken, serviceAccount.project_id, title, body, route, kind, channelId, soundEnabled);
    }));
    const invalidTokens = tokens.filter((_, index) => results[index].invalidToken);
    if (invalidTokens.length) {
      const { error } = await admin.from("device_push_tokens").delete().in("token", invalidTokens);
      if (error) throw error;
    }
    const delivered = results.filter((result) => result.delivered).length;
    const failed = results.length - delivered - invalidTokens.length;
    if (failed) return respond({ delivered, failed }, 502);
    return respond({ delivered, failed: 0 });
  } catch (error) {
    console.error("send-household-push failed:", error);
    return respond({ error: "Push notification delivery failed. Check the Edge Function logs." }, 500);
  }
});
