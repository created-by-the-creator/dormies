import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, getAdminClient, anonymizeUser } from "../_shared/anonymize-user.ts";

const actions = ["dismiss", "remove_post", "suspend", "terminate"] as const;
type Action = (typeof actions)[number];
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  try {
    const authorization = request.headers.get("Authorization");
    const token = authorization?.replace(/^Bearer\s+/i, "");
    if (!token) return respond({ error: "Authentication is required." }, 401);

    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!url || !anonKey) throw new Error("Supabase URL and publishable key must be configured.");
    const authClient = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: userData, error: userError } = await authClient.auth.getUser(token);
    if (userError || !userData.user) return respond({ error: "A valid user session is required." }, 401);

    const { client: admin } = getAdminClient();
    const { data: moderator, error: moderatorError } = await admin.from("platform_moderators")
      .select("user_id").eq("user_id", userData.user.id).maybeSingle();
    if (moderatorError) throw moderatorError;
    if (!moderator) return respond({ error: "Only appointed Dormies moderators can review reports." }, 403);

    const payload = await request.json();
    const reportId = typeof payload.reportId === "string" ? payload.reportId : "";
    const action = payload.action as Action;
    const suspensionDays = Number(payload.suspensionDays);
    if (!uuidPattern.test(reportId) || !actions.includes(action)) return respond({ error: "Invalid report review request." }, 400);
    if (action === "suspend" && ![1, 7, 30, 90, 365].includes(suspensionDays)) {
      return respond({ error: "Choose a valid suspension duration." }, 400);
    }

    const { data: report, error: reportError } = await admin.from("content_reports")
      .select("id, reported_user_id, household_id, announcement_id, status")
      .eq("id", reportId).maybeSingle();
    if (reportError) throw reportError;
    if (!report) return respond({ error: "Report not found." }, 404);
    if (report.status !== "pending") return respond({ error: "This report has already been reviewed." }, 409);

    if (action === "dismiss") {
      const { error } = await admin.from("content_reports").update({
        status: "dismissed",
        moderation_action: action,
        moderator_id: userData.user.id,
        reviewed_at: new Date().toISOString(),
      }).eq("id", reportId).eq("status", "pending");
      if (error) throw error;
      return respond({ status: "dismissed" });
    }

    if (!report.reported_user_id) return respond({ error: "The reported account is no longer available." }, 409);
    if (action === "remove_post") {
      if (!report.announcement_id) return respond({ error: "The reported post is no longer available." }, 409);
      const { data: post, error: postError } = await admin.from("announcements")
        .select("media").eq("id", report.announcement_id).eq("household_id", report.household_id).maybeSingle();
      if (postError) throw postError;
      const { error } = await admin.from("announcements").delete()
        .eq("id", report.announcement_id).eq("household_id", report.household_id);
      if (error) throw error;
      const mediaPaths = Array.isArray(post?.media)
        ? post.media.flatMap((item: unknown) => typeof item === "object" && item !== null && "path" in item && typeof item.path === "string" ? [item.path] : [])
        : [];
      if (mediaPaths.length) {
        const { error: storageError } = await admin.storage.from("household-media").remove(mediaPaths);
        if (storageError) console.warn("Removed Board post media could not be cleaned up:", storageError.message);
      }
    } else if (action === "suspend") {
      const { error } = await admin.auth.admin.updateUserById(report.reported_user_id, {
        ban_duration: `${suspensionDays * 24}h`,
      });
      if (error) throw error;
    } else {
      await anonymizeUser(admin, report.reported_user_id);
    }

    const { error: reviewError } = await admin.from("content_reports").update({
      status: "verified",
      moderation_action: action,
      moderator_id: userData.user.id,
      reviewed_at: new Date().toISOString(),
    }).eq("id", reportId).eq("status", "pending");
    if (reviewError) throw reviewError;
    return respond({ status: "verified", action });
  } catch (error) {
    console.error("moderate-report failed:", error);
    return respond({ error: "The moderation action could not be completed. Check the function logs." }, 500);
  }
});
