import { getAdminClient, anonymizeUser, corsHeaders } from "../_shared/anonymize-user.ts";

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
    const authorization = request.headers.get("Authorization") || "";
    const { client: admin, serviceRoleKey } = getAdminClient();
    if (authorization !== `Bearer ${serviceRoleKey}`) return respond({ error: "Service authorization is required." }, 401);

    const cutoff = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
    const failures: string[] = [];
    let processed = 0;
    let cursorTime: string | null = null;
    let cursorId: string | null = null;

    for (;;) {
      let query = admin.from("account_activity").select("user_id, last_seen_at")
        .is("anonymized_at", null).lt("last_seen_at", cutoff)
        .order("last_seen_at", { ascending: true }).order("user_id", { ascending: true }).limit(100);
      if (cursorTime && cursorId) {
        query = query.or(`last_seen_at.gt.${cursorTime},and(last_seen_at.eq.${cursorTime},user_id.gt.${cursorId})`);
      }
      const { data, error } = await query;
      if (error) throw error;
      const rows = data || [];
      if (!rows.length) break;

      for (const row of rows) {
        cursorTime = row.last_seen_at;
        cursorId = row.user_id;
        try {
          await anonymizeUser(admin, row.user_id);
          processed += 1;
        } catch (error) {
          console.error("Could not anonymize an inactive account:", error);
          failures.push(row.user_id);
        }
      }
      if (rows.length < 100) break;
    }

    if (failures.length) return respond({ processed, failed: failures.length }, 500);
    return respond({ processed, failed: 0 });
  } catch (error) {
    console.error("cleanup-inactive-accounts failed:", error);
    return respond({ error: "Inactive account cleanup failed. Check the function logs." }, 500);
  }
});
