# DASHAGH SMP

Full-stack starter implementation for the DASHAGH SMP Java Survival server.

## Requirements
- Windows 10/11
- Node.js 20 LTS or newer
- npm

## Run locally
1. Install Node.js from https://nodejs.org/
2. Extract this folder.
3. Open this folder in VS Code.
4. Copy `.env.example` to `.env`.
5. Change `SESSION_SECRET` and `ADMIN_PASSWORD` in `.env`.
6. Open the VS Code terminal and run:

```bash
npm install
npm run init-admin
npm run dev
```

7. Open http://localhost:3000

The first admin is created from `ADMIN_USERNAME` and `ADMIN_PASSWORD`. Admin credentials are never shipped in frontend JavaScript. Keep `.env` private.

## Included in this build
- SQLite database and automatic schema initialization
- Registration/login with bcrypt password hashing
- HTTP-only session cookie, Helmet, login rate limiting and server-side validation
- Admin-only backend authorization
- Rank listing and admin rank CRUD
- Purchase orders, coupon validation, receipt upload and manual review
- User dashboard, order history and in-site notifications
- Support tickets and ticket replies
- Player reviews with admin moderation
- News/announcements CRUD
- Server status lookup through mcstatus.io (unavailable state is explicit)
- PDF invoice endpoint
- User profile and Minecraft username change requests
- Persian-first responsive UI, RTL/LTR toggle and dark/light theme
- Basic audit log

## Important setup notes
- Manual bank transfer details are configured in Admin > Settings.
- The admin must manually verify receipts and deliver ranks in Minecraft.
- No payment is automatically marked paid.
- Uploads are restricted by file type and size. Receipts are served only to their owner or admin.
- This is a local-development foundation. Before public deployment, configure HTTPS, a strong session secret, reliable persistent storage, backups, and review the security checklist below.
- Password reset is intentionally not exposed as an insecure public shortcut. For production, connect a verified recovery channel or use an admin-assisted reset flow.

## Security checklist before deployment
- Use HTTPS and set `NODE_ENV=production`.
- Set a unique long random `SESSION_SECRET`.
- Set a strong admin password and do not share `.env`.
- Restrict server filesystem access and protect database/backups.
- Configure a trusted reverse proxy and secure cookies.
- Add a verified account-recovery channel before enabling self-service password reset.
- Review local consumer laws and publish accurate purchase terms.
- Configure rate limits and monitor logs.
- Test backup restoration before relying on backups.

## Free deployment
Free hosts often have ephemeral filesystems or sleep policies. SQLite and uploaded receipts require persistent storage. Verify that your chosen host supports persistent volumes; otherwise migrate the database to PostgreSQL and uploads to durable object storage.

Creator: **amir_lOk**
\n\n## Deployment\nSee `DEPLOY-README-FA.md` and `render.yaml`. Persistent storage is required for SQLite database, sessions, and uploaded receipts.\n