import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

// Two modes:
//   1. Single task assignment  — body has { to, toName, taskDescription, taskDate, category, assignedByName, clientName }
//   2. Consolidated report     — body has { type: "report", clientName, date, recipients: [{ name, email, role, tasks: string[] }], sentByName }
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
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

    const apiKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("TASK_EMAIL_FROM");
    if (!apiKey || !from) {
      return new Response(
        JSON.stringify({ error: "Email not configured", hint: "Set RESEND_API_KEY and TASK_EMAIL_FROM." }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const body = await req.json();

    // ── Mode 2: consolidated report ──────────────────────────────────────────
    if (body.type === "report") {
      const { clientName, date, recipients, sentByName } = body as {
        clientName: string;
        date: string;
        recipients: { name: string; email: string; role: string; tasks: string[] }[];
        sentByName?: string;
      };

      if (!recipients || recipients.length === 0) {
        return new Response(
          JSON.stringify({ error: "No recipients provided" }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      const toAddresses = recipients.map(r => r.email).filter(Boolean);

      const sectionsHtml = recipients.map(r => {
        const roleLabel = r.role === "account_manager" ? "Account Manager" : r.role === "performance_marketer" ? "Performance Marketer" : "Other";
        const taskRows = r.tasks.length
          ? r.tasks.map(t => `<li style="margin:4px 0;color:#1e293b">${t}</li>`).join("")
          : `<li style="color:#94a3b8;font-style:italic">No tasks assigned</li>`;
        return `
          <div style="margin-bottom:24px">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
              <span style="font-weight:600;font-size:15px;color:#0f172a">${r.name || r.email}</span>
              <span style="background:#f1f5f9;color:#64748b;font-size:11px;padding:2px 8px;border-radius:999px">${roleLabel}</span>
            </div>
            <ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.7">
              ${taskRows}
            </ul>
          </div>`;
      }).join('<hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0"/>');

      const html = `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:600px;margin:auto;color:#1e293b">
          <div style="background:#0f172a;padding:20px 24px;border-radius:8px 8px 0 0">
            <h1 style="margin:0;font-size:18px;color:#fff">Daily Task Report</h1>
            <p style="margin:4px 0 0;font-size:13px;color:#94a3b8">
              ${clientName} &nbsp;·&nbsp; ${date}
            </p>
          </div>
          <div style="border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 8px 8px">
            ${sectionsHtml}
            <p style="margin-top:24px;font-size:12px;color:#94a3b8">
              Sent by ${sentByName || "Trackr"}
            </p>
          </div>
        </div>`;

      const resendRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: toAddresses,
          subject: `Daily Task Report — ${clientName} (${date})`,
          html,
        }),
      });

      if (!resendRes.ok) {
        const errText = await resendRes.text();
        return new Response(
          JSON.stringify({ error: "Resend send failed", details: errText }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      const result = await resendRes.json();
      return new Response(JSON.stringify({ success: true, id: result.id }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Mode 1: single task assignment ───────────────────────────────────────
    const { to, toName, taskDescription, taskDate, category, assignedByName, clientName } = body;
    if (!to || !taskDescription) {
      return new Response(
        JSON.stringify({ error: "Missing 'to' or 'taskDescription'" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const prettyCategory = String(category || "")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c: string) => c.toUpperCase());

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
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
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
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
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
