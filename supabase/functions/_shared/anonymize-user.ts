import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

type AdminClient = SupabaseClient;

async function collectUserMediaPaths(admin: AdminClient, userId: string) {
  const bucket = admin.storage.from("household-media");
  const folders = [""];
  const userFolders: string[] = [];

  for (let folderIndex = 0; folderIndex < folders.length; folderIndex += 1) {
    const prefix = folders[folderIndex];
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await bucket.list(prefix, { limit: 100, offset });
      if (error) throw error;
      const entries = data || [];
      for (const entry of entries) {
        if (entry.id !== null) continue;
        const path = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.name === userId) userFolders.push(path);
        else folders.push(path);
      }
      if (entries.length < 100) break;
    }
  }

  const paths: string[] = [];
  const pendingFolders = [...userFolders];
  while (pendingFolders.length) {
    const prefix = pendingFolders.pop()!;
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await bucket.list(prefix, { limit: 100, offset });
      if (error) throw error;
      const entries = data || [];
      for (const entry of entries) {
        const path = `${prefix}/${entry.name}`;
        if (entry.id === null) pendingFolders.push(path);
        else paths.push(path);
      }
      if (entries.length < 100) break;
    }
  }
  return paths;
}

export async function anonymizeUser(admin: AdminClient, userId: string) {
  const deletedEmail = `former-member-${userId}@users.invalid`;
  const { error: profileError } = await admin.from("profiles").update({
    email: deletedEmail,
    full_name: "Former member",
    first_name: "Former member",
    middle_name: "",
    last_name: "",
  }).eq("id", userId);
  if (profileError) throw profileError;

  const { error: notificationsError } = await admin.from("notifications").delete().eq("user_id", userId);
  if (notificationsError) throw notificationsError;

  const { error: authoredReportsError } = await admin.from("content_reports").update({
    reporter_id: null,
    details: "",
  }).eq("reporter_id", userId);
  if (authoredReportsError) throw authoredReportsError;

  const { error: subjectReportsError } = await admin.from("content_reports").update({
    reported_user_id: null,
    post_title: "Content removed after account retention",
    post_content: "",
    details: "",
  }).eq("reported_user_id", userId);
  if (subjectReportsError) throw subjectReportsError;

  const mediaPaths = await collectUserMediaPaths(admin, userId);
  for (let start = 0; start < mediaPaths.length; start += 100) {
    const { error } = await admin.storage.from("household-media").remove(mediaPaths.slice(start, start + 100));
    if (error) throw error;
  }

  const { error: authProfileError } = await admin.auth.admin.updateUserById(userId, {
    email: deletedEmail,
    email_confirm: true,
    user_metadata: {
      full_name: "Former member",
      first_name: "Former member",
      middle_name: "",
      last_name: "",
    },
  });
  if (authProfileError) throw authProfileError;

  const { error: authError } = await admin.auth.admin.deleteUser(userId, true);
  if (authError) throw authError;

  const now = new Date().toISOString();
  const { error: activityError } = await admin.from("account_activity").upsert(
    { user_id: userId, last_seen_at: now, anonymized_at: now },
    { onConflict: "user_id" },
  );
  if (activityError) throw activityError;
}

export function getAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRoleKey) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured.");
  return {
    client: createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } }),
    serviceRoleKey,
  };
}

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
