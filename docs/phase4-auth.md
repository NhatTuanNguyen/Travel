# ViVu — Phase 4: Authentication

## What changed

- Password-first `/login`: Supabase native email/password sign-in, registration with optional display name, email confirmation and password reset. Email OTP and optional Google remain below the primary form. Existing users retain the same Supabase UUID and trips; they can use password recovery to set a password without creating another account. Passwords are never stored by ViVu.
- `/verify-otp` remains compatible with the same screen. Confirmation, email OTP and recovery share guided code verification with resend delay, generic account responses, rate-limit/expired-code messages and accessible one-time-code input. `/reset-password` requires an authenticated Supabase session and is reached after successful recovery verification or PKCE recovery callback.
- Google sign-in uses Supabase OAuth with PKCE and the /auth/callback Route Handler. The button is opt-in because Google credentials still need to be configured in Supabase.
- Next.js `proxy.ts` verifies the user with Supabase Auth (getUser), refreshes cookies, and guards /trips, /invite, /profile and /settings. Authenticated API requests still use the explicit bearer contract and RPC authorization; page guards are not database authorization.
- The invitation destination survives password, signup/confirmation, recovery, OTP and Google. An allowlist rejects external redirects. Email-link/Google return paths are kept in a short-lived same-origin cookie, not a provider URL.
- Profile display name and a preset emoji avatar are stored in the user's Supabase Auth metadata, not in the read-only relational projection. This changes the label for future trips/joins, not historical trip member names. Do not use editable user metadata for permissions. The existing relational profile remains a projection; a durable profile-table write API can be considered when cutting over the database.
- Local-only logout, expired/invalid session redirects and no-store auth responses. Demo mode remains available without Supabase.
- Browser Auth HTTP calls have a 30-second per-request deadline, including the response body; the native fetch is cancelled so a late provider response cannot create local session state. A timeout means the remote result is unknown, not a definite rollback. ViVu does not replay auth writes automatically; Supabase SDK refresh behavior remains intact. Non-auth storage, PostgREST, Realtime and server-side callback/proxy behavior are unchanged.

## Configure hosted project

1. In Supabase, enable Email sign-in, allow new registrations and **keep Confirm email enabled**. Set an appropriate minimum password length (at least 8). Under Authentication > Emails, ensure these three templates display the numeric code `{{ .Token }}`:
   - **Confirm signup** — for new email/password accounts.
   - **Magic Link** — for the existing email OTP sign-in.
   - **Reset Password** — for password recovery.
   The code can be copied across devices. If you retain the confirmation/reset link `{{ .ConfirmationURL }}`, PKCE link exchange uses the same allowlisted callback and should be opened in the browser initiating the request. The numeric code is the reliable fallback.
   Do not disable email confirmation to bypass mail limits. Test with a team-member email during initial setup.
2. The built-in SMTP service permits two emails per project per hour and team-member recipients only. Set up a custom SMTP provider under Authentication > Emails > SMTP Settings for broader testing. Keep SMTP secrets in Supabase only. Configure an appropriate limit under Authentication > Rate Limits. Never turn off address verification just to remove the email limit. [SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp).
3. In Authentication > URL Configuration, set Site URL to your deployed URL (staging initially) and allow exact application callbacks, e.g. `http://localhost:3000/auth/callback` and `https://vivu-henna.vercel.app/auth/callback`. Use a specific preview URL if testing one, rather than accepting arbitrary domains. [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

## Google OAuth (optional until enabled)

1. Create a Google Cloud OAuth Web application, configuring its consent screen and test users if needed.
2. In Supabase Authentication > Sign In / Providers > Google, copy the **Supabase** callback URL, usually `https://PROJECT_REF.supabase.co/auth/v1/callback`. Add it to Google's Authorized redirect URIs (this is not your Next.js /auth/callback). Add the app origin as required by your Google setup.
3. Store Google Client ID and Client Secret in Supabase's Google provider settings only. Do not put the secret in browser env or Git.
4. Add `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` to your local .env.local and Vercel project environment when ready, then restart/redeploy. The Google button is hidden otherwise.
5. Test Google login in another browser and open a valid invite URL while signed out; after OAuth it should return to the invite. Use the same origin throughout so the PKCE verifier cookie is available. [Supabase Google provider guide](https://supabase.com/docs/guides/auth/social-login/auth-google).

## Verification

Offline:
```powershell
npm.cmd ci
npm.cmd test
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run test:auth:http
npm.cmd run test:supabase:http
npm.cmd run build
```
HTTP checks use local mock Supabase servers, including actual Next.js routes, redirects, token refresh and callback cookie handling. No real OAuth provider account or OTP is contacted by the test.

Staging manual checklist:
- Signed-out /trips and /profile redirect to /login; a signed-out invite returns to the same invite after OTP or Google login.
- Register new email/password with optional display name and matching passwords; verify signup code before accessing protected pages; sign out and log in with the same email/password, then refresh and verify the same account/trips.
- Wrong password and unknown email must display the same sign-in error; duplicate account registration/recovery must not reveal whether the account exists.
- Recover an existing account by email code, set matching new passwords, sign out and verify old password fails/new password works. Test link recovery from same browser too if the template retains links.
- Send OTP once, verify, refresh page; test resend cooldown, wrong/expired code, sign out and return with the same email.
- Sign in with two different test users in separate browser contexts. Verify separate trip lists; one user's sign-out cannot reveal another user's data.
- Edit profile display name and avatar, refresh, create a trip, verify the display name.
- Check Google only after step 4 above; custom SMTP and Google Cloud credentials are not created by this phase.

No hosted migrations or new Vercel secrets are required for native email/password. The Supabase Email provider, confirmation/recovery templates, redirect allowlist and mail delivery settings are hosted configuration; they cannot be validated by the local mock tests.

Server Auth HTTP request cũng có deadline 15 giây ở proxy, REST và callback; lỗi transport hoặc 429 khi kiểm tra phiên ở proxy/API không bị coi là phiên đăng nhập đã hết hạn. Đây là deadline từng request, không phải thời hạn tổng của toàn bộ chuỗi refresh SDK.
