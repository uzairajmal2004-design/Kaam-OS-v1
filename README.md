# Kaam OS (Next.js)

Kaam OS ka naya mobile-app jaisa version — Next.js (App Router) + Supabase ke saath, Vercel par deploy karne ke liye tayyar.

Purana Streamlit app (`kaam-os`) waisa hi rehta hai; ye ek alag naya project hai.

## Kya kya features hain

- **Password login** — wahi `APP_PASSWORD`; login ke baad 30 din tak `httpOnly` signed session cookie rehti hai.
- **Wahi sections** — Dashboard, My Tasks, Projects, Burraq, Ravaluxe, Custom Products, Settings.
- **My Tasks** — task add, edit, done/pending toggle, delete (confirmation ke saath) — sab kuch Supabase mein save hota hai. Koi task khali nahi ho sakta.
- **Dashboard** — Supabase tasks se total / done / baqi ka khulasa, progress bar, pending tasks aur My Tasks shortcut.
- **Mobile app design** — bottom navigation, "More" bottom sheet, toast messages, smooth animations, desktop par beech mein mobile-width frame.
- **Wahi Supabase table `tasks`** — columns `id, title, done, created_at`. Table ya data ko rename/delete nahi kiya jata; purana data waise hi dikhta hai.
- **Secret key sirf server par** — Supabase secret key aur password sirf server-side env vars se parhe jate hain; browser ko kabhi nahi bheje jate.

## Zaroori baatein (security)

- `.env.local` mein asli secrets hain. Ye file `.gitignore` mein hai — **kabhi GitHub par upload na karein**.
- Supabase secret key (`sb_secret_...` ya `service_role`) ko **`NEXT_PUBLIC_` prefix kabhi na lagayen**; warna wo browser mein chali jayegi.
- Publishable key (`sb_publishable_...`) use **na karein**; wo RLS ki wajah se permission error degi.
- Password change karne par sab existing sessions khud logout ho jaten hain (session cookie `APP_PASSWORD` se sign hoti hai).
- Agar kabhi secret key leak ho jaye to Supabase mein key rotate karein, phir `.env.local` aur Vercel env var update karke redeploy karein.

## Env variables

| Naam | Kahan se | Note |
| --- | --- | --- |
| `APP_PASSWORD` | Aap khud chunte hain (purana wala) | Login password |
| `SUPABASE_URL` | Supabase > Project Settings > API | Project URL |
| `SUPABASE_KEY` | Supabase > Project Settings > API Keys | Secret key (server-only) |

Local computer par ye values pehle se `.env.local` mein mojood hain. `.env.example` sirf namoona hai.

## Local par chalayen

Zaroorat: Node.js 20.9 ya us se naya (is computer par Node 26 hai).

```powershell
cd C:\Users\saad\Downloads\Kaam-OS-v1
npm install
npm run dev
```

Browser kholein: http://localhost:3000

Production build check:

```powershell
npm run build
npm run start
```

Typecheck:

```powershell
npm run typecheck
```

Agar `.env.local` dobara banana ho to `.env.example` copy karein aur asli values bharein. Agar kisi value mein `#`, `!`, ya space ho to usay quotes mein rakhna behtar hai, misaal:

```env
APP_PASSWORD="apna-password"
SUPABASE_URL="https://your-project.supabase.co"
SUPABASE_KEY="sb_secret_..."
```

> Note: Vercel ke Environment Variables box mein quotes **na** lagayen — sirf asli value paste karein.

---

## Vercel par deploy — step by step

### 1. GitHub par repository banayen

1. https://github.com par login karein.
2. Top-right **+** > **New repository**.
3. Naam: `kaam-os` (ya koi bhi). **Private** rakhna behtar hai.
4. **Create repository** dabayen (README/gitignore add na karein, khali repo rakhein).

### 2. Local project GitHub par push karein

Is folder mein terminal (PowerShell) kholein aur ek ek karke chalayen:

```powershell
cd C:\Users\saad\Downloads\Kaam-OS-v1
git init
git add .
git status --short
```

`git status` ki list mein **`.env.local` nahi hona chahiye** (wo `.gitignore` ki wajah se chhupa rehta hai). Agar `.env.local` nazar aaye to ruk jayen aur pehle `.gitignore` check karein.

```powershell
git commit -m "Kaam OS Next.js app"
git branch -M main
git remote add origin https://github.com/<apna-username>/kaam-os.git
git push -u origin main
```

(`<apna-username>` ki jagah apna GitHub username likhein. Push par GitHub login/token maanga ja sakta hai.)

### 3. Vercel par import karein

1. https://vercel.com par **Continue with GitHub** se login karein.
2. **Add New... > Project** dabayen.
3. `kaam-os` repository ke saamne **Import** dabayen. (Na dikhe to GitHub access grant karein.)
4. Settings check karein:
   - **Framework Preset:** Next.js (apne aap detect ho jayega)
   - **Root Directory:** `./`
   - **Build Command:** default (`next build`)
   - **Output Directory:** default (`.next`)

### 4. Environment Variables add karein

"Environment Variables" section kholein aur ye teen entries add karein (Production + Preview dono ke liye):

| Key | Value | Sensitive? |
| --- | --- | --- |
| `APP_PASSWORD` | Aap ka login password | Haan |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` | Nahi (ya Haan, farq nahi) |
| `SUPABASE_KEY` | Supabase ki secret key (`sb_secret_...`) | **Haan** |

- Key ke aakhir mein `_NEXT_PUBLIC` **na** lagayen.
- Values ke ird gird quotes na lagayen.
- **Sensitive** option on karne se value save hone ke baad wapas nazar nahi aati.

### 5. Deploy karein

1. **Deploy** dabayen aur build complete hone ka intezar karein (1–3 minute).
2. **Congratulations** screen par **Visit** / domain link kholein (misaal: `https://kaam-os-xxxx.vercel.app`).

### 6. Deploy ke baad test karein

1. App khulne par login page aayega — apne `APP_PASSWORD` se login karein.
2. Dashboard par purane Supabase tasks ka khulasa nazar aana chahiye (wahi data).
3. **My Tasks** kholein: purana task mojood hoga. Naya test task add karein, edit karein, done karein, phir delete karein.
4. Bottom nav se Projects, More sheet se Burraq / Ravaluxe / Custom Products / Settings kholein.
5. Logout karke dobara login karein; browser refresh par bhi login bacha rehna chahiye.
6. Mobile browser mein khol kar menu se **Add to Home Screen** karein — app jaisa standalone khulega.

### 7. Aage ke updates

Code badalne ke baad:

```powershell
git add .
git commit -m "kya badla"
git push
```

Vercel khud naya deploy bana dega. Env vars badalne hon to Vercel > Project > **Settings > Environment Variables** mein edit karein aur **Deployments > Redeploy** dabayen (env changes sirf naye deployment par lagte hain).

---

## Common problems

- **"APP_PASSWORD server par set nahi hai"** — Local: `.env.local` check karein aur dev server restart karein. Vercel: Environment Variables mein `APP_PASSWORD` add karke redeploy karein.
- **"Database se baat nahi ho rahi"** — `SUPABASE_URL` / `SUPABASE_KEY` galat hain, key publishable hai (secret key chahiye), ya internet/Supabase project issue hai. Vercel env update ke baad redeploy zaroori hai.
- **Login ke baad phir login maange** — Site ko `https://` par kholein (Vercel URL). Local par `http://localhost:3000` theek hai.
- **Local par port busy ho** — `npm run dev -- -p 3005` istemal karein.
- **Purana data nazar nahi aa raha** — Confirm karein ke Vercel wale `SUPABASE_URL` / `SUPABASE_KEY` usi Supabase project ke hain jismein purana `tasks` table hai. Is app ne koi table ya data delete nahi kiya.

## Project structure

```text
src/
  app/
    layout.tsx            Root layout, font, metadata, manifest
    globals.css           Poori mobile-app design system
    page.tsx              / -> /dashboard ya /login
    login/                Login page + login server action
    (app)/                Protected area (login zaroori)
      layout.tsx          Session check + AppShell
      actions.ts          Logout action
      dashboard/          Khulasa (Supabase stats + pending tasks)
      my-tasks/           Tasks page + add/edit/toggle/delete actions
      projects/ burraq/ ravaluxe/ custom-products/ settings/
  components/             AppShell, TasksBoard, LoginForm, icons, etc.
  lib/
    auth.ts               Password check + signed session cookie
    supabase.ts           Server-only Supabase admin client
    tasks.ts              `tasks` table queries
public/
  icon.svg                App icon / favicon
```
