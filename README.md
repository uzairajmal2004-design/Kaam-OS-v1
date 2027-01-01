# Aashi (Next.js)

Aashi (pehle **Kaam OS**) — mobile-app jaisa personal assistant app. Is mein wahi 7 sections, password login aur My Tasks hain, aur ab **Aashi voice assistant** bhi hai: **“Aashi”** kehne par har section se hands-free baat hoti hai, jawab native Urdu voice mein sunai dete hain, tasks chalte hain, mausam aur web search hota hai, aur `ravaluxe.com` ke aaj ke visitors/orders bataye jate hain. Ab Aashi **yaad rakhti hai** aur **waqt par yaad dilati hai** — memory aur timed reminders ke saath. Aashi aapki **Google Sheet order ledger** se orders, customers, payments aur profit bhi dhoond sakti hai, order add/update kar sakti hai, order follow-up reminder laga sakti hai, aur **PostEx** parcel track ya (saaf confirmation ke baad) book kar sakti hai. **Ravaluxe** section ab watch business ka poora manual workflow bhi manage karta hai (orders, products/stock, sourcing, purchases, AI content drafts, ads, reports, backup). **Android APK mein poora Kaam OS** chalta hai (WebView mein live website) aur website ki future updates APK mein khud aa jati hain; background reminders ke liye native service, exact alarms aur Urdu awaaz APK mein hain, aur APK 1.4 mein **screen-off/background Aashi wake word** bhi hai.

Purana Streamlit app (`kaam-os`) waisa hi rehta hai; ye ek alag naya project hai.

## Kya kya features hain

- **Password login** — wahi `APP_PASSWORD`; login ke baad 30 din tak `httpOnly` signed session cookie rehti hai.
- **Wahi sections** — Dashboard, My Tasks, Projects, Burraq, Ravaluxe, Custom Products, Settings.
- **Naya Aashi tab** — bottom nav ke beech mein mic button; `/aashi` par voice-first setup page. Ek baar mic permission dene ke baad poore app mein **“Aashi”** bolne se full-screen hands-free voice overlay khulta hai.
- **My Tasks** — task add, edit, done/pending toggle, delete (confirmation ke saath) — sab kuch Supabase mein save hota hai. Koi task khali nahi ho sakta.
- **Dashboard** — Supabase tasks se total / done / baqi ka khulasa, progress bar, pending tasks aur My Tasks shortcut.
- **Mobile app design** — bottom navigation, "More" bottom sheet, toast messages, smooth animations, desktop par beech mein mobile-width frame.
- **Wahi Supabase table `tasks`** — columns `id, title, done, created_at`. Table ya data ko rename/delete nahi kiya jata; purana data waise hi dikhta hai.
- **Memory & Reminders** — nayi Supabase tables `aashi_memories` aur `aashi_reminders` (alag migration; purane `tasks` ko chhua nahi jata). Aashi voice se baatein save/search/delete kar sakti hai aur future ke reminders bana/list/done/cancel kar sakti hai. Naya `/memories` page inhe manage karta hai.
- **Ravaluxe Watch Business** — `/ravaluxe` par dashboard, orders, products/stock, sourcing, purchases, content drafts, AI image generate/edit, PostEx booking/tracking, ads, reports aur settings. Nayi `ravaluxe_*` tables alag migration se banti hain; purane tables ko chhua nahi jata. Tafseel neeche.
- **Aashi order ledger, follow-ups aur PostEx** — Aashi Google Sheet se order/customer/payment/profit search karti hai, explicit order par naya order add ya mojooda order update karti hai (delete nahi), order follow-up ka reminder + Sheet log banati hai, aur PostEx tracking live check karti hai. PostEx booking sirf existing Sheet order ke liye, aapki saaf confirmation ke baad, aur tab hoti hai jab Apps Script write setup ho.
- **Android APK** — `public/aashi-reminders.apk`; is mein poora Kaam OS (login, dashboard, tasks, Aashi, memory/reminders, sab sections) chalta hai aur phone lock/background hone par bhi reminder notification + Urdu awaaz deliver karta hai. Naye APK **1.4** mein **background wake word** hai: `/aashi` page par “Background wake word” ON karein aur screen band/Kaam OS background hone par bhi “Aashi” bol kar baat karein. APK 1.3 ki faster voice (foran sunna shuru, streaming Urdu awaaz, shared TTS connection, tez endpointing), gallery/camera se photo-video upload aur backup/CSV downloads bhi shamil hain. `/memories` page par download button hai (APK ke andar wahi card “Reminder settings kholein” button deta hai).
- **Secret keys sirf server par** — Supabase secret key, password aur AI/Ravaluxe keys sirf server-side env vars se parhe jate hain; browser ko kabhi nahi bheje jate.

## Aashi voice assistant kya kar sakti hai

- **Har section se hands-free** — login ke baad `/aashi` par orb/mic button ek baar dabayen (browser mic permission ke liye). Iske baad kisi bhi page par **“Aashi”** bolne se full-screen voice overlay khul jata hai. Pehli baar Chrome me permission allow karein; browser mein voice wake word sirf tab foreground mein aur active tab par chalta hai. **Android APK 1.4+** mein `/aashi` par **Background wake word** ON karke screen band/background hone par bhi “Aashi” bol sakte hain (neeche Android section dekhein).
- **Continuous conversation** — overlay khulne ke baad aap bolte rahein, Aashi sun kar jawab deti rehti hai. Wake word ke baad ab koi spoken “ji farmaiye” acknowledgement nahi aata — Aashi foran sunna shuru karti hai. **“Aashi so jao”** bolne par conversation band ho kar standby par wapas aa jati hai; overlay ke **So jao** button se bhi rok sakte hain. Standby par wapas **“Aashi”** bolne se phir shuru.
- **Native Urdu voice** — jawab server ke `/api/tts` par Microsoft Edge neural Urdu voice (`ur-PK-UzmaNeural`) se bante hain aur MP3 streaming ke saath foran play hona shuru hota hai (koi API key nahi, internet zaroori). TTS WebSocket connection reuse hota hai aur wake/command par background warm-up bhi hota hai, is liye pehla audio jaldi shuru hota hai. Lambe jawab chhote hisson mein stream hote hain aur client unhein jaldi play karta hai. Overlay par **Awaaz ON/OFF** se silent kar sakte hain; `AASHI_TTS_VOICE` se doosri valid Urdu voice chunein.
- **Screen par transcript nahi** — conversation background mein `localStorage` (`aashi-chat-v1`, aakhri 30 messages) mein save rehti hai lekin overlay/page par chat bubbles nahi dikhte. Voice aur auto-standby preference `aashi-voice-prefs-v1` mein rehti hai, aur mic permission granted ho to reload ke baad Aashi khud standby par aa jati hai.
- **Mausam** — Open-Meteo (free, **koi API key nahi**). Default city `Lahore` hai; badalna ho to `AASHI_DEFAULT_CITY` set karein. "Karachi ka mausam" jaisi baat bhi samajhti hai.
- **Web search** — Tavily free key ho to Tavily use hota hai (1,000 credits/month, sab se reliable). Key na ho (ya Tavily fail ho) to DuckDuckGo HTML aur Mwmbl (open-source search index) **parallel** try hote hain aur jo pehle jawab de wo use hota hai; successful results 5 minute cache hote hain. Ye dono unofficial hain aur kabhi limited/block ho sakte hain, is liye Tavily key lagana behtar hai. General knowledge ke sawal bina search ke bhi jawab deti hai.
- **Tasks** — `list_tasks`, `add_task`, `update_task`, `set_task_done`, `delete_task`. Delete se pehle Aashi confirmation poochti hai; "haan" bolne par hi delete hota hai.
- **Ravaluxe.com stats** — "aaj kitne visitors / orders aaye?" ka jawab:
  - **Orders** — WooCommerce REST API se (read-only consumer key/secret chahiye).
  - **Visitors** — Google Analytics 4 Data API se (service account ko GA4 property par Viewer access chahiye).
  - Dono alag alag connect hote hain; jo connect nahi hua Aashi bata deti hai ke uski setting missing hai.
- **Sections kholna** — "My Tasks kholo", "Ravaluxe kholo" par Aashi page open kar deti hai.
- **Google Sheet orders** — “Ali ka order batao”, “Row 150 update karo”, “is customer ka tracking number?” Aashi Sheet se customer, product, price, status, tracking, payment aur profit dhoondhti hai aur row number batati hai. Sheet mein **order date column nahi hai**, is liye latest rows ko “aaj ke orders” nahi batati. Naya order add ya mojooda order update sirf aapke saaf kehne par hota hai; delete kabhi nahi hota. Ambiguous match par pehle candidates/row poochti hai; status, tracking, price ya cost sirf explicit request par badalti hai.
- **Order follow-ups** — “kal 11 baje is order ka follow-up lagana hai” par native reminder banta hai aur (writes configured hon to) Sheet ke **Aashi Follow-ups** tab aur order ki **Aashi Note** mein log hota hai. Aashi sirf aapko yaad dilati hai; customer ko khud message nahi karti.
- **PostEx tracking/booking** — parcel ka live status tracking number ya Sheet order reference se check hota hai (read-only; Sheet/order status khud nahi badalta). Booking sirf existing Sheet order ke liye, jab tracking na ho aur order delivered/returned/cancelled na ho: valid `03xxxxxxxxx` phone, city, complete address, COD, pieces aur PostEx + customer/row wali confirmation ke baad. Booking error/timeout par Aashi khud dobara retry nahi karti; portal check karne ko kehti hai.
- **Browser support** — voice input browser mein Web Speech API par chalta hai; **Chrome** recommended hai. Android APK mein voice input native Android `SpeechRecognizer` bridge se chalta hai (WebView ke andar). Agar device support na kare ya mic na mile to overlay/page par guidance/error dikhti hai. Conversation ki history Supabase mein nahi jati, sirf browser/app ke `localStorage` mein rehti hai.

## Memory & Reminders kaise kaam karta hai

- **Pehle ek baar SQL chalayein** — Supabase Dashboard > apna project > **SQL Editor** mein `supabase/migrations/20261227_aashi_memory_reminders.sql` ka poora content paste karke **Run** karein. Tab tak `/memories` page par setup card aur Aashi ke memory/reminder tools Urdu mein setup reminder dete hain (koi fake success nahi).
- **Yaad rakhna** — misaal: “Yeh order WhatsApp se book hua hai, save karo”, “Aashi yaad rakho mera PostEx account number ... hai” (sirf safe business notes; OTPs, passwords, PINs, card/bank details save nahi hote — Aashi inkar kar deti hai).
- **Reminder banana** — misaal: “PostEx par book karna hai, sham 5 baje yaad dilana”. Time Pakistan Standard Time (PKT) mein samjha jata hai aur sirf future ka waqt accept hota hai. “Kal subah 9 baje...” jaise reminders bhi ban sakte hain.
- **Reminders list / done / cancel** — voice se poochhein “mere reminders batao” ya “PostEx wala reminder done kar do”; `/memories` page par bhi pending reminders Done/Cancel kar sakte hain.
- **Web par delivery** — jab website browser mein khuli ho to `ReminderWatcher` har 20 second mein due reminders check karke banner + browser notification dikhata hai.
- **Android par delivery** — neeche wale APK mein Kaam OS login karein; wahi reminders phone par native notification + awaaz ke saath aate hain, aur APK mein web wala duplicate reminder banner nahi aata.
- **Tables aur RLS** — dono nayi tables par RLS on hai, `anon`/`authenticated` roles ko koi access nahi, sirf server-side `service_role`/secret key access karti hai. Existing `tasks` table/data waisa hi rehta hai.

## Aashi Google Sheet orders aur PostEx

- **Sheet read (default on)** — Aashi default order Sheet ko public CSV se padhti hai (server-side). Sheet sharing **Anyone with the link — Viewer** honi chahiye; warna read fail hota hai aur Aashi saaf error deti hai. Doosri Sheet use karni ho to `GOOGLE_SHEET_ID` set karein.
- **Columns** — orders row 3 se shuru hote hain (A-L: customer, price, delivery, status, product, note, tracking, phone, extra, net, cost, profit; R-T: Aashi Note, City, Address). Script sirf inhi order columns ko likhta hai; darmiyani M-Q columns ko nahi chhua jata. Sheet mein order date column nahi hai, is liye Aashi latest rows ko “aaj ke orders” nahi kehti.
- **Sheet write (Apps Script, one-time)** — Google Sheet kholein > **Extensions > Apps Script** > default code hata kar `scripts/aashi-google-sheets.gs` ka poora content paste karein. Script mein `SHARED_SECRET` ko lambe random secret se badlein (default `CHANGE_ME...` ke saath write reject hota hai). Phir **Deploy > New deployment > Web app**: Execute as **Me**, Who has access **Anyone**, Deploy karke authorize karein aur `/exec` wala URL copy karein.
- **Vercel env** — `GOOGLE_SHEETS_WEBAPP_URL` mein `/exec` URL aur `GOOGLE_SHEETS_WEBAPP_SECRET` mein wahi secret add karke **Redeploy** karein (values server-only; quotes na lagayen). Iske baghair sirf read chalta hai: `add_sheet_order` / `update_sheet_order` / follow-up Sheet log `needs_setup` batate hain aur Aashi save hone ka jhoota dawa nahi karti.
- **Follow-ups** — pehla follow-up likhte waqt script `Aashi Follow-ups` tab khud bana deta hai aur order ki `Aashi Note` update karta hai. Reminder Supabase mein pehle se ban jata hai; agar Sheet log fail ho to Aashi saaf batati hai ke reminder set hai lekin Sheet log nahi hua.
- **PostEx** — `POSTEX_API_TOKEN` server par set ho to tracking aur booking official API se chalti hai. **Booking ke liye Sheet write setup zaroori hai** taake tracking number wapas Sheet mein save ho sake; token ya write setup na ho to Aashi booking nahi karti. Booking hamesha existing Sheet order par, bina tracking wale order par, aur aapki confirmation ke baad hoti hai. Booking timeout/error par dobara khud retry na karein; pehle PostEx portal check karein.

## Ravaluxe Watch Business

`/ravaluxe` ab `ravaluxe.com` ke stats ke saath watch business ka poora manual workflow deta hai: **Dashboard, Orders, Products, Sourcing, Purchases, Content, Ads, Reports, Settings**.

- **Pehle ek baar SQL chalayein** — Supabase Dashboard > apna project > **SQL Editor** mein `supabase/migrations/20261230_ravaluxe_watch_business.sql` ka poora content paste karke **Run** karein. Ye nayi `ravaluxe_*` tables banata hai, purane `tasks`, `aashi_memories`, `aashi_reminders` ko chhua nahi jata, aur private storage bucket `ravaluxe-media` bhi banata hai. Migration chalane se pehle `/ravaluxe` par Urdu setup card dikhega (koi fake data nahi).
- **Orders aur customers** — WhatsApp/manual orders, advance, items, customer history, delivery/return/reattempt status, courier costs aur packing. Order status badalne par stock/accounting rules lagte hain; order pehle confirm hota hai phir stock reserve/adjust hota hai. Default packing snapshot Rs 139 per order hota hai (settings se change ho sakta hai), petrol/extra trip cost per watch allocate hoti hai.
- **Products aur stock** — watch cost, suggested price (default 40% markup, sirf guidance), stock-first vs order-first, available/damaged/with supplier breakdown, stock add/adjust aur damage/return actions. Suggested price net profit nahi hai; actual profit order ki asli costs se nikalta hai.
- **Sourcing aur purchases** — supplier directory, sourcing inbox, purchase trips + items, aur order-first products sirf supplier confirmation/purchase ke baad stock mein aate hain.
- **Content aur WooCommerce** — AI se listing/content drafts sirf **confirmed facts** se bante hain; missing facts “Confirm karna hai” flag hote hain. Draft approve karke channel listing banai jati hai. WooCommerce official API se product **draft** banana/update karna aur alag explicit button se **publish** karna available hai, lekin har action confirmation ke baad hota hai; koi auto-publish/auto-message/auto-price-change nahi. SKU pehle se maujood ho to duplicate banane ke bajaye confirmation ke baad usi product ko update karta hai; live product update ke liye alag confirmation chahiye.
- **PostEx official API** — `POSTEX_API_TOKEN` set ho to Settings mein PostEx connection status aur pickup addresses load hote hain. Orders tab ke order details mein “PostEx se book karein” modal pickup address, customer phone (03xxxxxxxxx), city (PostEx operational cities se match), address aur COD verify karta hai; booking sirf required confirmation checkbox ke baad hoti hai aur duplicate tracking number wale order block hote hain. Booking ke baad courier `PostEx`, tracking number aur booking date order mein save hote hain; order status khud nahi badalta. Booked shipment ke liye “PostEx tracking check karein” read-only status/history dikhata hai — stock/payment/order status change nahi hote. Token na ho to manual PostEx portal workflow rehta hai.
- **Ads aur reports** — campaign records + ad spend/petrol allocations orders ke saath link hote hain; reports date range (today/7d/30d/month/last month/all) ke saath delivered sales, final profit (sirf complete delivered orders), incomplete delivered orders, pipeline estimate, status counts, channel/product/campaign breakdown aur CSV export deti hain.
- **Media aur AI image** — photos/videos private Supabase bucket `ravaluxe-media` mein save hote hain; signed URLs 6 ghante ke liye bante hain. Max 100 MB per file (JPG/PNG/WEBP/GIF/MP4/MOV/WEBM). `FAL_KEY` (recommended) ya `OPENAI_API_KEY` set ho to product media section mein AI image generate ya uploaded JPG/PNG/WEBP photo edit kiya ja sakta hai (size/quality/usage ke saath). Fal default: auto/low/medium `fal-ai/flux/schnell`, high `fal-ai/flux/dev`, edit `fal-ai/flux-pro/kontext`. AI photo hamesha **Not approved** `edited` media hoti hai; approve karne tak public listing/WooCommerce mein use nahi hoti. Har AI image ka prompt/provider/model notes mein save hota hai.
- **Backup / restore** — Settings se JSON backup download, CSV exports (sales/purchases/ads). Restore sirf `ravaluxe` format ki JSON, 25 MB tak, aur typed `RESTORE` confirmation ke baad chalta hai. CSV import abhi nahi hai.
- **Manual / Not connected** — PostEx aur AI image generation official APIs tab active hote hain jab server env keys set hon; warna UI manual workflow aur “Not connected” status dikhata hai. Publer, social/Daraz/OLX aur Meta Ads manual hain. Customer ko khud message nahi jata, live prices/listings/ads khud change nahi hote.
- **WooCommerce permissions** — pehle jaise read-only keys stats ke liye kaafi hain. `/ravaluxe` se official Woo draft/publish use karna ho to REST API key ki permission **Read/Write** honi chahiye (warna 401/403 aayega). Write access live site ke products update/publish kar sakti hai, is liye ye optional hai — na chahiye to manual workflow use karein aur keys Read par rakhein.

## Android APK (poora Kaam OS)

APK repo mein `public/aashi-reminders.apk` par mojood hai aur deploy ke baad `https://kaam-os-v1.vercel.app/aashi-reminders.apk` se download hota hai (`/memories` page par button bhi hai).

- **Poora app + future updates** — APK ke andar full-screen WebView `https://kaam-os-v1.vercel.app` kholta hai, is liye website ke sab features (Aashi, tasks, projects, Burraq, Ravaluxe, Custom Products, Memory & Reminders, Settings) APK mein hain. Website par naya deploy hone par APK khud naya version dikhata hai; APK dobara build sirf native changes ke liye zaroori hai.
- **Native reminders** — background foreground service, JobScheduler, exact alarms, boot receiver, notification Done action aur Urdu TTS native Android mein hain; website ka web reminder banner APK ke andar duplicate nahi hota.
- **Background wake word (APK 1.4+)** — `/aashi` page par **Background wake word** card ON karein. Jab Kaam OS background mein ho ya screen lock ho, native foreground service (microphone type) “Aashi” sun kar command leti hai, `/api/assistant` se jawab leti hai aur native Urdu TTS/audio se sunati hai. App khule hue yeh listening pause rehti hai taake foreground Aashi se takraye na; wapas aane par foreground voice sambhal leti hai. Notification **“Aashi background mein sun rahi hai”** par **Band karein** se OFF ho jati hai; logout par bhi band ho jati hai. Phone restart ke baad app ek baar kholna hoga. Yeh battery, microphone aur internet use karti hai; kuch OEM/device screen-off par mic ya service band kar sakte hain, is liye Xiaomi/Redmi/Realme/Oppo/Vivo par Autostart aur Battery optimization allow karein aur apne phone par zaroor test karein.
- **Voice** — APK ke andar Aashi ka mic native Android `SpeechRecognizer` se chalta hai (WebView ka Web Speech API use nahi hota); pehli baar mic permission allow karein. APK 1.3+ mein silence/end-of-speech hints set hain taake baat khatam hone par result jaldi mile, aur wake ke baad spoken ACK ke baghair foran agli sunwai shuru hoti hai. Background wake word ke liye device par Google speech recognition service aur internet zaroori hai.
- **Gallery, camera aur downloads (APK 1.2+)** — Ravaluxe media upload par tap karne se “Gallery / files se chunein”, “Camera se photo khinchein” aur “Camera se video banayein” options milte hain; JSON backup restore ke liye system file picker khulta hai. Camera se li gayi photo/video phone gallery mein bhi save hoti hai. Backup JSON aur CSV export download ho kar phone ke **Downloads** folder mein save hote hain (Android 8/9 par storage permission maangi jayegi; deny karne par app ke Download folder mein save hoga).

1. Phone par **Settings > Security > Unknown sources / Install unknown apps** allow karein (browser/file manager jo APK khole).
2. APK install/update karein — **Kaam OS** (Android 8.0 ya naya; package `com.uzair.aashi.reminders`). Purani **Aashi Reminders**/Kaam OS APK ke upar seedha install ho jata hai; same package aur debug signature hai.
3. App khulte hi Kaam OS ka **login page** aayega. Wahi **App password** daalein jo website par use karte hain (password save nahi hota; login cookie browser/WebView mein aur signed token native reminders ke liye device par 30 din rehta hai).
4. Pehli baar login ke baad **Reminder Settings** khud khulega. **Reminders ON karein** aur jo permissions maangein wo allow karein:
   - **Microphone** (Aashi voice aur background wake word ke liye)
   - **Notifications** (Android 13+; reminders aur background listening notification ke liye)
   - **Alarms & reminders / Exact alarms** (Android 12+; is ke baghair phone sleep mein reminder late aa sakta hai)
   - **Battery optimization band** (Android ko app background mein rokne se roke)
   - Xiaomi/Redmi/Realme/Oppo/Vivo par **Autostart / Background activity** bhi allow karein
5. **Background wake word ON karein** — Kaam OS mein **Aashi** page kholein aur **Background wake word** card ka switch ON karein. Agar mic ya notifications permission baqi ho to app usi waqt maangega; dono allow karein. ON hone ke baad card ka status batata hai ke background listening chal rahi hai ya app khule hue paused hai. App ko background karke ya screen lock karke **“Aashi”** bol kar test karein; ongoing notification **“Aashi background mein sun rahi hai”** dikhegi.
6. Reminder Settings baad mein bhi khol sakte hain: Kaam OS mein **Memory & Reminders** page par **Reminder settings kholein** button, ya ongoing notification par **Reminders settings** action.
7. App ke ongoing notifications — “Kaam OS reminders on hain” aur (agar ON ho) “Aashi background mein sun rahi hai” — band na karein jab tak yeh features chahiye hon. Background listening ko kabhi bhi notification ke **Band karein** action ya `/aashi` card ke switch se OFF kar sakte hain. Kaam OS mein logout karne par native reminders aur background listening dono ruk jate hain; dobara login karne par reminders (agar ON tha) khud resume hote hain, background wake word ko phir ON karna hoga.

Kaise chalta hai: app ON hone par reminder foreground service har 30 second mein server se pending reminders sync karti hai, JobScheduler har 15 minute par backup sync karta hai, exact AlarmManager alarm har reminder ke liye lagta hai, phone restart par BootReceiver alarms dobara set karta hai, aur alarm par notification + Urdu TTS awaaz (agar phone TTS mein Urdu voice ho to; warna default voice) chalti hai. Notification par **Done** dabane se reminder server par done ho jata hai.
Background wake word ON ho aur app background/screen lock ho to native microphone foreground service wake mode mein sunna shuru karti hai; “Aashi” sunte hi command mode mein aati hai, jawab server se leti hai aur native audio/TTS se sunati hai. App wapas foreground mein aane par yeh service pause ho jati hai aur foreground Aashi voice sambhal leti hai. Phone restart ke baad background wake word ke liye Kaam OS ek baar kholna hoga.

Note: yeh debug-signed, sideload ke liye personal APK hai (Play Store ke liye nahi). Iska server URL `android/app/src/main/java/com/uzair/aashi/reminders/AppConfig.java` mein `https://kaam-os-v1.vercel.app` hai. APK dobara build karni ho to Android Studio (JDK 17) se `android/` project khol kar assembleDebug karein, ya (JDK 17 aur Android SDK 34 set hona chahiye):
```powershell
cd android
.\gradlew.bat assembleDebug
# phir copy karein:
Copy-Item app\build\outputs\apk\debug\app-debug.apk ..\public\aashi-reminders.apk -Force
```

## Zaroori baatein (security)

- `.env.local` mein asli secrets hain. Ye file `.gitignore` mein hai — **kabhi GitHub par upload na karein**.
- Kisi bhi key ko **`NEXT_PUBLIC_` prefix kabhi na lagayen**; warna wo browser mein chali jayegi.
- Ravaluxe stats ke liye **read-only** WooCommerce keys kaafi hain. Official Woo draft/publish use karna ho to hi **Read/Write** key banayen; write key live site ke products badal sakti hai.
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
| `WOOCOMMERCE_CONSUMER_KEY` | WordPress admin > WooCommerce > Settings > Advanced > REST API (stats ke liye Read; official draft/publish ke liye Read/Write) | Ravaluxe orders/Woo integration ke liye |
| `WOOCOMMERCE_CONSUMER_SECRET` | Upar wali key ke saath | Ravaluxe orders/Woo integration ke liye |
| `POSTEX_API_TOKEN` | PostEx merchant API access token (server-only) | PostEx official booking/tracking ke liye |
| `POSTEX_BASE_URL` | Default `https://api.postex.pk` | Nahi |
| `POSTEX_PICKUP_ADDRESS_CODE` | Default pickup address code; na ho to booking modal account se list karta hai | Nahi |
| `FAL_KEY` | Fal.ai API key (server-only, recommended): https://fal.ai/dashboard/keys | AI image generate/edit ke liye |
| `FAL_IMAGE_MODEL` | Optional override: sab generation ke liye ek model | Nahi |
| `FAL_IMAGE_HIGH_MODEL` | Default `fal-ai/flux/dev` (high quality) | Nahi |
| `FAL_IMAGE_EDIT_MODEL` | Default `fal-ai/flux-pro/kontext` | Nahi |
| `FAL_BASE_URL` | Default `https://fal.run` | Nahi |
| `IMAGE_AI_PROVIDER` | `fal` ya `openai`; dono keys hon to default Fal | Nahi |
| `OPENAI_API_KEY` | Optional OpenAI fallback (server-only) | Nahi (agar Fal use ho raha ho) |
| `OPENAI_IMAGE_MODEL` | Default `gpt-image-2.6-flare` | Nahi |
| `OPENAI_BASE_URL` | Default `https://api.openai.com/v1` | Nahi |
| `GA4_PROPERTY_ID` | GA4 Admin > Property settings (numbers wali ID) | Visitors ke liye |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Google Cloud service account JSON ka `client_email` | Visitors ke liye |
| `GOOGLE_PRIVATE_KEY` | Usi JSON ka `private_key` | Visitors ke liye |
| `GOOGLE_SHEET_ID` | Optional: order ledger Sheet ID; default order Sheet code mein set hai | Nahi |
| `GOOGLE_SHEETS_WEBAPP_URL` | Apps Script Web App ka `/exec` URL (`scripts/aashi-google-sheets.gs`) | Sheet writes, follow-up log aur PostEx booking ke liye |
| `GOOGLE_SHEETS_WEBAPP_SECRET` | Wahi `SHARED_SECRET` jo Apps Script mein set kiya (server-only) | Sheet writes, follow-up log aur PostEx booking ke liye |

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

### 4. Ravaluxe orders — WooCommerce keys

`ravaluxe.com` WordPress + WooCommerce par hai. Stats/orders ke liye:
1. WordPress admin (`https://ravaluxe.com/wp-admin`) mein login karein.
2. **WooCommerce > Settings > Advanced > REST API > Add key**.
3. Description: `Aashi stats`; User: apna admin user. Sirf stats chahiye to **Permissions: Read** rakhein. `/ravaluxe` se official Woo **draft/publish** bhi karna ho to **Read/Write** chunein (ye live site products badal/publish kar sakta hai).
4. **Generate API key** → `Consumer key` (`ck_...`) aur `Consumer secret` (`cs_...`) copy karein.
5. `.env.local` mein:
   ```env
   WOOCOMMERCE_CONSUMER_KEY=ck_...
   WOOCOMMERCE_CONSUMER_SECRET=cs_...
   ```
   `WOOCOMMERCE_URL` default `https://ravaluxe.com` hai, badalne ki zaroorat nahi.
6. Vercel env vars mein bhi add karein aur redeploy karein.

> WordPress admin access kisi aur ke paas ho to unse keys mangwa lein. Keys chat mein paste na karein. Read/Write key tabhi banayen jab aap `/ravaluxe` se draft/publish khud control karna chahte hon.

### 5. PostEx aur AI image keys (optional, server-only)

**PostEx official API:**
1. PostEx merchant account se API token lein (support/merchant panel se).
2. `.env.local` mein:
   ```env
   POSTEX_API_TOKEN=your-postex-api-token
   # Optional:
   # POSTEX_BASE_URL=https://api.postex.pk
   # POSTEX_PICKUP_ADDRESS_CODE=your-pickup-address-code
   ```
3. `POSTEX_PICKUP_ADDRESS_CODE` na dein to booking modal PostEx account ke pickup addresses load karke chunne deta hai. PostEx account mein kam az kam ek pickup address aur operational delivery city honi chahiye.
4. Booking real shipment banati hai aur sirf confirmation checkbox ke baad chalti hai; tracking check read-only hai. Token/keys kabhi browser ya chat mein share na karein.

**AI image generation/edit (Fal.ai recommended):**
1. https://fal.ai/dashboard/keys par login karke API key banayein aur dashboard se credits/billing check karein. Key server-only rakhein.
2. `.env.local` mein:
   ```env
   FAL_KEY=...
   # Optional:
   # FAL_IMAGE_MODEL=fal-ai/flux/schnell
   # FAL_IMAGE_HIGH_MODEL=fal-ai/flux/dev
   # FAL_IMAGE_EDIT_MODEL=fal-ai/flux-pro/kontext
   # FAL_BASE_URL=https://fal.run
   # IMAGE_AI_PROVIDER=fal
   ```
3. Defaults: auto/low/medium generation `fal-ai/flux/schnell` (approx $0.003/MP), high generation `fal-ai/flux/dev` (approx $0.025/MP), aur edit `fal-ai/flux-pro/kontext` (approx $0.04/image). Fal pricing badal sakti hai; dashboard check karein. `FAL_IMAGE_MODEL` set ho to wo sab generation ke liye use hota hai.
4. Product media section mein AI image generate ya uploaded JPG/PNG/WEBP edit karein. Result **Not approved** rehta hai; approve karne ke baad hi listing mein use karein. Edit ke liye source photo ka 15-minute signed URL Fal ko diya jata hai.

**OpenAI fallback (optional):**
Agar Fal ki jagah OpenAI use karna ho to `OPENAI_API_KEY=sk-...` set karein (optional: `OPENAI_IMAGE_MODEL`, `OPENAI_BASE_URL`). Dono keys set hon to default Fal hai; `IMAGE_AI_PROVIDER=openai` se OpenAI force karein.

### 6. Ravaluxe visitors — GA4 + service account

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

1. Supabase Dashboard > **SQL Editor** mein dono migrations chalayein (agar abhi tak nahi chalayi): `supabase/migrations/20261227_aashi_memory_reminders.sql` aur `supabase/migrations/20261230_ravaluxe_watch_business.sql`.
2. Google Sheet orders likhne aur PostEx booking ke liye `scripts/aashi-google-sheets.gs` ko Apps Script Web App ke tor par deploy karein (upar **Aashi Google Sheet orders aur PostEx** section dekhein) aur `/exec` URL + `SHARED_SECRET` tayyar rakhein.
3. Vercel > apna project > **Settings > Environment Variables** kholein.
4. Ye variables add karein (Production + Preview dono):
   - `AI_API_KEY` (Sensitive)
   - optional: `AI_BASE_URL`, `AI_MODEL`, `TAVILY_API_KEY` (Sensitive), `AASHI_DEFAULT_CITY`, `AASHI_TTS_VOICE`
   - Google Sheet: `GOOGLE_SHEETS_WEBAPP_URL`, `GOOGLE_SHEETS_WEBAPP_SECRET` (Sensitive), optional `GOOGLE_SHEET_ID`
   - optional Ravaluxe: `WOOCOMMERCE_URL`, `WOOCOMMERCE_CONSUMER_KEY` (Sensitive), `WOOCOMMERCE_CONSUMER_SECRET` (Sensitive), `POSTEX_API_TOKEN` (Sensitive), `POSTEX_BASE_URL`, `POSTEX_PICKUP_ADDRESS_CODE`, `FAL_KEY` (Sensitive), `FAL_IMAGE_MODEL`, `FAL_IMAGE_HIGH_MODEL`, `FAL_IMAGE_EDIT_MODEL`, `FAL_BASE_URL`, `IMAGE_AI_PROVIDER`, `OPENAI_API_KEY` (Sensitive, optional), `OPENAI_IMAGE_MODEL`, `OPENAI_BASE_URL`, `GA4_PROPERTY_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` (Sensitive)
5. Values ke gird quotes na lagayen.
6. **Deployments > Redeploy** (three dots > Redeploy) dabayen — env changes sirf naye deployment par lagte hain.
7. Deploy ke baad live site kholein, login karein, **Aashi** tab par mic permission dein, phir kisi bhi section mein **“Aashi”** bol kar poochein: "Aaj mausam kaisa hai?" aur "Ravaluxe ke aaj ke orders batao". Aakhir mein **“Aashi so jao”** bol kar conversation band karein.
8. Memory/reminders test karein: **“Aashi, PostEx par book karna hai, sham 5 baje yaad dilana”** — jawab mein reminder save hona chahiye; phir `/memories` par reminder dikhega.
9. Google Sheet orders read-only test karein: kisi customer ya row ka order/tracking poochein; Aashi ko Sheet se jawab dena chahiye. Order add/update ya follow-up likhna **asli Sheet change** karta hai, is liye bina matlab ke test na karein. PostEx booking asli shipment banati hai; pehle `POSTEX_API_TOKEN` aur Sheet write setup confirm karein.
10. Ravaluxe test karein: `/ravaluxe` kholein, dashboard → order banayen → stock/product update check karein → Settings mein integration status dekhein. Agar setup card aaye to migration step dobara check karein.
11. Phone par `/memories` se Kaam OS APK **1.4** download/update karke login karein. Pehli baar Reminder Settings mein reminders ON karein; phir **Aashi** page par **Background wake word** ON karein aur app background/screen lock karke “Aashi” bol kar test karein.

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
- **“Memory & Reminders setup baqi hai”** — Supabase SQL Editor mein `supabase/migrations/20261227_aashi_memory_reminders.sql` chalayein; uske baad page refresh karein.
- **Reminder banate waqt “waqt guzar chuka hai”** — PKT mein future ka time dein (misaal “aaj sham 6 baje” ya “kal subah 9 baje”).
- **Android app mein reminder nahi aa raha** — Kaam OS mein **Memory & Reminders → Reminder settings kholein** se Reminders ON ho, Notifications + Alarm + Battery permissions allow hon, aur OEM Autostart allow ho. Reminder Settings mein “Abhi sync karein” dabayen; ongoing notification “Kaam OS reminders on hain” nazar aani chahiye. Phone par internet aur sahi PKT time zaroori hai.
- **Aashi Google Sheet orders nahi bata rahi** — Sheet sharing **Anyone with the link — Viewer** honi chahiye (warna public CSV read fail hota hai); `GOOGLE_SHEET_ID` ghalat na ho. Write tools ka `needs_setup` aana is ka matlab hai Apps Script URL/secret Vercel par set nahi ya redeploy nahi hua.
- **Aashi order save / follow-up Sheet log nahi hua** — `GOOGLE_SHEETS_WEBAPP_URL` (`/exec`) aur `GOOGLE_SHEETS_WEBAPP_SECRET` Vercel env mein add karke **Redeploy** karein; Apps Script mein `SHARED_SECRET` default `CHANGE_ME...` na ho, deployment access **Anyone** ho, aur script Sheet ke owner account se deploy ho. Agar follow-up reminder ban gaya lekin `sheet_logged:false` aaya to reminder Supabase mein mojood hai magar Sheet log nahi hua.
- **PostEx connected nahi / booking nahi hoti** — `POSTEX_API_TOKEN` server env mein add karke redeploy karein; booking ke liye Apps Script Sheet write setup bhi zaroori hai, order Sheet mein mojood ho, us par tracking na ho, aur confirmation PostEx + customer/row ke saath ho. Booking error/timeout ke baad khud dobara try na karein — pehle PostEx portal check karein.
- **Background wake word ON nahi hota / kaam nahi karta** — APK **1.4** install karein, **Aashi** page par card ON karein, Microphone + Notifications allow karein, aur ongoing notification **“Aashi background mein sun rahi hai”** ko Band na karein. Status card ka “App khule hue paused” hona normal hai: listening tab active hoti hai jab app background ya screen lock ho. OEM phone par Autostart + Battery optimization allow karein; phone restart ke baad Kaam OS ek baar kholein. Device par Google speech service aur internet zaroori hai. Agar notification action se band kiya tha to card dobara ON karein.
- **Background wake word screen lock/background par khud band ho jata hai** — Kuch OEM/Android builds background microphone ya foreground service ko restrict karte hain. Battery optimization se app ko unrestricted karein, Autostart allow karein, aur lock screen par notification ko ongoing rakhein. Yeh har phone par guarantee nahi; foreground Aashi aur reminders hamesha kaam karte rahenge.
- **APK install nahi ho raha** — Android 8.0+ chahiye; browser ko “Install unknown apps” permission dein. Yeh debug-signed personal APK hai. Purani Aashi Reminders/Kaam OS APK ke upar naya Kaam OS APK (version 1.4) seedha install ho jata hai (same package aur debug signature).
- **APK mein photo/video upload ya download kaam nahi kar raha** — Naya APK 1.4 install karein aur app ko poori tarah band karke dobara kholein. Ravaluxe media upload par Gallery/Camera options aane chahiye; backup/CSV download par notification aati hai aur file phone ke Downloads folder mein hoti hai. Android 8/9 par storage permission allow karein.
- **Android app “Session khatam” ya login fail** — App ke andar Kaam OS ke login page par wahi `APP_PASSWORD` use karein jo website par hai; password badalne par purane sessions (browser + app) logout ho jate hain, app mein dobara login karein. Native reminders naye login ke baad khud resume ho jate hain; background wake word ko phir ON karna hoga.
- **Android app mein Aashi mic kaam nahi kar raha** — Pehli baar Aashi on karte waqt Microphone permission allow karein; agar pehle deny kiya tha to phone Settings → Apps → Kaam OS → Permissions se Microphone allow karein. Voice recognition ke liye device par Google speech service aur internet zaroori hai. Background wake word ke liye `/aashi` card par status aur error message dekhein.
- **APK mein naya website feature nahi aa raha** — App poori tarah band karke dobara kholein (ya phone restart karein); WebView live site load karta hai, is liye internet chahiye. Native APK changes ke liye naya APK build/install zaroori hai.
- **`/ravaluxe` par setup card aa raha hai** — Supabase SQL Editor mein `supabase/migrations/20261230_ravaluxe_watch_business.sql` chalayein, phir page refresh karein. Purane tables/data ko koi nuqsan nahi hota.
- **Ravaluxe media upload fail / bucket error** — Supabase Storage mein `ravaluxe-media` bucket migration se banta hai; SQL poora chala tha confirm karein aur file 100 MB se chhoti + allowed type (JPG/PNG/WEBP/GIF/MP4/MOV/WEBM) rakhein.
- **WooCommerce 401/403 (Ravaluxe)** — stats ke liye key Read ho; draft/publish ke liye Read/Write chahiye. Keys galat/revoke hon to nayi key banayen; write key sirf tab use karein jab live changes khud karna hon.
- **Ravaluxe restore nahi ho raha** — sirf `ravaluxe` app ka JSON backup (25 MB tak) chale ga, aur confirmation box mein bilkul `RESTORE` likhna zaroori hai. CSV import support nahi hai, sirf export.

## Project structure

```text
src/
  app/
    layout.tsx              Root layout, font, Aashi metadata, manifest
    globals.css             Poori mobile-app design system + Aashi + Ravaluxe styles
    manifest.ts             PWA manifest (Aashi)
    page.tsx                / -> /dashboard ya /login
    login/                  Login page + login server action
    api/assistant/route.ts  Authenticated Aashi chat/tool API
    api/tts/route.ts        Authenticated Urdu Edge TTS audio endpoint
    api/auth/login/route.ts Mobile login -> signed bearer token (30 din, rate-limited)
    api/auth/mobile-token/route.ts  Cookie session -> native APK token handoff (AndroidBridgeSync)
    api/reminders/route.ts  Device sync: pending reminders (GET)
    api/reminders/[id]/route.ts  Reminder notified/done/cancelled (PATCH)
    api/ravaluxe/route.ts   Ravaluxe bootstrap (GET) + validated actions (POST)
    api/ravaluxe/upload/route.ts  Authenticated media upload to ravaluxe-media
    api/ravaluxe/integrations/route.ts  AI/Woo/Storage integration status (GET)
    api/ravaluxe/export/route.ts  JSON backup + CSV exports (sales/purchases/ads)
    (app)/                  Protected area (login zaroori)
      layout.tsx            Session check + AppShell
      actions.ts            Logout action
      dashboard/            Khulasa (Supabase stats + pending tasks)
      my-tasks/             Tasks page + add/edit/toggle/delete actions
      memories/             Memory & Reminders page + server actions
      aashi/                Aashi voice assistant page
      ravaluxe/             Ravaluxe watch business server page + setup card
      projects/ burraq/ custom-products/ settings/
  components/
    AashiClient.tsx         Voice-first /aashi setup page (no visible transcript) + BackgroundListeningCard
    aashi/AashiVoiceProvider.tsx  Global wake-word/standby, Web Speech API, TTS playback, local history, native visibility pause/resume
    aashi/BackgroundListeningCard.tsx  APK 1.4 background wake-word switch, status, permissions/battery guidance
    aashi/AashiGlobalVoice.tsx    Full-screen voice overlay + floating standby/off pill
    aashi/AashiOrb.tsx      Animated voice orb
    AppShell.tsx            Header + 5-tab nav; mounts provider + voice + ReminderWatcher + AndroidBridgeSync
    AndroidBridgeSync.tsx   Cookie session token native reminder app ko deta hai (AndroidApp.setSessionToken)
    AndroidAppCard.tsx      /memories par APK download ya in-app Reminder settings button
    MemoryBoard.tsx         Memory/reminder UI (add/delete/done/cancel)
    ReminderWatcher.tsx     Web due-reminder polling; APK mein native reminders ON hon to skip
    TasksBoard.tsx, LoginForm.tsx, BrandMark.tsx, Icons.tsx, etc.
    ravaluxe/               Workspace, tabs (dashboard/orders/products/sourcing/purchases/content/ads/reports/settings), shared UI + modals
  lib/
    auth.ts                 Password check + signed session cookie/bearer helpers
    memory.ts               Memories/reminders queries, PKT time, secret filtering
    supabase.ts             Server-only Supabase admin client
    tasks.ts                `tasks` table queries
    ravaluxe/
      constants.ts          Labels, tones, status groups, channel options
      types.ts              Ravaluxe DB/bootstrap/API types
      calculations.ts       PKT dates, pricing, packing, profit, reports, CSV helpers
      db.ts                 Bootstrap load, signed media URLs, setup errors
      actions.ts            Validated mutations, stock/order logic, backup restore
      backup.ts             JSON backup/restore checks
      integrations.ts       AI content, WooCommerce status/draft/publish, integration status
      postex.ts             Official PostEx booking/tracking client with retry-safe errors
    assistant/
      agent.ts              Aashi native-Urdu system prompt + memory/PKT/Sheet/PostEx context + tool loop
      tools.ts              Tool definitions/executor + delete/confirmation guards + memory/order/PostEx tools
      google-sheets.ts      Public CSV order ledger read + Apps Script webhook writes/follow-up log
      order-tools.ts        Order search/add/update/follow-up + PostEx status/track/confirm-gated booking
      voice.ts              Wake word, sleep phrase, speech text helpers
      android-speech.ts     Android WebView native SpeechRecognizer bridge adapter
      weather.ts            Open-Meteo weather (no key)
      search.ts             Tavily / DuckDuckGo / Mwmbl web search
      ravaluxe.ts           WooCommerce orders + GA4 visitors
scripts/
  aashi-google-sheets.gs  Apps Script Web App for Sheet order writes, follow-up tab/note, tracking save
supabase/
  migrations/
    20261227_aashi_memory_reminders.sql  New memory/reminder tables + RLS (supabase SQL Editor mein chalayein)
    20261230_ravaluxe_watch_business.sql  New ravaluxe_* tables + RLS + private ravaluxe-media bucket (supabase SQL Editor mein chalayein)
android/
  app/src/main/java/com/uzair/aashi/reminders/
    MainActivity.java       Full-screen WebView (Kaam OS) + AndroidApp/AndroidVoice bridges
    ReminderSetupActivity.java  Native Reminder Settings + first-run permissions guide
    AndroidAppBridge.java   session token / reminder settings / background-listening state and toggle
    AndroidVoiceBridge.java Session-safe SpeechRecognizer bridge for foreground Aashi voice
    WakeWordService.java   Background wake-word foreground service (mic, wake/command modes, TTS/audio, pause when app visible)
    WakeWordActionReceiver.java  Notification "Band karein" stop action for background listening
    ReminderService.java, AlarmScheduler.java, SyncManager.java, Prefs.java, ...  Native reminders + wake prefs/logout cleanup
public/
  icon.svg                  App icon / favicon (Aashi)
  aashi-reminders.apk       Downloadable full Kaam OS Android APK 1.4 (WebView + native reminders + background wake word + gallery/camera picker + downloads + faster voice)
```
