import { Resend } from "resend";

let client: Resend | null = null;

const getClient = (): Resend => {
  if (!process.env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not configured");
  }
  if (!client) {
    client = new Resend(process.env.RESEND_API_KEY);
  }
  return client;
};

const getResetUrl = (token: string): string => {
  const base = process.env.FRONTEND_URL;
  if (!base) {
    throw new Error("FRONTEND_URL is not configured");
  }
  return `${base.replace(/\/+$/, "")}/reset-password?token=${encodeURIComponent(
    token
  )}`;
};

interface PasswordResetEmail {
  to: string;
  username: string;
  token: string;
  expiresInMinutes: number;
}

const sendPasswordResetEmail = async ({
  to,
  username,
  token,
  expiresInMinutes,
}: PasswordResetEmail): Promise<void> => {
  const resetUrl = getResetUrl(token);
  const from = process.env.MAIL_FROM ?? "Calendar Money <onboarding@resend.dev>";

  const text = [
    `Hi ${username},`,
    "",
    "We received a request to reset your Calendar Money password.",
    `Open this link to choose a new password (valid for ${expiresInMinutes} minutes):`,
    resetUrl,
    "",
    "If you did not request this, you can safely ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #1f2937;">
      <h2 style="margin-bottom: 16px;">Reset your password</h2>
      <p>Hi ${username},</p>
      <p>We received a request to reset your Calendar Money password.</p>
      <p style="margin: 24px 0;">
        <a href="${resetUrl}" style="background: #111827; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none;">
          Choose a new password
        </a>
      </p>
      <p>This link is valid for ${expiresInMinutes} minutes.</p>
      <p>If you did not request this, you can safely ignore this email.</p>
    </div>
  `;

  const { error } = await getClient().emails.send({
    from,
    to,
    subject: "Reset your Calendar Money password",
    text,
    html,
  });

  if (error) {
    throw new Error(error.message);
  }
};

export { sendPasswordResetEmail };
