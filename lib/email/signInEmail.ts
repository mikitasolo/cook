import { escapeHtml } from './escape';

export interface RenderedEmail {
  /** Names the email in logs, never its content. */
  kind: string;
  subject: string;
  html: string;
  text: string;
  /** The one link that matters, printed by the console transport. */
  link: string;
}

/**
 * The sign-in email. Plain and short: a person opening it on a phone sees one
 * button. The subject carries no free text, the HTML escapes the link, and
 * there's a text part for clients that show only that.
 */
export function signInEmail(url: string, host: string): RenderedEmail {
  const link = escapeHtml(url);
  const site = escapeHtml(host);
  return {
    kind: 'sign-in',
    subject: 'Your sign-in link for Cook',
    link: url,
    text: [
      'Sign in to Cook',
      '',
      'Open this link to sign in. It works once, for the next 24 hours:',
      url,
      '',
      `If you didn't ask to sign in to ${host}, ignore this email: nothing happens without the link.`,
    ].join('\n'),
    html: `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f6f1e9;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f1e9;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#fffdf9;border:1px solid #e7dccb;border-radius:16px;padding:32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#2b2420;">
            <tr><td style="font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:32px;padding-bottom:8px;">Sign in to Cook</td></tr>
            <tr><td style="font-size:15px;line-height:24px;color:#5d524a;padding-bottom:24px;">Tap the button to sign in. The link works once, for the next 24 hours.</td></tr>
            <tr><td style="padding-bottom:24px;"><a href="${link}" style="display:inline-block;background:#b5532a;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;line-height:20px;padding:12px 20px;border-radius:10px;">Sign in</a></td></tr>
            <tr><td style="font-size:13px;line-height:20px;color:#8a7d72;">If you didn't ask to sign in to ${site}, ignore this email: nothing happens without the link.</td></tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`,
  };
}
