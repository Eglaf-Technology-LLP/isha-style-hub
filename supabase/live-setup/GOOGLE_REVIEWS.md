# Google reviews on the home page

**What it does:** the home page section "Loved by our customers" shows AllBoutiqs' reviews from Google. It shows the overall rating and the number of reviews, and for each review the reviewer's name and photo, the stars, the text, and any photos or videos they added. The section shows the 12 newest reviews of every rating, including ones with only stars. The rating and count come from Google and cover every review. "See all reviews" opens the Google Maps listing, and "Write a review" opens Google's review form.

**How it works:**
- The `google-reviews-sync` edge function reads the reviews from the **Google Business Profile API** every 3 hours. It signs in as the profile's owner or manager.
- It saves them in `google_reviews` and `google_review_summary` (migration `20261218100000_google_reviews`).
- `storefront_home()` returns them with the rest of the home page, so the page makes no extra request.

New reviews appear within about 3 hours. A review deleted on Google disappears at the next sync.

**Why not the Places API:** it returns at most 5 reviews and no review photos, and its terms don't allow keeping the reviews.

Until steps 1 to 5 are done, the function does nothing and the section stays hidden. Nothing breaks.

**Local preview:** while `npm run dev` runs, open http://localhost:8080/?reviews-demo to see the section with made-up sample reviews, marked "Sample reviews - local preview only". The production build leaves this out ([googleReviewsDemo.ts](../../src/components/storefront/home/googleReviewsDemo.ts)).

## 1. Check the Google Business Profile

Google gives API access only if all of these are true:
- AllBoutiqs has a Google Business Profile, and it is **verified**.
- The profile has been active for **at least 60 days**.
- The profile lists the website (`https://allboutiqs.com`).
- You use a Google account that is an **owner or manager** of the profile.

## 2. Google Cloud project and API access

Do all of this signed in to the Google account that is owner or manager of the profile. Google checks that the email on the form is on the profile.

1. Go to https://console.cloud.google.com and create a project (top bar → project picker → **New project**), for example "AllBoutiqs reviews".
2. Open the project's **Dashboard**. Copy the **Project number** from the **Project info** card. It is a long number such as `123456789012`; don't use the Project ID, which is a name.
3. Open the form at https://support.google.com/business/contact/api_default. In the request-type drop-down choose **Application for Basic API Access**, and fill in what it asks. Google's page names only the project number and the owner/manager email; the other boxes below are typical, so answer whatever the form shows:
   - **Email:** the owner/manager email.
   - **Company / business name:** as on the Business Profile.
   - **Website:** `https://allboutiqs.com`, the same as on the profile.
   - **Project number:** from step 2.
   - **Number of locations:** 1 (we manage only our own profile).
   - **Use case,** ready to paste:

     > AllBoutiqs (https://allboutiqs.com) is an online marketplace for Indian designer boutiques. We manage only our own single Business Profile. We want to read our own reviews (reviewer name, star rating, comment and photos) and our overall rating with the Business Profile API, and show them on our own website's home page and product pages, with links back to Google. We will not manage other businesses' profiles. Expected usage is a few requests every 3 hours.

4. Wait for Google's email after the review; it can take a few days. To check the status yourself:
   - In **APIs & Services → Library**, enable **My Business Account Management API** and **My Business Business Information API**.
   - Open either API's page and its **Quotas** tab. **0** requests per minute means not approved yet; **300** means approved.
   - If Google rejects the request, check step 1 again before re-applying.
5. After approval, enable **Google My Business API**, which gives the reviews. Google shows it in the Library only to approved projects.

## 3. OAuth consent screen and client

Steps 3 and 4 can be done before Google approves step 2. Add the secrets (step 5) only after approval: before it, every sync fails and admins get a "Google reviews aren't updating" notice.

In the Google Cloud console, in the same project. Google now calls the consent screen **Google Auth Platform**; older consoles show **APIs & Services → OAuth consent screen**.

1. **Google Auth Platform → Get started** (or Branding):
   - App name: `AllBoutiqs`
   - User support email: the owner email
   - Audience: **External** for a gmail.com account. Choose **Internal** if the account is a Google Workspace (company domain) account, which skips step 3.3. Internal (and **Audience → Make internal**) is greyed out when the Cloud project has no organization; then use External. The allboutiqs-reviews project is External.
   - Contact email: the owner email. Agree to the policy, then **Create**.
2. **Data Access → Add or remove scopes**. In **Manually add scopes**, paste `https://www.googleapis.com/auth/business.manage`, click **Add to table**, then **Update** and **Save**.
3. **Audience → Publish app** sets the status to **In production**. Don't skip this for an External app: in "Testing" Google ends the sign-in after 7 days and the reviews stop updating. Google doesn't need to verify the app for this one-time owner sign-in. It shows a "Google hasn't verified this app" screen in step 4, which is expected.
   - If **Publish app** is greyed out with "you must complete your configuration on the Branding page", fill in **Branding** first and **Save**: Application home page `https://allboutiqs.com`, Privacy policy `https://allboutiqs.com/privacy-policy`, Terms of service `https://allboutiqs.com/terms`, Authorized domains `allboutiqs.com`, Developer contact the owner email. Leave the app logo empty: a logo makes Google ask for brand verification.
   - Signing in while the app is still in "Testing" ends with **"Access blocked: AllBoutiqs has not completed the Google verification process" (Error 403: access_denied)**, because the account isn't a test user. Publish the app and sign in again. Adding the owner under **Test users** also gets past it, but that sign-in ends after 7 days.
4. **Clients → Create client**:
   - Application type: **Web application**
   - Name: `AllBoutiqs reviews`
   - Authorized redirect URIs → **Add URI**: `https://developers.google.com/oauthplayground` (exactly so, with no `/` at the end)
   - **Create**. Copy the **Client ID** and the **Client secret** now, or click **Download JSON**. Google may not show the secret again; if it is lost, add a new secret to the client.

## 4. Get the refresh token (one time)

1. Open https://developers.google.com/oauthplayground, signed in to the **owner/manager** Google account.
2. Click the **gear icon** (top right):
   - Tick **Use your own OAuth credentials**, then paste the **OAuth Client ID** and the **OAuth Client secret**.
   - Check that Access type is **Offline**. If there is a **Force prompt** option, set it to **Consent Screen**.
   - Close the box.
3. Left side, **Step 1**: type `https://www.googleapis.com/auth/business.manage` in the box at the bottom ("Input your own scopes") and click **Authorize APIs**.
4. Pick the owner/manager account. On "Google hasn't verified this app", click **Advanced → Go to AllBoutiqs (unsafe)**. Tick the permission if a box is shown, then **Continue / Allow**.
5. Back on the Playground, **Step 2**: click **Exchange authorization code for tokens**. Copy the **Refresh token** (starts with `1//`). The access token is not needed.
   - If the Refresh token box is empty, set Force prompt to Consent Screen (step 2) and repeat steps 3 to 5.

The refresh token, like the client secret, is a password. Paste it only into Supabase (step 5), not into chats or emails. It keeps working while the app stays "In production" and the sync uses it every 3 hours. It stops if the owner removes AllBoutiqs' access at https://myaccount.google.com/permissions.

## 5. Supabase secrets (after Google's approval)

1. Open https://supabase.com/dashboard/project/whycxtnjhdbewgyugfax/functions/secrets (live project **allboutiqs-marketplace-live** → **Edge Functions** → **Secrets**).
2. Under "Add new secrets", add three, each with Name and Value:

| Name | Value |
|---|---|
| `GOOGLE_OAUTH_CLIENT_ID` | Client ID from step 3.4 (ends in `.apps.googleusercontent.com`) |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Client secret from step 3.4 (starts with `GOCSPX-`) |
| `GOOGLE_OAUTH_REFRESH_TOKEN` | Refresh token from step 4 (starts with `1//`) |

3. Click **Save**. The function picks them up on its next run, so nothing needs redeploying. Paste without spaces or quotes.
4. Don't add `GOOGLE_BUSINESS_LOCATION` unless step 7 asks for it.

## 6. Deploy

1. Apply migration `20261218100000_google_reviews.sql`. It adds the two tables, the `google_reviews` key in `storefront_home()` and the 3-hourly cron job.
2. Deploy the edge function: `npx supabase functions deploy google-reviews-sync --project-ref <ref> --use-api --yes`.
3. Push the frontend. The section stays hidden until the first sync, so the frontend can go live before or after this setup.

## 7. First sync and check

Run this in the SQL editor, wait about 30 seconds, then check:

```sql
SELECT public.invoke_edge_function('google-reviews-sync', '{}'::jsonb);

SELECT business_name, average_rating, total_reviews, synced_at, last_error FROM google_review_summary;
SELECT reviewer_name, rating, left(comment, 60), jsonb_array_length(photos) AS photos FROM google_reviews ORDER BY created_at DESC LIMIT 10;
```

- If `last_error` mentions **more than one Business Profile**, it lists them. Copy the right `accounts/.../locations/...` value into the `GOOGLE_BUSINESS_LOCATION` secret and run the sync again.
- **"Google sign-in failed"** means the refresh token is wrong or has expired. Check that step 3.3 is "In production", then repeat step 4.
- **"answered 403"** or **"answered 429"** means the API access from step 2 isn't approved yet, or the three APIs aren't enabled.

If a sync fails, the home page keeps the reviews it already had. Admins get one bell notification, "Google reviews aren't updating", the first time it fails.
