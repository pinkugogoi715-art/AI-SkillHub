# SETUP.md — Go live with Firebase (step by step)

Demo mode works with zero setup. Follow this guide when you are ready to give real members real accounts on real devices. Total time: about 30–45 minutes the first time.

**What you need:** a Google account, Node.js 20 LTS installed on your computer, and a debit/credit card on the Firebase project (only for the Blaze plan required by Cloud Functions).

---

## Step 0 — Prerequisites on your computer

1. Install **Node.js 20 LTS** from https://nodejs.org (check with `node -v` → `v20.x`).
2. Install the Firebase CLI:

   ```bash
   npm install -g firebase-tools
   firebase --version
   ```

3. Open a terminal **inside the `ai-skillhub` folder**.

---

## Step 1 — Create the Firebase project

1. Go to https://console.firebase.google.com → **Add project** → name it e.g. `ai-skillhub-prod` → continue (Google Analytics optional).
2. In the left menu open **Build → Authentication** → **Get started** → **Sign-in method** → enable **Email/Password** → Save.
3. **Build → Firestore Database** → **Create database** → choose a location close to India (`asia-south1` Mumbai) → start in **Production mode** → Create.
4. **Build → Functions** → upgrade to the **Blaze** plan when prompted (pay-as-you-go; set a budget alert of e.g. ₹500 in Google Cloud → Billing → Budgets to be safe).
5. Project settings (gear icon) → **General** → scroll to **Your apps** → click the web icon `</>` → nickname `AI SkillHub Web` → **Register app**. Copy the `firebaseConfig` object shown — you'll paste it in Step 4.

---

## Step 2 — Connect this folder to the project

From the `ai-skillhub` folder:

```bash
firebase login
firebase use --add
# pick your project, give it the alias: default
```

This creates `.firebaserc` with your project ID.

Then install function dependencies and deploy the backend (rules + functions):

```bash
cd functions
npm install
npm run sync-domain      # copies assets/js/domain.js → functions/domain.js
cd ..
firebase deploy --only firestore:rules,functions
```

The first functions deploy takes a few minutes (Cloud Build). You should see `activateCode`, `generateCodes`, `submitUpgrade`, `requestWithdrawal`, `adminAction` created in `asia-south1`.

> **Region:** both `functions/index.js` (`setGlobalOptions({ region: 'asia-south1' })`) and `assets/js/config.js` (`FUNCTIONS_REGION = 'asia-south1'`) must agree. If you deploy to another region, change both.

---

## Step 3 — Seed the settings document and your first admin code

In **Firestore Database → Data**, create two documents manually. Use **Start collection** when the collection doesn't exist yet.

### Collection `settings`, document ID `app`

| Field | Type | Example value | Notes |
| --- | --- | --- | --- |
| `brandName` | string | `AI SkillHub` | Shown in headers |
| `upiId` | string | `yourbrand@okaxis` | **Real** UPI ID where payments land |
| `payeeName` | string | `AI SkillHub` | Name on the UPI account |
| `supportWhatsapp` | string | `919876543210` | Country code + number, digits only |
| `adminEmails` | array | `["you@gmail.com"]` | Any signup with these emails becomes admin |
| `maxUnusedCodes` | number | `25` | Codes a member can hold unused |
| `qrUrl` | string | *(leave empty or paste an image URL)* | Optional custom QR screenshot |

### Collection `codes`, document ID `AI3-ADMIN`

| Field | Type | Value |
| --- | --- | --- |
| `code` | string | `AI3-ADMIN` |
| `plan` | string | `P3` |
| `isUsed` | boolean | `false` |
| `ownerId` | null | *(leave null / unset)* |
| `ownerName` | string | `Admin` |
| `usedBy` | null | *(null)* |
| `usedAt` | null | *(null)* |
| `createdAt` | string | `2026-01-01T00:00:00.000Z` |

This is a direct (admin) code: the account that activates it gets **Master (P3)** access and, because your email is in `adminEmails`, the **admin role**. With `ownerId = null` there is no seller commission — the platform keeps 100% of that sale.

---

## Step 4 — Switch the app from demo mode to live mode

Open `assets/js/config.js` and paste the config from Step 1.5:

```js
export const FIREBASE_CONFIG = {
  apiKey: 'AIza...',
  authDomain: 'ai-skillhub-prod.firebaseapp.com',
  projectId: 'ai-skillhub-prod',
  storageBucket: 'ai-skillhub-prod.appspot.com',
  messagingSenderId: '1234567890',
  appId: '1:1234567890:web:abcdef123456',
};
```

Also add your hosting domains under **Authentication → Settings → Authorized domains** (localhost is there by default; add your Netlify/Vercel/Firebase Hosting domain after deploying).

The app now boots through `firebase-backend.js` instead of the local demo backend. Nothing else changes.

### Test it locally against live Firebase

```bash
python -m http.server 5173
# open http://localhost:5173 → "Join with code" → enter AI3-ADMIN
# with the email listed in adminEmails → you land in the Admin console
```

---

## Step 5 — Deploy the website

### Option A — Firebase Hosting (one command)

```bash
firebase deploy --only hosting
```

Your app is live at `https://<project-id>.web.app`.

### Option B — Netlify (drag & drop or Git)

- Netlify → **Add new site → Deploy manually** → drag the `ai-skillhub` folder (or connect the repo; `netlify.toml` already has `publish = "."`, zero build command and correct headers).
- Add the resulting `*.netlify.app` domain in Firebase **Authentication → Authorized domains**.

### Option C — Vercel

- Import the repo/folder as a static project (`vercel.json` included), then add the domain to Firebase **Authorized domains**.

### Option D — GitHub Pages (repo → website, free)

The app is fully sub-path safe (relative assets, relative manifest `start_url`/`scope`, `.nojekyll` and `404.html` included), so it works at `https://<username>.github.io/<repo>/` with zero changes.

1. Create a **public** GitHub repository named `ai-skillhub` (or `<username>.github.io` for a root URL).
2. Push the **contents of the `ai-skillhub` folder** so `index.html` sits at the repo root:
   ```bash
   cd ai-skillhub
   git init
   git add .
   git commit -m "AI SkillHub launch"
   git branch -M main
   git remote add origin https://github.com/<username>/ai-skillhub.git
   git push -u origin main
   ```
   (No Git? On github.com: **Add file → Upload files** and drag the folder contents. Don't upload `functions/node_modules` if you ran `npm install` — `.gitignore` already excludes it when using git.)
3. Repo → **Settings → Pages → Build and deployment → Source: Deploy from a branch** → Branch: `main`, folder `/ (root)` → **Save**.
4. After 1–2 minutes the site is live at `https://<username>.github.io/ai-skillhub/` (auto HTTPS).
5. **Live Firebase mode:** add `<username>.github.io` under Firebase **Authentication → Settings → Authorized domains** (hostname only). The Cloud Functions and Firestore rules still deploy to Firebase — GitHub Pages only hosts the static frontend. Every `git push` to `main` redeploys the site automatically.
6. **Custom domain (optional):** Settings → Pages → Custom domain, then add the domain + CNAME/A records at your DNS provider. After the domain is final, make `og:image` in `index.html` an absolute URL for WhatsApp link previews.

> **GitHub Pages limits:** free Pages needs a public repo; static files only (no server code — our backend is Firebase anyway); ~1 GB site / 100 GB bandwidth per month, plenty for launch. Demo mode works immediately on GitHub Pages with no Firebase setup.

---

## Step 6 — Post-deploy test checklist

- [ ] `https://your-domain/#/` shows the landing page and the calculator updates when you switch plans.
- [ ] Sign-up with `AI3-ADMIN` creates a member and (if email is in `adminEmails`) opens the Admin console.
- [ ] Trying the same `AI3-ADMIN` code again shows "already been used".
- [ ] Admin → Codes → generate a direct P1 code; sign up a second account with it → the new member appears in Members, no commission is credited (direct sale keeps 100%).
- [ ] Log in as a normal member → Access codes → generate a code → sign out → sign up a buyer with it → seller's wallet is credited instantly with the correct amount, the upline (if any) receives ₹20/₹30/₹40, Admin → Sales shows `L1 / L2 / net`.
- [ ] Mobile: "Add to Home Screen" shows the icon and opens standalone.
- [ ] Admin → Settings: change support WhatsApp and confirm the landing footer updates.

---

## Step 7 — Optional: run the emulators before touching production

```bash
firebase emulators:start
```

Use the emulator UI at `http://localhost:4000` for Firestore/Auth. The Functions emulator runs on port 5001. Point the app at the emulators by adding `connectFirestoreEmulator` / `connectAuthEmulator` / `connectFunctionsEmulator` lines in `firebase-backend.js` (only for local testing — remove before deploying).

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `CORS error` when calling a function | Redeploy functions after changing region; make sure `FUNCTIONS_REGION` in `config.js` matches the deploy region (`asia-south1`). |
| `functions/permission-denied` on admin tabs | Your user doc's `role` is not `admin`. Check that the signup email was in `settings/app.adminEmails` **before** activating, or edit `users/<uid>.role = "admin"` in the Firestore console. |
| Signup says "code does not exist" | Firestore rules not deployed (`firebase deploy --only firestore:rules`) or the code document isn't in the `codes` collection with the code as its **document ID**. |
| "Missing or insufficient permissions" after login | Deploy the rules from `firebase/firestore.rules`. |
| Login by mobile number fails | The `mobiles` collection is written on activation; accounts created before deploying the current functions won't have a mapping — log in with email instead. |
| Blank page after editing files | Bump `VERSION` in `sw.js`, redeploy, and reload twice (or clear site data). Network-first caching should make this rare. |
| Functions deploy error about Node version | Use Node.js 20 locally (`firebase.json` sets `runtime: nodejs20`). |

---

## Where the money logic lives

| Action | Function | What it validates |
| --- | --- | --- |
| Activate account with code | `activateCode` | Code exists & unused, buyer is the authenticated user, mobile unused, computes L1/L2 via `domain.js`, credits seller + upline + bonuses in one transaction |
| Generate codes | `generateCodes` | Signed-in, valid plan, unused-code cap |
| Submit upgrade UTR | `submitUpgrade` | Only upwards, exact difference price, one pending payment at a time |
| Request withdrawal | `requestWithdrawal` | Minimum by plan, ≤ available balance, valid UPI ID, moves balance to pending |
| Approve payment | `adminAction: approvePayment` | Caller is admin, payment pending; changes plan atomically |
| Mark payout paid / reject | `adminAction: markWithdrawalPaid / rejectWithdrawal` | Caller is admin, withdrawal pending; updates pending balance & ledger |
| Admin codes / plan / block / settings / ledger / sales / stats | `adminAction: …` | Caller is admin |

Clients **cannot** write any of these collections directly — see `firebase/firestore.rules`.

---

## Later: automated payment gateway (Cashfree)

The plan's Phase 2 (Cashfree) plugs in cleanly:

1. Create a new Cloud Function `cashfreeWebhook` (HTTPS `onRequest`, verify `x-webhook-signature` with your secret key).
2. On `PAYMENT_SUCCESS` for an upgrade order, run the same logic as `approvePayment` (mark payment approved, change plan) using the order's metadata `{ userId, fromPlan, toPlan }`.
3. In the UI, replace the UTR modal with a "Pay ₹X securely" button that calls a function to create the Cashfree order and opens the returned payment link.
4. Keep the UPI + UTR path as a fallback — it has 0% gateway fee.
