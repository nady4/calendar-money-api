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

const getFrontendUrl = (): string => {
  const base = process.env.FRONTEND_URL;
  if (!base) {
    throw new Error("FRONTEND_URL is not configured");
  }
  return base.replace(/\/+$/, "");
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

interface EmailOptions {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const sendEmail = async ({
  to,
  subject,
  text,
  html,
}: EmailOptions): Promise<void> => {
  const from = process.env.MAIL_FROM ?? "Calendar Money <onboarding@resend.dev>";
  const { error } = await getClient().emails.send({
    from,
    to,
    subject,
    text,
    html,
  });

  if (error) {
    throw new Error(error.message);
  }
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
  const resetUrl = `${getFrontendUrl()}/reset-password?token=${encodeURIComponent(
    token
  )}`;
  const safeUsername = escapeHtml(username);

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
      <p>Hi ${safeUsername},</p>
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

  await sendEmail({
    to,
    subject: "Reset your Calendar Money password",
    text,
    html,
  });
};

interface VerificationEmail {
  to: string;
  username: string;
  token: string;
  expiresInMinutes: number;
}

const sendVerificationEmail = async ({
  to,
  username,
  token,
  expiresInMinutes,
}: VerificationEmail): Promise<void> => {
  const verifyUrl = `${getFrontendUrl()}/verify-email?token=${encodeURIComponent(
    token
  )}`;
  const safeUsername = escapeHtml(username);
  const hours = Math.round(expiresInMinutes / 60);

  const text = [
    `Hi ${username},`,
    "",
    "Welcome to Calendar Money! Confirm your email address to activate your account.",
    `Open this link to verify your email (valid for ${hours} hours):`,
    verifyUrl,
    "",
    "If you did not create this account, you can safely ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #1f2937;">
      <h2 style="margin-bottom: 16px;">Confirm your email</h2>
      <p>Hi ${safeUsername},</p>
      <p>Welcome to Calendar Money! Confirm your email address to activate your account.</p>
      <p style="margin: 24px 0;">
        <a href="${verifyUrl}" style="background: #111827; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none;">
          Verify my email
        </a>
      </p>
      <p>This link is valid for ${hours} hours.</p>
      <p>If you did not create this account, you can safely ignore this email.</p>
    </div>
  `;

  await sendEmail({
    to,
    subject: "Confirm your Calendar Money email",
    text,
    html,
  });
};

export { sendPasswordResetEmail, sendVerificationEmail };
