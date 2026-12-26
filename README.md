# Aashi (Next.js)

Aashi (pehle **Kaam OS**) — mobile-app jaisa personal assistant app. Is mein wahi 7 sections, password login aur My Tasks hain, aur ab **Aashi voice assistant** bhi hai: **“Aashi”** kehne par har section se hands-free baat hoti hai, jawab native Urdu voice mein sunai dete hain, tasks chalte hain, mausam aur web search hota hai, aur `ravaluxe.com` ke aaj ke visitors/orders bataye jate hain.

Purana Streamlit app (`kaam-os`) waisa hi rehta hai; ye ek alag naya project hai.

## Kya kya features hain

- **Password login** — wahi `APP_PASSWORD`; login ke baad 30 din tak `httpOnly` signed session cookie rehti hai.
- **Wahi sections** — Dashboard, My Tasks, Projects, Burraq, Ravaluxe, Custom Products, Settings.
- **Naya Aashi tab** — bottom nav ke beech mein mic button; `/aashi` par voice-first setup page. Ek baar mic permission dene ke baad poore app mein **“Aashi”** bolne se full-screen hands-free voice overlay khulta hai.
- **My Tasks** — task add, edit, done/pending toggle, delete (confirmation ke saath) — sab kuch Supabase mein save hota hai. Koi task khali nahi ho sakta.
- **Dashboard** — Supabase tasks se total / done / baqi ka khulasa, progress bar, pending tasks aur My Tasks shortcut.
- **Mobile app design** — bottom navigation, "More" bottom sheet, toast messages, smooth animations, desktop par beech mein mobile-width frame.
- **Wahi Supabase table `tasks`** — columns `id, title, done, created_at`. Table ya data ko rename/delete nahi kiya jata; purana data waise hi dikhta hai.
- **Secret keys sirf server par** — Supabase secret key, password aur AI/Ravaluxe keys sirf server-side env vars se parhe jate hain; browser ko kabhi nahi bheje jate.

## Aashi voice assistant kya kar sakti hai

- **Har section se hands-free** — login ke baad `/aashi` par orb/mic button ek baar dabayen (browser mic permission ke liye). Iske baad kisi bhi page par **“Aashi”** bolne se full-screen voice overlay khul jata hai. Pehli baar Chrome me permission allow karein; voice wake word sirf tab foreground mein aur active tab par chalta hai.
- **Continuous conversation** — overlay khulne ke baad aap bolte rahein, Aashi sun kar jawab deti rehti hai. **“Aashi so jao”** bolne par conversation band ho kar standby par wapas aa jati hai; overlay ke **So jao** button se bhi rok sakte hain. Standby par wapas **“Aashi”** bolne se phir shuru.
- **Native Urdu voice** — jawab server ke `/api/tts` par Microsoft Edge neural Urdu voice (`ur-PK-UzmaNeural`) se bante hain aur MP3 play hota hai (koi API key nahi, internet zaroori). Overlay par **Awaaz ON/OFF** se silent kar sakte hain; `AASHI_TTS_VOICE` se doosri valid Urdu voice chunein.
- **Screen par transcript nahi** — conversation background mein `localStorage` (`aashi-chat-v1`, aakhri 30 messages) mein save rehti hai lekin overlay/page par chat bubbles nahi dikhte. Voice aur auto-standby preference `aashi-voice-prefs-v1` mein rehti hai, aur mic permission granted ho to reload ke baad Aashi khud standby par aa jati hai.
- **Mausam** — Open-Meteo (free, **koi API key nahi**). Default city `Lahore` hai; badalna ho to `AASHI_DEFAULT_CITY` set karein. "Karachi ka mausam" jaisi baat bhi samajhti hai.
- **Web search** — Tavily free key ho to Tavily use hota hai (1,000 credits/month, sab se reliable). Key na ho to free keyless fallback: pehle DuckDuckGo HTML, phir Mwmbl (open-source search index). Ye dono unofficial hain aur kabhi limited/block ho sakte hain, is liye Tavily key lagana behtar hai. General knowledge ke sawal bina search ke bhi jawab deti hai.
- **Tasks** — `list_tasks`, `add_task`, `update_task`, `set_task_done`, `delete_task`. Delete se pehle Aashi confirmation poochti hai; "haan" bolne par hi delete hota hai.
- **Ravaluxe.com stats** — "aaj kitne visitors / orders aaye?" ka jawab:
  - **Orders** — WooCommerce REST API se (read-only consumer key/secret chahiye).
  - **Visitors** — Google Analytics 4 Data API se (service account ko GA4 property par Viewer access chahiye).
  - Dono alag alag connect hote hain; jo connect nahi hua Aashi bata deti hai ke uski setting missing hai.
- **Sections kholna** — "My Tasks kholo", "Ravaluxe kholo" par Aashi page open kar deti hai.
- **Browser support** — voice input Web Speech API par chalta hai; **Chrome** recommended hai. Agar browser support na kare ya mic na mile to overlay/page par guidance/error dikhti hai. Conversation ki history Supabase mein nahi jati, sirf browser ke `localStorage` mein rehti hai.

## Zaroori baatein (security)

- `.env.local` mein asli secrets hain. Ye file `.gitignore` mein hai — **kabhi GitHub par upload na karein**.
- Kisi bhi key ko **`NEXT_PUBLIC_` prefix kabhi na lagayen**; warna wo browser mein chali jayegi.
- Ravaluxe ke liye sirf **read-only** WooCommerce keys banayen.
- Secrets kabhi chat mein paste na karein; sirf `.env.local` aur Vercel env vars mein rakhein.
- Publishable Supabase key (`sb_publishable_...`) use **na karein**; RLS ki wajah se permission error degi.
- Password change karne par sab existing sessions khud logout ho jaten hain.
- Agar kabhi koi key leak ho jaye to usay usi service mein rotate/revoke karein, phir `.env.local` aur Vercel update karke redeploy karein.

## Env variables

| Naam | Kahan se | Zaroori? |
| --- | --- | --- |
| `APP_PASSWORD` | Aap khud chunte hain (purana wala) | Haan |
| `SUPABASE_URL` | Supabase > Project Settings > API | Haan |
| `SUPABASE_KEY` | Supabase > Project Settings > API Keys (secret key) | Haan |
| `AI_API_KEY` | Free Gemini key: https://aistudio.google.com/apikey | Haan (Aashi ke liye) |
| `AI_BASE_URL` | Default `https://generativelanguage.googleapis.com/v1beta/openai` | Nahi |
| `AI_MODEL` | Default `gemini-3.5-flash-lite` (stable, free tier) | Nahi |
| `TAVILY_API_KEY` | Free key: https://www.tavily.com (1,000 credits/month) | Nahi (behtar search ke liye) |
| `AASHI_DEFAULT_CITY` | Aap ka shehar, misaal `Lahore` | Nahi |
| `AASHI_TTS_VOICE` | Optional Urdu TTS voice; default `ur-PK-UzmaNeural` | Nahi |
| `WOOCOMMERCE_URL` | Default `https://ravaluxe.com` | Nahi |
| `WOOCOMMERCE_CONSUMER_KEY` | WordPress admin > WooCommerce > Settings > Advanced > REST API (Read) | Ravaluxe orders ke liye |
| `WOOCOMMERCE_CONSUMER_SECRET` | Upar wali key ke saath | Ravaluxe orders ke liye |
| `GA4_PROPERTY_ID` | GA4 Admin > Property settings (numbers wali ID) | Visitors ke liye |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Google Cloud service account JSON ka `client_email` | Visitors ke liye |
| `GOOGLE_PRIVATE_KEY` | Usi JSON ka `private_key` | Visitors ke liye |

Local computer par purani 3 values pehle se `.env.local` mein hain — bas nayi values neeche add karein. `.env.example` mein sab namoonay mojood hain.

> Note: Vercel ke Environment Variables box mein values ke gird **quotes na lagayen** — sirf asli value paste karein.
> Shortcut: sirf `GEMINI_API_KEY` ya `GROQ_API_KEY` set ho to bhi Aashi chal jati hai (agar `AI_API_KEY` khali ho).

## Free keys kaise lein (step by step)

### 1. AI key (zaroori) — Gemini ya Groq

**Gemini (default, recommended):**
1. https://aistudio.google.com/apikey kholein aur Google account se login karein.
2. **Create API key** dabayen, project select karein, key copy karein.
3. `.env.local` mein `AI_API_KEY=...` add karein. `AI_BASE_URL` aur `AI_MODEL` ki zaroorat nahi (defaults theek hain).
4. Vercel par bhi wahi `AI_API_KEY` add karein.

Gemini free tier ke rate limits AI Studio mein project ke saath nazar aate hain. Limit par Aashi saaf message deti hai. Default model `gemini-3.5-flash-lite` hai (stable, tez, free tier "Free of charge"). Agar kabhi model unavailable ho to `AI_MODEL` set karein — misaal `gemini-3-flash-preview` ya `gemini-helium` (dono free tier par free hain, docs ke mutabiq).

**Groq (optional alternative):**
1. https://console.groq.com se login karke **API Keys** se free key banayen.
2. Env set karein:
   ```env
   AI_API_KEY=gsk_...
   AI_BASE_URL=https://api.groq.com/openai/v1
   AI_MODEL=openai/gpt-oss-120b
   ```
   Groq free tier par daily request limit kam hoti hai; limit par doosra model/provider try karein.

### 2. Tavily key (optional) — behtar web search

1. https://www.tavily.com par free signup karein (card ki zaroorat nahi, 1,000 credits/month).
2. Dashboard se API key copy karke `TAVILY_API_KEY=...` add karein.
3. Key na bhi ho to search DuckDuckGo → Mwmbl ke keyless fallback se try hoti hai, lekin ye unofficial hain aur block ho sakte hain — Tavily zyada reliable hai.

### 3. Mausam — koi key nahi

Open-Meteo free hai. Sirf chahain to `AASHI_DEFAULT_CITY=Karachi` (ya apna shehar) set karein; warna `Lahore` use hoga.

### 4. Ravaluxe orders — WooCommerce read-only keys

`ravaluxe.com` WordPress + WooCommerce par hai. Orders ke liye:
1. WordPress admin (`https://ravaluxe.com/wp-admin`) mein login karein.
2. **WooCommerce > Settings > Advanced > REST API > Add key**.
3. Description: `Aashi stats`; User: apna admin user; **Permissions: Read**.
4. **Generate API key** → `Consumer key` (`ck_...`) aur `Consumer secret` (`cs_...`) copy karein.
5. `.env.local` mein:
   ```env
   WOOCOMMERCE_CONSUMER_KEY=ck_...
   WOOCOMMERCE_CONSUMER_SECRET=cs_...
   ```
   `WOOCOMMERCE_URL` default `https://ravaluxe.com` hai, badalne ki zaroorat nahi.
6. Vercel env vars mein bhi add karein aur redeploy karein.

> WordPress admin access kisi aur ke paas ho to unse ye read-only keys mangwa lein. Keys chat mein paste na karein.

### 5. Ravaluxe visitors — GA4 + service account

`ravaluxe.com` par Google Analytics (gtag) laga hua hai, is liye GA4 se "aaj ke active users" mil sakte hain. Setup (free):
1. **GA4 property ID**: analytics.google.com > **Admin > Property settings** — numeric Property ID copy karein (misaal `123456789`), ye `G-XXXX` measurement ID nahi hai.
2. **Google Cloud**: https://console.cloud.google.com par project banayen (ya mojooda chunein).
3. **APIs & Services > Library** mein **Google Analytics Data API** enable karein.
4. **IAM & Admin > Service Accounts > Create service account** (naam `aashi-ga4`).
5. Us service account par click karein > **Keys > Add key > Create new key > JSON** — JSON file download hogi. Us mein se `client_email` aur `private_key` copy karein.
6. GA4 mein **Admin > Property access management > Add users** — service account ki `client_email` ko **Viewer** permission dein.
7. `.env.local` mein:
   ```env
   GA4_PROPERTY_ID=123456789
   GOOGLE_SERVICE_ACCOUNT_EMAIL=aashi-ga4@your-project.iam.gserviceaccount.com
   GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----\n"
   ```
   Private key ko ek hi line mein `\n` ke saath rakhna theek hai (code khud newlines bana deta hai), ya asli multi-line quotes mein bhi chal jayegi.
8. Vercel env vars mein bhi add karein aur redeploy karein.

> Agar GA4 access kisi aur ke paas ho to unse property ID aur service account Viewer access mangwa lein.

## Local par chalayen

Zaroorat: Node.js 20.9 ya us se naya (is computer par Node 26 hai).

```powershell
cd C:\Users\saad\Downloads\Kaam-OS-v1
npm install
npm run dev
```

Browser kholein: http://localhost:3000 — login karke bottom nav se **Aashi** tab kholein.

Voice ke liye:
- **Chrome** use karein aur pehli baar mic permission allow karein.
- `/aashi` par orb/mic button ek baar dabayen; ab kisi bhi section mein **“Aashi”** bolne se voice overlay khulega.
- Bolte rahein; **“Aashi so jao”** bolne par conversation band ho kar standby par wapas aa jati hai.
- `http://localhost` ya `https://` zaroori hai (Web Speech API isi par chalti hai), aur app wali tab foreground mein rehni chahiye.
- Urdu TTS server se aata hai (`/api/tts`), is liye internet aur `npm install` (msedge-tts) zaroori hain. Voice badalni ho to `AASHI_TTS_VOICE` set karein.

Production build check:

```powershell
npm run build
npm run start
```

Typecheck:

```powershell
npm run typecheck
```

Agar `.env.local` dobara banana ho to `.env.example` copy karein aur asli values bharein. Kisi value mein `#`, `!`, space ya newline ho to usay quotes mein rakhein.

---

## Vercel par deploy / update

App pehle se deploy hai. Nayi Aashi settings ke liye:

1. Vercel > apna project > **Settings > Environment Variables** kholein.
2. Ye naye variables add karein (Production + Preview dono):
   - `AI_API_KEY` (Sensitive)
   - optional: `AI_BASE_URL`, `AI_MODEL`, `TAVILY_API_KEY` (Sensitive), `AASHI_DEFAULT_CITY`, `AASHI_TTS_VOICE`
   - optional Ravaluxe: `WOOCOMMERCE_URL`, `WOOCOMMERCE_CONSUMER_KEY` (Sensitive), `WOOCOMMERCE_CONSUMER_SECRET` (Sensitive), `GA4_PROPERTY_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` (Sensitive)
3. Values ke gird quotes na lagayen.
4. **Deployments > Redeploy** (three dots > Redeploy) dabayen — env changes sirf naye deployment par lagte hain.
5. Deploy ke baad live site kholein, login karein, **Aashi** tab par mic permission dein, phir kisi bhi section mein **“Aashi”** bol kar poochein: "Aaj mausam kaisa hai?" aur "Ravaluxe ke aaj ke orders batao". Aakhir mein **“Aashi so jao”** bol kar conversation band karein.

Code update karne ke liye:

```powershell
git add .
git commit -m "Aashi voice assistant"
git push
```

Vercel khud naya deploy bana dega (1–3 minute). Home Screen shortcut live URL kholta hai, is liye dobara kholne/refresh karne par naya version aa jata hai. Env vars badalne par hamesha **Redeploy** karein.

### Vercel settings check

- **Framework Preset:** Next.js
- **Root Directory:** `./`
- **Build Command:** default (`next build`)
- **Output Directory:** default (`.next`)
- **Node.js Version:** 20.x ya naya (project `engines` `>=20.9.0`)

## Common problems

- **"AI_API_KEY set nahi hai"** — `.env.local` mein key add karke dev server restart karein; Vercel par variable add karke **Redeploy** karein.
- **"AI_API_KEY galat lag rahi hai"** — key copy-paste check karein; Gemini key `AIza...`, Groq key `gsk_...`. Quotes ya extra space na hon.
- **"AI ki free limit poori ho gayi"** — free tier ki daily/minute limit; thodi der baad try karein ya doosra provider/model set karein (Groq/Gemini).
- **Voice sunai nahi deti / mic error** — Chrome use karein, mic permission allow karein, app wali tab foreground mein rakhein aur sirf ek tab mein mic khula rakhein. Permission allow karne ke baad page reload karein.
- **Awaaz nahi aa rahi (TTS)** — internet aur Vercel deployment check karein; overlay par **Awaaz ON** ho. `AASHI_TTS_VOICE` set kiya ho to valid Urdu voice name ho (warna default `ur-PK-UzmaNeural` use hoti hai).
- **“Aashi” bolne par bhi wake nahi hoti** — pehle `/aashi` par ek baar mic button dabakar permission dein; tab background/minimized ho to browser mic pause kar deta hai.
- **"Visitors ka data connected nahi"** — GA4 wale 3 env vars add karein aur redeploy karein; service account ko GA4 property par **Viewer** access zaroori hai.
- **"Orders ka data connected nahi"** — WooCommerce consumer key/secret add karein; key banate waqt permission **Read** ho.
- **WooCommerce 401** — key/secret galat ya revoke ho gayi; nayi read-only key banayen.
- **GA4 403** — service account email ko GA4 property mein Viewer add nahi kiya gaya.
- **"Database se baat nahi ho rahi"** — `SUPABASE_URL` / `SUPABASE_KEY` check karein; secret key honi chahiye, publishable nahi.
- **Login ke baad phir login maange** — site ko `https://` par kholein (local par `http://localhost:3000` theek hai).
- **Local par port busy ho** — `npm run dev -- -p 3005` istemal karein.
- **Purana data nazar nahi aa raha** — Confirm karein ke Vercel wale `SUPABASE_URL` / `SUPABASE_KEY` usi Supabase project ke hain jismein purana `tasks` table hai. Is app ne koi table ya data delete nahi kiya.

## Project structure

```text
src/
  app/
    layout.tsx              Root layout, font, Aashi metadata, manifest
    globals.css             Poori mobile-app design system + Aashi styles
    manifest.ts             PWA manifest (Aashi)
    page.tsx                / -> /dashboard ya /login
    login/                  Login page + login server action
    api/assistant/route.ts  Authenticated Aashi chat/tool API
    api/tts/route.ts        Authenticated Urdu Edge TTS audio endpoint
    (app)/                  Protected area (login zaroori)
      layout.tsx            Session check + AppShell
      actions.ts            Logout action
      dashboard/            Khulasa (Supabase stats + pending tasks)
      my-tasks/             Tasks page + add/edit/toggle/delete actions
      aashi/                Aashi voice assistant page
      projects/ burraq/ ravaluxe/ custom-products/ settings/
  components/
    AashiClient.tsx         Voice-first /aashi setup page (no visible transcript)
    aashi/AashiVoiceProvider.tsx  Global wake-word/standby, Web Speech API, TTS playback, local history
    aashi/AashiGlobalVoice.tsx    Full-screen voice overlay + floating standby/off pill
    aashi/AashiOrb.tsx      Animated voice orb
    AppShell.tsx            Header + 5-tab nav; mounts provider + global voice
    TasksBoard.tsx, LoginForm.tsx, BrandMark.tsx, Icons.tsx, etc.
  lib/
    auth.ts                 Password check + signed session cookie
    supabase.ts             Server-only Supabase admin client
    tasks.ts                `tasks` table queries
    assistant/
      agent.ts              Aashi native-Urdu system prompt + tool loop
      tools.ts              Tool definitions/executor + delete confirmation guard
      voice.ts              Wake word, sleep phrase, speech text helpers
      weather.ts            Open-Meteo weather (no key)
      search.ts             Tavily / DuckDuckGo / Mwmbl web search
      ravaluxe.ts           WooCommerce orders + GA4 visitors
public/
  icon.svg                  App icon / favicon (Aashi)
```
