import { Resend } from 'resend';
import { getAppUrl } from './env';

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  return new Resend(apiKey);
}

function getFrom(): string {
  return process.env.EMAIL_FROM ?? process.env.RESEND_FROM_EMAIL ?? 'LinkPulse <noreply@example.com>';
}

export async function sendApprovalEmail(params: {
  to: string;
  jobId: string;
  headline: string;
  previewText: string;
  scheduledForUtc: Date;
}): Promise<void> {
  const resend = getResendClient();
  if (!resend) return;

  const queueUrl = `${getAppUrl()}/dashboard?job=${encodeURIComponent(params.jobId)}`;
  await resend.emails.send({
    from: getFrom(),
    to: params.to,
    subject: `Approve LinkedIn draft: ${params.headline}`,
    text: [
      `Your LinkPulse draft is ready for review (scheduled for ${params.scheduledForUtc.toUTCString()}).`,
      '',
      params.previewText.slice(0, 600),
      '',
      `Review, edit, approve, or skip here: ${queueUrl}`,
      '',
      'In Manual Approval mode, unapproved drafts are safely skipped—nothing posts without your approval.',
    ].join('\n'),
  });
}

export async function sendTokenExpiryEmail(params: {
  to: string;
  daysLeft: number;
}): Promise<void> {
  const resend = getResendClient();
  if (!resend) return;

  const reconnectUrl = `${getAppUrl()}/api/linkedin/connect`;
  const subject =
    params.daysLeft <= 0
      ? 'Action required: Your LinkedIn connection expired'
      : `Reconnect LinkedIn in ${params.daysLeft} day(s) to keep LinkPulse running`;

  await resend.emails.send({
    from: getFrom(),
    to: params.to,
    subject,
    text: [
      `LinkedIn self-serve OAuth tokens expire every 60 days (refresh tokens are not issued by LinkedIn for standard apps).`,
      params.daysLeft <= 0
        ? 'Your scheduled posts have been safely paused.'
        : `Your token expires in approximately ${params.daysLeft} day(s).`,
      '',
      `Reconnect in one click: ${reconnectUrl}`,
    ].join('\n'),
  });
}

export async function sendPublishAlertEmail(params: {
  to: string;
  jobId: string;
  reason: string;
}): Promise<void> {
  const resend = getResendClient();
  if (!resend) return;

  await resend.emails.send({
    from: getFrom(),
    to: params.to,
    subject: 'LinkPulse alert: Scheduled post needs attention',
    text: `Job ${params.jobId} could not complete automatically.\n\nReason: ${params.reason}\n\nCheck your dashboard: ${getAppUrl()}/dashboard`,
  });
}
