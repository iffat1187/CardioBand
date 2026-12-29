import nodemailer from "nodemailer";

export function createMailer({ smtp, appUrl }) {
  const transport = smtp && nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    requireTLS: smtp.port !== 465,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  });

  return async function sendResetEmail(to, token, minutes) {
    // The token is in the fragment, which browsers do not send to servers.
    const link = `${appUrl}/reset-password#token=${token}`;
    if (!transport) {
      console.log(`Email is not set up. Password reset link (${minutes} minutes): ${link}`);
      return;
    }
    await transport.sendMail({
      from: smtp.from,
      to,
      subject: "Reset your CardioBand password",
      text: `Open this link within ${minutes} minutes to choose a new password:\n\n${link}\n\nIf you did not ask for this, ignore this email.`,
    });
  };
}
