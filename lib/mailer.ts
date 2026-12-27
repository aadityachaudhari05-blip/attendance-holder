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

const sender = {
  name: process.env.BREVO_FROM_NAME || "Holdy",
  address: process.env.BREVO_FROM_EMAIL!,
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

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
    from: sender,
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
    from: sender,
    to: email,
    subject: "Reset your Attendance Holder password",
    text: `We received a request to reset your Attendance Holder password.

Click the link below to choose a new password:

${resetLink}

If you did not request this change, you can ignore this email.`,
  });
}

export async function sendLeaveRequestNotification({
  managerEmail,
  employeeName,
  companyName,
  leaveType,
  startDate,
  endDate,
  reason,
}: {
  managerEmail: string;
  employeeName: string;
  companyName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  reason: string;
}) {
  const employee = escapeHtml(employeeName);
  const company = escapeHtml(companyName);
  const type = escapeHtml(leaveType);
  const start = escapeHtml(startDate);
  const end = escapeHtml(endDate);
  const details = escapeHtml(reason);

  await transporter.sendMail({
    from: sender,
    to: managerEmail,
    subject: `New leave request – ${employee}`,
    text: `A new leave request has been submitted.

Employee: ${employeeName}
Company: ${companyName}
Leave type: ${leaveType}
Start date: ${startDate}
End date: ${endDate}

Reason:
${reason}

Please sign in to Holdy to review this request.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033;line-height:1.6">
        <div style="background:#172554;padding:24px;border-radius:12px 12px 0 0">
          <h1 style="color:#ffffff;margin:0;font-size:23px">Holdy</h1>
          <p style="color:#dbeafe;margin:6px 0 0">Leave management notification</p>
        </div>
        <div style="padding:26px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 12px 12px">
          <h2 style="margin-top:0">New leave request</h2>
          <p><strong>${employee}</strong> has submitted a leave request for ${company}.</p>
          <table style="width:100%;border-collapse:collapse">
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">Leave type</td><td style="padding:9px;border-bottom:1px solid #e2e8f0"><strong>${type}</strong></td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">Start date</td><td style="padding:9px;border-bottom:1px solid #e2e8f0">${start}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">End date</td><td style="padding:9px;border-bottom:1px solid #e2e8f0">${end}</td></tr>
          </table>
          <h3>Reason</h3>
          <p style="background:#f8fafc;padding:14px;border-radius:8px">${details}</p>
          <p>Please sign in to your Holdy manager dashboard to review this request.</p>
          <p style="color:#64748b;font-size:12px;margin-top:28px">This is an automatic notification from Holdy.</p>
        </div>
      </div>
    `,
  });
}

export async function sendLeaveDecisionEmail({
  employeeEmail,
  employeeName,
  companyName,
  leaveType,
  startDate,
  endDate,
  status,
  managerComment,
}: {
  employeeEmail: string;
  employeeName: string;
  companyName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  status: "approved" | "rejected";
  managerComment: string | null;
}) {
  const approved = status === "approved";
  const employee = escapeHtml(employeeName);
  const company = escapeHtml(companyName);
  const type = escapeHtml(leaveType);
  const start = escapeHtml(startDate);
  const end = escapeHtml(endDate);
  const comment = managerComment
    ? escapeHtml(managerComment)
    : "No additional comments were provided.";

  const subject = `Your leave request has been ${status}`;

  await transporter.sendMail({
    from: sender,
    to: employeeEmail,
    subject,
    text: `Hello ${employeeName},

Your leave request at ${companyName} has been ${status}.

Leave type: ${leaveType}
Start date: ${startDate}
End date: ${endDate}

Manager's comment:
${managerComment || "No additional comments were provided."}

Regards,
${companyName} via Holdy`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033;line-height:1.6">
        <div style="background:#172554;padding:24px;border-radius:12px 12px 0 0">
          <h1 style="color:#ffffff;margin:0;font-size:23px">Holdy</h1>
          <p style="color:#dbeafe;margin:6px 0 0">Leave management notification</p>
        </div>
        <div style="padding:26px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 12px 12px">
          <h2>Hello ${employee},</h2>
          <p>Your leave request at <strong>${company}</strong> has been:</p>
          <p style="font-size:20px;font-weight:bold;color:${approved ? "#15803d" : "#b91c1c"}">${approved ? "APPROVED" : "REJECTED"}</p>
          <table style="width:100%;border-collapse:collapse">
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">Leave type</td><td style="padding:9px;border-bottom:1px solid #e2e8f0"><strong>${type}</strong></td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">Start date</td><td style="padding:9px;border-bottom:1px solid #e2e8f0">${start}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">End date</td><td style="padding:9px;border-bottom:1px solid #e2e8f0">${end}</td></tr>
          </table>
          <h3>Manager's comment</h3>
          <p style="background:#f8fafc;padding:14px;border-radius:8px">${comment}</p>
          <p>Regards,<br>${company} via Holdy</p>
          <p style="color:#64748b;font-size:12px;margin-top:28px">This is an automatic notification from Holdy.</p>
        </div>
      </div>
    `,
  });
}

export async function sendLeaveCompletionEmail({
  employeeEmail,
  employeeName,
  companyName,
  leaveType,
  startDate,
  endDate,
}: {
  employeeEmail: string;
  employeeName: string;
  companyName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
}) {
  const employee = escapeHtml(employeeName);
  const company = escapeHtml(companyName);
  const type = escapeHtml(leaveType);
  const start = escapeHtml(startDate);
  const end = escapeHtml(endDate);

  await transporter.sendMail({
    from: sender,
    to: employeeEmail,
    subject: `Your leave period has ended – ${companyName}`,
    text: `Hello ${employeeName},

Your approved leave period at ${companyName} has now ended.

Leave type: ${leaveType}
Start date: ${startDate}
End date: ${endDate}

We hope you had a restful leave period. Please contact your manager if you need any assistance.

Regards,
${companyName} via Holdy`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033;line-height:1.6">
        <div style="background:#172554;padding:24px;border-radius:12px 12px 0 0">
          <h1 style="color:#ffffff;margin:0;font-size:23px">Holdy</h1>
          <p style="color:#dbeafe;margin:6px 0 0">Leave management notification</p>
        </div>
        <div style="padding:26px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 12px 12px">
          <h2>Hello ${employee},</h2>
          <p>Your approved leave period at <strong>${company}</strong> has now ended.</p>
          <table style="width:100%;border-collapse:collapse">
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">Leave type</td><td style="padding:9px;border-bottom:1px solid #e2e8f0"><strong>${type}</strong></td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">Start date</td><td style="padding:9px;border-bottom:1px solid #e2e8f0">${start}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">End date</td><td style="padding:9px;border-bottom:1px solid #e2e8f0">${end}</td></tr>
          </table>
          <p>We hope you had a restful leave period. Please contact your manager if you need any assistance.</p>
          <p>Regards,<br>${company} via Holdy</p>
          <p style="color:#64748b;font-size:12px;margin-top:28px">This is an automatic notification from Holdy.</p>
        </div>
      </div>
    `,
  });
}

export async function sendManagerAssignedLeaveEmail({
  employeeEmail,
  employeeName,
  companyName,
  startDate,
  endDate,
  duration,
  reason,
}: {
  employeeEmail: string;
  employeeName: string;
  companyName: string;
  startDate: string;
  endDate: string;
  duration: number;
  reason: string;
}) {
  const employee = escapeHtml(employeeName);
  const company = escapeHtml(companyName);
  const start = escapeHtml(startDate);
  const end = escapeHtml(endDate);
  const details = escapeHtml(reason);

  await transporter.sendMail({
    from: sender,
    to: employeeEmail,
    subject: `New leave assigned – ${companyName}`,
    text: `Hello ${employeeName},
    
Your manager has assigned you a new leave period at ${companyName}.
    
Start date: ${startDate}
End date: ${endDate}
Total duration: ${duration} days
    
Reason:
${reason}
    
This leave has already been assigned and requires no further action from you.
    
Regards,
${companyName} via Holdy`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033;line-height:1.6">
        <div style="background:#172554;padding:24px;border-radius:12px 12px 0 0">
          <h1 style="color:#ffffff;margin:0;font-size:23px">Holdy</h1>
          <p style="color:#dbeafe;margin:6px 0 0">Leave management notification</p>
        </div>
        <div style="padding:26px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 12px 12px">
          <h2>Hello ${employee},</h2>
          <p>Your manager has assigned you a new leave period at <strong>${company}</strong>.</p>
          <table style="width:100%;border-collapse:collapse">
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">Start date</td><td style="padding:9px;border-bottom:1px solid #e2e8f0">${start}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">End date</td><td style="padding:9px;border-bottom:1px solid #e2e8f0">${end}</td></tr>
            <tr><td style="padding:9px;border-bottom:1px solid #e2e8f0">Total duration</td><td style="padding:9px;border-bottom:1px solid #e2e8f0"><strong>${duration} days</strong></td></tr>
          </table>
          <h3>Reason</h3>
          <p style="background:#f8fafc;padding:14px;border-radius:8px">${details}</p>
          <p>This leave has already been assigned and requires no further action from you.</p>
          <p>Regards,<br>${company} via Holdy</p>
          <p style="color:#64748b;font-size:12px;margin-top:28px">This is an automatic notification from Holdy.</p>
        </div>
      </div>
    `,
  });
}

