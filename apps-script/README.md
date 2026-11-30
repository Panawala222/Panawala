# Form backend setup (Google Sheet + email)

One Google Apps Script handles both website forms:

| Form | What happens |
|---|---|
| Contact (`/contact/`) | Row added to the **Contact** tab, notification email sent |
| Book a consultation (`/book/`) | Row added to the **Consultation requests** tab, notification email sent. No time is picked on the site: the firm contacts the client to set one. |

Everything runs under the Google account that deploys the script. Production account: `Mhuzaifa@panawalacpa.com` (Google Workspace). Testing was done on a separate development account.

No Google Calendar access is needed.

## 1. Create the Sheet and script

1. Sign in to the Google account above and create a new Google Sheet, for example "Panawala Website Leads".
2. In the Sheet: **Extensions > Apps Script**.
3. Delete the sample code in `Code.gs` and paste the contents of [`Code.gs`](Code.gs).
4. Click the gear icon (**Project Settings**) and tick **Show "appsscript.json" manifest file in editor**.
5. Open `appsscript.json` in the editor and replace it with [`appsscript.json`](appsscript.json).
6. Save.

Tabs (Contact, Consultation requests, Spam) are created automatically on the first submission.

## 2. Check the settings at the top of `Code.gs`

| Setting | Default | Notes |
|---|---|---|
| `NOTIFY_EMAILS` | `Mhuzaifa@panawalacpa.com` | Comma separate several addresses. |

## 3. Deploy as a web app

1. **Deploy > New deployment**, type **Web app**.
2. Execute as: **Me**. Who has access: **Anyone**.
3. Click **Deploy** and approve the permissions (Sheets, send email). If you see "Google hasn't verified this app", click **Advanced > Go to (project name)**. This is your own script.
4. Copy the **Web app URL** (ends with `/exec`).
5. Paste it into [`src/assets/js/config.js`](../src/assets/js/config.js):
   ```js
   window.PW_CONFIG = {
     endpoint: 'https://script.google.com/macros/s/XXXXXXXX/exec',
     ...
   };
   ```
6. Rebuild and redeploy the site (`npm run build`, or push to Vercel).

Quick check: open the web app URL in a browser. You should see `{"ok":true,"service":"panawala-forms"}`.

Optional: run `testNotification` in the editor to send a test email, or `whereAmI` to log which Sheet and tabs the script writes to.

If **Anyone** is not offered (only "Anyone within your domain"), a Google Workspace admin must allow sharing outside the organization: Admin console > Apps > Google Workspace > Drive and Docs > Sharing settings.

## Updating the script later

After editing `Code.gs`: **Deploy > Manage deployments > edit (pencil) > Version: New version > Deploy**. The URL stays the same. If you create a *new* deployment instead, the URL changes and `config.js` must be updated.

## Limits

- Email: about 100 notifications per day on a free Gmail account, 1,500 on Google Workspace.
- Spam: hidden honeypot field (hits are kept in the **Spam** tab, no email), server side validation, an identical submission repeated within 60 seconds is skipped, and values starting with `=`, `+`, `-` or `@` are stored as plain text in the Sheet.
