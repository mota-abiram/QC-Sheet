import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

// Sends a task-assignment email to an employee via Resend.
// Required secrets:
//   RESEND_API_KEY   - your Resend API key
//   TASK_EMAIL_FROM  - verified sender, e.g. "Trackr <tasks@yourdomain.com>"
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Authenticate the caller.
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header");
    const { data: { user }, error: userError } = await supabase.auth.getUser(
      authHeader.replace("Bearer ", ""),
    );
    if (userError || !user) throw new Error("Unauthorized");

    const {
      to,
      toName,
      taskDescription,
      taskDate,
      category,
      assignedByName,
      clientName,
    } = await req.json();

    if (!to || !taskDescription) {
      return new Response(
        JSON.stringify({ error: "Missing 'to' or 'taskDescription'" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const apiKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("TASK_EMAIL_FROM");
    if (!apiKey || !from) {
      return new Response(
        JSON.stringify({
          error: "Email not configured",
          hint: "Set RESEND_API_KEY and TASK_EMAIL_FROM secrets on the send-task-email function.",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const prettyCategory = String(category || "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;margin:auto">
        <h2 style="margin:0 0 4px">New task assigned to you</h2>
        ${clientName ? `<p style="color:#666;margin:0 0 16px">Client: <strong>${clientName}</strong></p>` : ""}
        <div style="border:1px solid #e5e7eb;border-radius:8px;padding:16px;margin:12px 0">
          <p style="font-size:16px;margin:0 0 8px"><strong>${taskDescription}</strong></p>
          <p style="color:#666;font-size:13px;margin:0">
            ${taskDate ? `Due: ${taskDate}` : ""}${prettyCategory ? ` &nbsp;•&nbsp; ${prettyCategory}` : ""}
          </p>
        </div>
        <p style="color:#888;font-size:13px">
          Assigned${assignedByName ? ` by ${assignedByName}` : ""}${toName ? ` to ${toName}` : ""}.
        </p>
      </div>`;

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: `New task assigned${clientName ? ` — ${clientName}` : ""}`,
        html,
      }),
    });

    if (!resendRes.ok) {
      const errText = await resendRes.text();
      return new Response(
        JSON.stringify({ error: "Resend send failed", details: errText }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const result = await resendRes.json();
    return new Response(JSON.stringify({ success: true, id: result.id }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
