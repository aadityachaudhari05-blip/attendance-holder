import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: "smtp-relay.brevo.com",
  port: Number(process.env.BREVO_SMTP_PORT || 587),
  secure: false,
  auth: {
    user: process.env.BREVO_SMTP_LOGIN,
    pass: process.env.BREVO_SMTP_KEY,
  },
});

export async function sendVerificationEmail(
  email: string,
  token: string
) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

  if (!siteUrl) {
    throw new Error("NEXT_PUBLIC_SITE_URL is missing.");
  }

  const verificationLink =
    `${siteUrl}/api/verify-email?token=${encodeURIComponent(token)}`;

  await transporter.sendMail({
    from: {
      name: process.env.BREVO_FROM_NAME || "Attendance Holder",
      address: process.env.BREVO_FROM_EMAIL!,
    },
    to: email,
    subject: "Verify your Attendance Holder account",
    text: `Welcome to Attendance Holder!

Click this link to verify your email address:

${verificationLink}

This link expires in 24 hours.

If you did not create this account, you can ignore this email.`,
  });
}

export async function sendPasswordResetEmail(
  email: string,
  resetLink: string
) {
  await transporter.sendMail({
    from: {
      name: process.env.BREVO_FROM_NAME || "Attendance Holder",
      address: process.env.BREVO_FROM_EMAIL!,
    },
    to: email,
    subject: "Reset your Attendance Holder password",
    text: `We received a request to reset your Attendance Holder password.

Click the link below to choose a new password:

${resetLink}

If you did not request this change, you can ignore this email.`,
  });
}
