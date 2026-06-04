import { Resend } from "resend";

const FROM = process.env.EMAIL_FROM ?? "PLOS <onboarding@resend.dev>";

interface SendResetEmailArgs {
  to: string;
  resetUrl: string;
  expiresInMinutes: number;
}

/**
 * Send a password-reset email via Resend.
 * If RESEND_API_KEY is not configured, logs the URL to the console
 * (dev fallback) and returns ok:true without actually sending.
 * The Resend client is lazy-initialized so the module loads cleanly
 * at build time even when the key is absent.
 */
export async function sendResetEmail({
  to,
  resetUrl,
  expiresInMinutes,
}: SendResetEmailArgs): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    // Dev / not-yet-configured fallback — log only, never crashes the request.
    // eslint-disable-next-line no-console
    console.info("[email] RESEND_API_KEY not set, skipping send.", { to, resetUrl });
    return { ok: true };
  }

  try {
    const resend = new Resend(apiKey);
    await resend.emails.send({
      from: FROM,
      to,
      subject: "Reset your PLOS password",
      html: resetEmailHtml({ resetUrl, expiresInMinutes }),
      text: resetEmailText({ resetUrl, expiresInMinutes }),
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

// ─── Templates ────────────────────────────────────────────────────────────────

function resetEmailText({
  resetUrl,
  expiresInMinutes,
}: Pick<SendResetEmailArgs, "resetUrl" | "expiresInMinutes">) {
  return [
    "Hi,",
    "",
    "You requested a password reset for your PLOS account.",
    "",
    "Click the link below to set a new password:",
    resetUrl,
    "",
    `This link expires in ${expiresInMinutes} minutes.`,
    "",
    "If you didn't request this, you can safely ignore this email.",
    "",
    "— The PLOS team",
  ].join("\n");
}

function resetEmailHtml({
  resetUrl,
  expiresInMinutes,
}: Pick<SendResetEmailArgs, "resetUrl" | "expiresInMinutes">) {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width" /></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:ui-sans-serif,system-ui,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 0;">
    <tr>
      <td align="center">
        <table width="480" cellpadding="0" cellspacing="0"
               style="background:#fff;border-radius:12px;padding:40px;box-shadow:0 1px 4px rgba(0,0,0,.08);">
          <tr><td>
            <h2 style="margin:0 0 16px;font-size:20px;color:#111;">Reset your password</h2>
            <p style="margin:0 0 24px;color:#374151;line-height:1.6;">
              You requested a password reset for your PLOS account.
              Click the button below to choose a new password.
            </p>
            <a href="${resetUrl}"
               style="display:inline-block;padding:12px 28px;background:#111;color:#fff;
                      border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">
              Reset password
            </a>
            <p style="margin:24px 0 0;font-size:12px;color:#6b7280;">
              This link expires in <strong>${expiresInMinutes} minutes</strong>.
              If you didn't request this, ignore this email — no changes will be made.
            </p>
          </td></tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
