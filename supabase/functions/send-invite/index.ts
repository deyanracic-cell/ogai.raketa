import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseUser = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userError } = await supabaseUser.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { inviteeEmail, projectName, roleName, inviterName, projectId } = await req.json();

    if (!inviteeEmail || !projectName) {
      return new Response(JSON.stringify({ error: "Missing required fields" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) {
      return new Response(JSON.stringify({ error: "RESEND_API_KEY not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const appUrl = Deno.env.get("APP_URL") || "https://ogai2.lovable.app";
    const roleLabel = roleName === "editor" ? "Редактор" : "Пользователь";
    const supabaseAdmin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Check if user already exists
    const { data: existingUsers } = await supabaseAdmin.rpc('find_user_by_email', {
      _email: inviteeEmail,
    });
    const userExists = Array.isArray(existingUsers) && existingUsers.length > 0;

    let inviteLink = appUrl;

    // For new users, generate an invite link so they can set a password
    if (!userExists) {
      try {
        const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
          type: 'invite',
          email: inviteeEmail,
          options: {
            redirectTo: `${appUrl}/reset-password`,
          },
        });

        if (linkError) {
          console.error("generateLink error:", linkError);
        } else if (linkData?.properties?.action_link) {
          inviteLink = linkData.properties.action_link;
          console.log(`Generated invite link for ${inviteeEmail}`);
        }
      } catch (err) {
        console.error("Failed to generate invite link:", err);
      }
    }

    const buttonText = userExists ? "Перейти в OG.AI" : "Принять приглашение";
    const footerText = userExists
      ? "Войдите в систему, чтобы начать работу над проектом."
      : "Нажмите на кнопку выше, чтобы создать аккаунт и установить пароль.";

    const htmlBody = `
<!DOCTYPE html>
<html lang="ru">
<head><meta charset="UTF-8"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px;">
    <tr><td align="center">
      <table width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1);">
        <tr><td style="background:linear-gradient(135deg,#6366f1,#8b5cf6);padding:32px;text-align:center;">
          <h1 style="margin:0;color:#ffffff;font-size:24px;font-weight:700;">OG.AI</h1>
          <p style="margin:8px 0 0;color:rgba(255,255,255,0.85);font-size:14px;">Ассистент эксперта</p>
        </td></tr>
        <tr><td style="padding:32px;">
          <h2 style="margin:0 0 16px;color:#18181b;font-size:20px;">Приглашение в проект</h2>
          <p style="margin:0 0 12px;color:#3f3f46;font-size:15px;line-height:1.6;">
            ${inviterName ? `<strong>${inviterName}</strong> приглашает` : "Вас приглашают"} вас присоединиться к проекту <strong>«${projectName}»</strong> с правами <strong>«${roleLabel}»</strong>.
          </p>
          <table width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;">
            <tr><td align="center">
              <a href="${inviteLink}" style="display:inline-block;background:#6366f1;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:8px;font-size:15px;font-weight:600;">
                ${buttonText}
              </a>
            </td></tr>
          </table>
          <p style="margin:0;color:#71717a;font-size:13px;line-height:1.5;">
            ${footerText}
          </p>
        </td></tr>
        <tr><td style="padding:20px 32px;border-top:1px solid #e4e4e7;text-align:center;">
          <p style="margin:0;color:#a1a1aa;font-size:12px;">
            Это автоматическое уведомление от OG.AI
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    let emailSent = false;
    let emailError: string | null = null;

    try {
      const resendRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "OG.AI <noreply@ogai.raketa.im>",
          to: [inviteeEmail],
          subject: `Приглашение в проект «${projectName}»`,
          html: htmlBody,
        }),
      });

      const resendData = await resendRes.json();

      if (!resendRes.ok) {
        console.error("Resend error:", resendData);
        emailError = resendData.message || "Ошибка отправки письма";
      } else {
        emailSent = true;
        console.log(`Invitation sent to ${inviteeEmail} for project "${projectName}"`);
      }
    } catch (err) {
      console.error("Email send failed:", err);
      emailError = err.message || "Ошибка отправки письма";
    }

    // Update pending_invites with email status
    if (projectId) {
      await supabaseAdmin
        .from("pending_invites")
        .update({ email_sent: emailSent, email_error: emailError })
        .eq("email", inviteeEmail)
        .eq("project_id", projectId);
    }

    return new Response(
      JSON.stringify({ success: true, email_sent: emailSent, email_error: emailError }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error sending invite:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
