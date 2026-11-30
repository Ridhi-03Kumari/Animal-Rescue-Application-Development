# Study Guide: Animal Emergency Rescue App (Bengaluru)

Yeh guide aapke apne project ko andar se samajhne ke liye hai, **poori tarah Hinglish mein**. Jo bhi likha hai woh asli code padhkar likha gaya hai (backend aur mobile dono), aur backend ke tests chalakar check kiya gaya hai: **10 test files, sab pass**.

Is guide ka aakhri hissa (sections 16 se 21) project ke code ke baare mein nahi, **aage ki soch** ke baare mein hai: app kyun, scale kaise, sarkar tak kaise, popular kaise, gamification kaise.

> Purana (Oct 2026 wala, English + Hinglish) study.md git history mein safe hai: `git show 3cd6b4a:study.md`.

---

## Contents

0. [Is guide ko kaise padhein](#0-is-guide-ko-kaise-padhein)
1. [Project kya hai](#1-project-kya-hai)
2. [Badi tasveer](#2-badi-tasveer)
3. [Folder ka naksha](#3-folder-ka-naksha)
4. [Teen kirdaar](#4-teen-kirdaar)
5. [Poori kahani, step by step](#5-poori-kahani-step-by-step)
6. [Rescuer chunne ka hisaab aur escalation](#6-rescuer-chunne-ka-hisaab-aur-escalation)
7. [AI ka kaam: urgency aur photo check](#7-ai-ka-kaam-urgency-aur-photo-check)
8. [Backend ek-ek hissa](#8-backend-ek-ek-hissa)
9. [API endpoints](#9-api-endpoints)
10. [Database: MongoDB Atlas aur demo mode](#10-database-mongodb-atlas-aur-demo-mode)
11. [Mobile app ek-ek hissa](#11-mobile-app-ek-ek-hissa)
12. [Kya asli hai, kya abhi adhura](#12-kya-asli-hai-kya-abhi-adhura)
13. [Chalane ka tareeka aur dikkatein](#13-chalane-ka-tareeka-aur-dikkatein)
14. [Testing](#14-testing)
15. [Mentor pooche to](#15-mentor-pooche-to)
16. [App kyun, website kyun nahi?](#16-app-kyun-website-kyun-nahi)
17. [App ko scale kaise karein](#17-app-ko-scale-kaise-karein)
18. [Sarkar aur citizens tak kaise pahunchein](#18-sarkar-aur-citizens-tak-kaise-pahunchein)
19. [App ko popular kaise banayein](#19-app-ko-popular-kaise-banayein)
20. [Gamification kaise karein](#20-gamification-kaise-karein)
21. [Agle 90 din ka plan](#21-agle-90-din-ka-plan)
22. [Chhota shabdkosh](#22-chhota-shabdkosh)

---

## 0. Is guide ko kaise padhein

- **Bilkul naye ho:** section 1, 2, 4 padho, phir seedha **section 5** (poori kahani). Wahi project ka dil hai.
- **Code samajhna hai:** section 8 aur 11 mein har hisse ka kaam likha hai.
- **Viva ya presentation hai:** section 12 (kya adhura hai) aur 15 (sawaal-jawaab) zaroor padho. Imaandari se bataya hua adhura kaam, chhupaye hue adhure kaam se hamesha behtar lagta hai.
- **Soch aage ki chahiye** (investors, mentor, government): sections 16 se 21.
- Jahan **"exact"** likha hai, woh number code se aaya hai (jaise 5 second, 15 minute). Jahan **"example"** likha hai, woh sirf samajhane ke liye hai.

---

## 1. Project kya hai

Socho aap Bengaluru ki sadak par ho aur ek kutta ghayal pada hai. Aapko nahi pata kise phone karein. Phone kar bhi do to pata nahi chalta ki koi aa raha hai ya nahi.

Yeh app is problem ko ek jagah hal karta hai. Poora kaam is tarah hota hai:

1. **Aap report karte ho:** photo, GPS location, jaanwar ka type, aur chhota sa description.
2. **Server photo jaanchta hai:** AI dekhta hai ki photo sach mein kisi asli jaanwar ki hai, internet se uthayi hui ya AI se banayi hui nahi.
3. **Server AI se poochta hai** ki case kitna urgent hai: LOW, MEDIUM ya HIGH.
4. **Server sabse sahi rescuer dhoondta hai:** jo paas ho, free ho, aur us jaanwar ko sambhal sake.
5. **Rescuer ke phone par alert aata hai.** Rescuer Accept ya Decline karta hai.
6. **Aap app mein dekh sakte ho** ki rescue kahan tak pahuncha (On the way, Reached, Picked up...), aur map par rescuer chalta hua dikhta hai.
7. **Rescue khatam hone par** jaanwar ka permanent record aur ek **QR code** ban jata hai.
8. Agar koi rescuer jawaab hi na de, to case **apne aap agle rescuer ko** jata hai, aur aakhir mein **coordinator** ke paas.

Pehla version sirf **Bengaluru** ke liye hai. Team: Ridhi Kumari aur Nidhi Sharma. Mentor: Rohit Gupta Sir. Project ka poora plan `final animal prd.pdf` (PRD) mein hai.

---

## 2. Badi tasveer

```
 Phone app (mobile/)  <------ HTTP + Socket.IO ------>  Backend (animal-rescue-backend/)
 Citizen | Rescuer | Coordinator                         Express API + rules + live server
                                                                 |
                       +-----------------+----------------------+-------------------+
                       |                 |                      |                   |
                 MongoDB Atlas      Gemini AI            Cloudinary          Firebase FCM
                 (ya demo mode)   (urgency + photo)     (photo storage)     (push alerts)
```

| Hissa | Kahan | Kis se bana |
|---|---|---|
| Mobile app | [mobile/](mobile/) | React Native + Expo (SDK 57) |
| Backend | [animal-rescue-backend/](animal-rescue-backend/) | Node.js + Express + Mongoose + Socket.IO |
| Database | MongoDB Atlas (cloud) | ya demo mode (memory + ek file) |
| AI | Google Gemini | urgency (text) aur photo check (vision) |
| Photo storage | Cloudinary | dev mein local `public/uploads` |
| Push alerts | Firebase Cloud Messaging | credentials aur native build chahiye |
| Maps | Google Maps (`react-native-maps`) | API key aur dev build chahiye |

**Do alag servers chalte hain** (yeh aksar confuse karta hai):

| | Port | Kaam |
|---|---|---|
| **Backend** (Node.js + Express) | **5000** | Data aur logic: login, report, rescuer chunna, AI, database |
| **Metro** (Expo dev server) | **8081** | Sirf app ka **code** phone tak pahunchana (development mein) |

Metro ko "delivery truck" samjho (code laata hai), backend ko "kitchen" (asli kaam yahin). Final APK mein Metro nahi hota, par backend hamesha chahiye.

**Node.js vs Express:** Node.js engine hai (JavaScript ko browser ke bahar chalata hai), Express uske upar ki library hai (routes aur API aasaan banati hai). `server.js` mein Node ka `http.createServer(app)` hai, `app.js` mein Express hai. Dono ko jodne se ek hi port 5000 par API aur Socket.IO dono chalte hain.

---

## 3. Folder ka naksha

```
Animal-Rescue-Application-Development/
|-- README.md                  project ka plan + setup
|-- study.md                   yeh file
|-- final animal prd.pdf       PRD: poora requirement document
|-- animal-rescue-backend/     KITCHEN (server)
|   |-- server.js              server chalu karne wali pehli file
|   |-- package.json           libraries + commands (start, dev, test, seed)
|   |-- .env.example           secret settings ka namuna (asli .env git mein nahi)
|   |-- data/dev-store.json    demo mode ka saved data (khud banta hai, git mein nahi)
|   |-- public/uploads/        dev mein photos (git mein nahi)
|   |-- scripts/seedRescuers.js   MongoDB mein nakli rescuers + citizen + coordinator
|   |-- src/
|   |   |-- app.js             Express app: security, routes, errors
|   |   |-- socket.js          live (real-time) system
|   |   |-- config/            db, jwt, cloudinary, firebase
|   |   |-- middleware/        auth, rateLimiter, validation, upload, errorHandler
|   |   |-- routes/            11 files: kaun sa address kis controller ko
|   |   |-- controllers/       9 files: har address ka asli kaam
|   |   |-- services/          5 files: dimaag wale bade kaam
|   |   |-- models/            6 files: data ka dhancha
|   |   |-- utils/             5 files: devStore, distance, pagination, rescuerLookup, checkedPhoto
|   |   `-- data/emergencyContacts.js   Bengaluru ke 7 helpline
|   `-- tests/                 10 test files + runAllTests.js
`-- mobile/                    PHONE APP
    |-- App.js, index.js       app ki shuruaat
    |-- app.json, app.config.js   Expo settings (maps key yahin se)
    |-- .env                   EXPO_PUBLIC_API_URL (backend ka address)
    `-- src/
        |-- navigation/RootNavigator.js   kaun si screen kab dikhani hai
        |-- context/SessionContext.js     kaun login hai (yaad rakhta hai)
        |-- screens/shared/       3: Welcome, Auth, ForgotPassword
        |-- screens/citizen/      7: Home, ReportEmergency, ReportSubmitted, CaseTracking,
        |                            MyReports, EmergencyContacts, Adoption
        |-- screens/rescuer/      6: Home, RescueRequest, ActiveRescue, AnimalQr, Profile, History
        |-- screens/coordinator/  7: Home, EscalatedCases, ActiveCases, CaseDetail,
        |                            RescuerSelection, Rescuers, Profile
        |-- components/           7: AppButton, Doodles, Heading, RescueMapView,
        |                            ScreenBackground, ScreenHeader, SegmentedNav
        |-- services/             9: api, socket, notifications, location, storage,
        |                            dedupe, notify, rescuerErrors, mockTriage
        |-- utils/coordinates.js  map ke liye coordinate ka hisaab
        |-- data/adoptablePets.js purana sample data
        `-- theme.js, responsive.js   rang, font, screen ke hisaab se size
```

Dhyan rakho ki **do `data/` folder** hain: `animal-rescue-backend/data/` (demo ka saved data, git mein nahi) aur `src/data/` (code ke andar ke helpline numbers).

---

## 4. Teen kirdaar

**Citizen (ya Guest)**
- Bina login ke bhi report kar sakta hai (Guest).
- Photo, location, jaanwar ka type bhejta hai; report ko track karta hai; emergency numbers dekhta hai; adoption ke liye jaanwar dekhta hai aur request bhejta hai.
- Login karne par "My Reports" mein apni saari reports milti hain.

**Rescuer**
- Sirf login ke baad. Alerts dekhta hai, Accept ya Decline karta hai, **Online/Busy** switch karta hai.
- Active rescue mein status aage badhata hai, medical notes likhta hai, reporter ko call kar sakta hai, rescue complete karta hai.
- Profile aur History dekhta hai.
- Ek samay mein **ek hi rescue**.

**Coordinator / Admin**
- Control room wala insaan. Ab iske liye **mobile app mein 7 screens** hain.
- Dashboard stats (total, escalated, active, completed, available rescuers), atke hue cases, haath se rescuer assign karna, rescuer directory.
- Is account ko public sign-up se nahi banaya ja sakta, sirf `npm run seed` se (ya database mein seedha).

**Role ka niyam:** app mein har role ki **alag screens ki list** hai ([RootNavigator.js](mobile/src/navigation/RootNavigator.js)). Citizen ke andar rescuer ka koi screen exist hi nahi karta. Sirf screen chhupana kaafi nahi, isliye **server bhi har protected address par role check karta hai** (galat role ko `403`).

---

## 5. Poori kahani, step by step

Ek example: **Ananya** (citizen) Indiranagar ki 100 Feet Road par ek ghayal kutta dekhti hai. **Rajesh** ek rescuer hai. Neeche **MongoDB mode** (poora flow) ki kahani hai. Demo mode ka fark aakhir mein hai.

### Step 1. App khulti hai
1. `App.js` do fonts load karta hai (Cormorant SC, Caveat). Tab tak spinner dikhta hai.
2. `SessionProvider` phone se saved login (token + profile) padhta hai.
3. `RootNavigator` dekhta hai: login nahi to Welcome; rescuer to rescuer screens; coordinator to coordinator screens; baaki citizen screens.

### Step 2. Welcome aur login
- **"I am a Citizen"** seedha report karne deta hai, bina account ke.
- Login screen par role chuna jata hai. Galat darwaze se ghusne par saaf message milta hai ("This is a rescuer account...").
- **Forgot password:** phone daalo, reset code lo, naya password daalo. Code **15 minute** chalta hai, ek baar hi use hota hai. (Production mein SMS gateway chahiye, neeche section 12.)

### Step 3. Report form (photo sabse pehle)
1. Ananya **camera** ya **gallery** se photo leti hai.
2. App photo ko **turant server par bhejti hai** (`POST /upload`). Server AI se jaanchta hai ki photo asli jaanwar ki hai ya nahi (section 7).
3. **Pass hui** to photo store hoti hai (Cloudinary, ya dev mein local) aur ek URL milta hai. **Fail hui** (selfie, screenshot, internet ki photo, AI-banayi hui) to "Invalid image" aur wajah dikhti hai, aur naya photo maangti hai.
4. Agar **check chal hi na paye** (net slow, AI service down), to "Try again" ya "photo ke bina bhejo" ka option aata hai. Emergency kabhi atakti nahi.
5. Phir jaanwar ka type chunna, description likhna (optional), aur **"Get my current location"**. Address phone ke geocoder se, aur wo na chale to OpenStreetMap se aata hai.

### Step 4. Submit dabana
- App `POST /reports` bhejti hai. Isme ek **`clientRequestId`** hoti hai (har form ki ek unique chaabi), aur sirf **checked photo ka URL** jata hai.
- `sendingRef` double-tap rokta hai. Report ka timeout **30 second** hai kyunki AI aur dispatch mein time lagta hai.
- Agar net toot jaye aur Ananya dobara Submit dabaye, to wahi chaabi phir jaati hai, aur server **purana case hi wapas deta hai**, naya nahi banata.

### Step 5. Server report ko sambhalta hai ([reportController.js](animal-rescue-backend/src/controllers/reportController.js))
1. `reportLimiter` (25 reports har 15 minute, har IP se) → `reportValidation` → `optionalProtect` (guest ya citizen pehchano).
2. Zaroori cheezein check: `animalType`, `latitude`, `longitude`.
3. **Photo ka address** check: sirf wahi URL chalega jo upload route ne banaya ho (`isCheckedPhotoUrl`). Koi bhi aur link ya phone ka path **refuse**.
4. **Duplicate check** (ek time par ek hi kaam, `withLock`): chaabi se, ya chaabi na ho to "same insaan + same jaanwar + same text + 100 meter ke andar + pichhle 5 minute".
5. **AI urgency** (text se): LOW, MEDIUM ya HIGH + safe salaah (section 7).
6. **Case save** (timeline mein pehli entry: "reported").
7. **Dispatch** (sirf tab jab MongoDB juda ho): sabse achha rescuer chuna jata hai (section 6).
8. Socket par "case_created" event, aur app ko `201` jawab.

### Step 6. Rescuer ko alert
- Case `assigned` ho jata hai. **Escalation** ka ek record banta hai (status `pending`, 5 minute baad ki `expiresAt`).
- **Push notification:** agar Firebase configure hai aur rescuer ke paas FCM token hai, to asli push jata hai. Warna sirf server ke console mein print hota hai.
- Rescuer ka app **har 8 second** mein `GET /dispatch/nearby` poochta hai, to alert list mein bhi dikh jata hai. Push tap karne par seedha `RescueRequest` screen khulti hai.

### Step 7. Rajesh Accept karta hai
- `POST /dispatch/:id/accept`. Server check karta hai: login rescuer hai? case usi ko assigned hai? pehle se koi active rescue to nahi?
- Case `accepted` ho jata hai, Rajesh **busy** (`available: false`, `activeCaseId`), escalation `accepted`, aur **response time second mein save** hota hai (analytics ke kaam aayega).

### Step 8. Live tracking
- `ActiveRescue` screen **Socket.IO** se case ke "room" mein judti hai.
- Jab tak status `accepted` se `animal_picked_up` ke beech ho, rescuer ka phone **lagbhag har 5 second** GPS bhejta hai (agar 5 meter se kam hile to nahi, par 15 second mein ek baar zaroor).
- Server us case ke room mein location phailata hai, aur Ananya ke phone par **map par rescuer ka marker** chalta dikhta hai. Server har room mein jaane se pehle **JWT aur role check** karta hai (citizen sirf apna case, rescuer sirf apna assigned case).
- Agar socket toot jaye, to app apne aap **har 6 second ka polling** shuru kar deti hai.

### Step 9. Status ki seedhi
Rescuer ek-ek kadam aage badhata hai:

`reported → assigned → accepted → on_the_way → reached_location → animal_picked_up → at_shelter → treatment_started → completed` (ya `cancelled`)

Niyam ([caseController.js](animal-rescue-backend/src/controllers/caseController.js)):
- Sirf **assigned rescuer** badal sakta hai.
- **Accept** sirf Accept button se hota hai, status se nahi.
- **Peeche** nahi ja sakte, **reopen** nahi kar sakte.
- Ek hi status do baar (double-tap) kuch nahi badalta.
- Har badlav ka **timestamp, note aur kisne badla** timeline mein jata hai.

### Step 10. Complete hone par
- Rescuer **free** ho jata hai aur uska `completedCasesCount` +1.
- Case ki baaki pending escalations `cancelled`.
- **Animal record** banta hai (type, photo, jagah, tareekh, notes) aur ek **QR code image** (`qrcode` library se).
- Rescuer seedha **QR screen** par jata hai.

### Agar koi Accept na kare
1. Rescuer 1 ne decline kiya, ya **5 minute** mein jawab nahi diya → agla best rescuer.
2. Zyada se zyada **3 koshish**.
3. Phir case `reported` par wapas, timeline mein "escalated_to_coordinator", aur coordinator ke dashboard mein "Escalated Cases" mein aata hai.
4. Coordinator **haath se** rescuer chunta hai (`RescuerSelection` screen → `POST /coordinator/cases/:id/assign`).

### Demo mode mein fark
Agar MongoDB nahi juda, to **auto dispatch nahi chalta** (`reportController` mein `isDbConnected()` ki shart hai). Report `reported` rehti hai aur **har rescuer ko khula case dikhta hai**. Baaki sab (login, report, accept, status, QR) chalta hai.

### Yaad rakhne wale numbers (exact, code se)

| Cheez | Number |
|---|---|
| AI urgency ka intezaar | 5 second |
| Photo check, ek koshish / poora | 8 second / 20 second (ek retry ke saath) |
| App ka report timeout / upload timeout | 30 second / 45 second |
| Rescuer ko jawab dene ka time | 5 minute (`ESCALATION_TIMEOUT_MS=300000`) |
| Background escalation checker | har 15 second |
| Atka hua "processing" lock theek karna | 2 minute baad |
| Zyada se zyada dispatch koshish | 3 |
| Rescuer ki max doori (score mein) | 50 km |
| Live location | lagbhag har 5 second |
| Citizen tracking polling (socket na ho to) / rescuer home | 6 second / 8 second |
| Login token / password reset token | 7 din / 15 minute |
| Rate limit: login, report, upload, triage | 30, 25, 30, 35 har 15 minute har IP se |

---

## 6. Rescuer chunne ka hisaab aur escalation

Code: [dispatchService.js](animal-rescue-backend/src/services/dispatchService.js).

**Pehle chhaanta jata hai:** sirf woh rescuer jo `available: true` hon, jinka `activeCaseId` khali ho, aur jinhe is case mein pehle alert na gaya ho.

**Phir score (1.0 mein se):**

| Cheez | Weight | Kaise |
|---|---|---|
| Doori | 40% | Jitna paas utna zyada. 50 km ya zyada = 0. |
| Availability | 30% | Online aur free. |
| Jaanwar ka type | 20% | Kya rescuer ki `animalsHandled` list mein hai? |
| Pichhla response rate | 10% | `responseRate` (default 0.9). |

AI ki urgency isme **nahi** judti.

**Example** (seed ke rescuers, ek kutte ka case Indiranagar mein, maine asli function chalaya):

| Rescuer | Doori | Score | Wajah |
|---|---|---|---|
| Rahul | 0 km | **0.99** | har cheez mein poora |
| Sneha | ~15 km | **0.87** | door, par kutta sambhalti hai |
| Priya | 0.5 km | **0.79** | bahut paas, par sirf **bird** sambhalti hai |
| Amit | 0.4 km | chhaanta gaya | **busy** hai, to considered hi nahi |

Matlab **jaanwar ka type bonus hai, sakht rok nahi**: door wala capable rescuer, paas wale non-capable se aage nikal sakta hai. Aur agar sirf bird wala hi bacha ho, to wahi alert ho jayega.

### Escalation ka tareeka (naya, zyada pakka)
Pehle sirf server ke andar ek timer tha (server restart par kho jata tha). Ab **do paraton ka** system hai ([escalationProcessor.js](animal-rescue-backend/src/services/escalationProcessor.js)):

1. Har alert ke saath database mein **Escalation record** (`expiresAt` ke saath) banta hai. Yeh restart ke baad bhi bachta hai.
2. Ek **background checker** har 15 second mein dekhta hai: "koi alert expire hua?"
3. Saath mein purana **5 minute ka in-memory timer** bhi hai.
4. Dono ek hi record ko **atomic tareeke se "claim"** karte hain (`pending → processing`), to koi case do baar escalate nahi hota. Ek se zyada server chalein tab bhi yahi bachata hai.
5. Agar koi server beech mein mar jaye aur record "processing" mein atak jaye, to **2 minute baad** wo wapas `pending` ho jata hai.
6. Server restart par bhi **2 second baad ek scan** chalta hai, jo band rehne ke dauran expire hui alerts pakadta hai.

---

## 7. AI ka kaam: urgency aur photo check

Dono kaam **Google Gemini** se hote hain, aur dono **backend mein** hote hain taaki API key phone mein na jaye. Key `.env` mein `GEMINI_API_KEY` hai, model ka naam `GEMINI_MODEL`.

### A. Urgency (text se) ([aiTriageService.js](animal-rescue-backend/src/services/aiTriageService.js))
- Gemini ko **jaanwar ka type aur description** jata hai. (Photo ka sirf link text ke roop mein jata hai, **photo khud nahi**.)
- Sakht niyam prompt mein: sirf LOW/MEDIUM/HIGH; **bimari nahi batani, dawai nahi batani, jeene-marne ka andaza nahi**; 1-2 chhote vaakya ki safe salaah.
- **5 second** ka limit. Key na ho, error ho, ya der ho, to **keyword wala plan B**: "bleed", "blood", "accident", "fracture"... mile to HIGH; "minor", "scratch"... mile to LOW; warna MEDIUM. Citizen ko tab bhi safe salaah milti hai.

### B. Photo check (vision) ([imageValidationService.js](animal-rescue-backend/src/services/imageValidationService.js))
Yeh naya hai. Gemini photo **dekhta hai** aur chaar haan/naa sawaal ka jawab deta hai:

| Sawaal | Matlab |
|---|---|
| `realAnimal` | kya asli jeeta-jaagta jaanwar dikh raha hai? |
| `aiGenerated` | kya photo AI/CGI se bani lagti hai? |
| `professionalOrWeb` | kya stock, internet, magazine ya watermark wali photo hai? |
| `screenOrPrint` | kya kisi screen ya print ki photo hai? |

Photo tabhi **valid** hai jab `realAnimal` true ho aur baaki teen false. **Zakhm dikhna zaroori nahi**, kyunki andar ki chot ya zehar bahar se nahi dikhte.

Natije teen tarah ke: `valid`, `invalid` (wajah ke saath), `unavailable` (check chal hi nahi paya). **`unavailable` mein photo kabhi accept nahi hoti**, par app "photo ke bina bhejo" ka raasta deti hai.

Bharose ki seemayein (code ke comment mein bhi likhi hain): yeh **AI ki raay hai, saboot nahi**. Internet se copy ki hui ek aam-si dikhne wali asli photo bachke nikal sakti hai, aur bahut asli lagti AI photo bhi. **Sirf camera se turant li hui photo** hi pakki guarantee hai.

Bachav ke upay: ek retry (503/429/timeout par), poore check ka 20 second ka hard cap, `uploadLimiter` (har 15 minute mein 30 uploads, kyunki har upload ek Gemini call hai).

---

## 8. Backend ek-ek hissa

### 8.1 Shuruaat
- **[server.js](animal-rescue-backend/server.js):** HTTP server banata hai, Socket.IO chalu karta hai, port 5000 par sunta hai, database se judta hai (fail ho to demo mode), **escalation checker** shuru karta hai, aur band hote waqt saaf-suthra shutdown karta hai.
- **[app.js](animal-rescue-backend/src/app.js):** `helmet` (security headers), CORS, JSON padhna (10 MB tak), `/uploads` static, `/api/v1/health`, 11 route groups, galat address par JSON 404, aur error handler.

### 8.2 Security ki parten
| Parat | Kaam |
|---|---|
| **Helmet** | browser-side security headers |
| **CORS** | `CORS_ORIGIN` se. Production mein **zaroori**, na ho to server start hi nahi hota. |
| **JWT config** ([jwt.js](animal-rescue-backend/src/config/jwt.js)) | Production mein secret **kam se kam 32 akshar** aur kamzor/default na ho, warna server band. Dev mein sirf warning. |
| **bcrypt** | password kabhi seedha save nahi, hash hota hai |
| **Rate limiters** ([rateLimiter.js](animal-rescue-backend/src/middleware/rateLimiter.js)) | login 30, report 25, upload 30, triage 35, har 15 minute har IP se |
| **Validation** ([validation.js](animal-rescue-backend/src/middleware/validation.js)) | phone, password (6+), role, lat/long ki range, text ki lambai |
| **Role guards** ([auth.js](animal-rescue-backend/src/middleware/auth.js)) | `protect` (token zaroori), `optionalProtect` (guest bhi), `authorize('rescuer')` |
| **Password reset** | 64-hex random token, **SHA-256 hash** karke save, 15 minute, ek baar, aur "account hai ya nahi" ka pata nahi chalne deta |
| **Socket auth** | bina valid token ke socket judta hi nahi; room mein jaane par role check |
| **Photo guard** | sirf AI-checked photo ka URL hi report mein chalta hai |

### 8.3 Middleware kya hai
"Beech wala guard". Request controller tak pahunchne se pehle har middleware ya `next()` bolkar aage jane deta hai, ya wahin rok deta hai (jaise 401). Ek asli line padho:

```js
router.post('/', reportLimiter, reportValidation, optionalProtect, reportController.createReport);
```
Left se right: pehle limit check, phir input check, phir "kaun hai", phir asli kaam.

### 8.4 Routes aur controllers
**Routes** sirf "address book" hain. **Controllers** asli kaam karte hain: input lo → check karo → kaam karo → jawab bhejo. Har controller mein MongoDB wali shaakha aur demo-store wali shaakha dono hoti hain.

| Controller | Kaam |
|---|---|
| authController | register, login, forgot/reset password |
| reportController | report lena, duplicate rokna, AI, dispatch |
| caseController | case dekhna, status aage badhana, complete par animal + QR |
| dispatchController | rescuer ka accept, decline, active, nearby |
| rescuerController | profile, Online/Busy, location, device token, list |
| animalController | animal records, QR image banana, public QR lookup |
| adoptionController | adoption listings aur requests |
| coordinatorController | atke cases, manual assign, rescuer approve/reject, stats |
| contactController | helpline list |

### 8.5 Services (dimaag)
- **dispatchService:** score, ranking, dispatch, accept, decline.
- **escalationProcessor:** background escalation (section 6).
- **aiTriageService:** urgency (section 7A).
- **imageValidationService:** photo check (section 7B).
- **notificationService:** rescuer ko **asli FCM push** (agar Firebase configure ho aur token ho; invalid token apne aap hata deta hai). Push fail ho to **emergency ka case kabhi nahi tootta**. Citizen aur coordinator ke notification abhi **sirf console mein print** hote hain.

### 8.6 Models (6)
| Model | Kya rakhta hai |
|---|---|
| **User** | naam, phone (unique), password hash, role, reset token ka hash |
| **Rescuer** | organization, kaun se jaanwar, location, available, activeCaseId, completedCasesCount, responseRate, fcmToken, verification |
| **Case** | reporter, jaanwar, photo, location, urgency, status, timeline, notes, guidance, clientRequestId (unique) |
| **Escalation** | har alert ka hisaab: kisko, kab, `expiresAt`, jawab (pending/processing/accepted/declined/timeout/cancelled/coordinator_escalated), kitne second mein |
| **Animal** | permanent record: photos, found location, notes, treatment, status, QR image |
| **Adoption** | adopt hone layak jaanwar: species, breed, age, vaccinated, requests (naam, phone, area, reason, status) |

### 8.7 Utils
- **devStore.js:** demo mode ka memory + `dev-store.json` (section 10).
- **distance.js:** do GPS points ki doori (Haversine).
- **pagination.js:** `?page=` aur `?limit=` (default 20, max 100).
- **rescuerLookup.js:** login kiye user ka rescuer profile dhoondna.
- **checkedPhoto.js:** photo ka URL sach mein hamare upload route ka hai ya nahi.

---

## 9. API endpoints

Base: `http://<PC ka address>:5000/api/v1`. Token header: `Authorization: Bearer <token>`.

**Status codes:** 200/201 theek, 400 galat input, 401 login nahi, 403 role galat, 404 nahi mila, 409 abhi ki halat se takrao, 422 photo invalid, 429 bahut zyada requests, 503 service/database nahi.

| Endpoint | Kaun | Kya karta hai |
|---|---|---|
| `GET /health` | sab | server theek hai, `database: mongodb/demo` |
| `POST /auth/register`, `/auth/login` | sab | account, token |
| `POST /auth/forgot-password`, `/auth/reset-password` | sab | password recovery |
| `POST /upload` | optional | photo AI-check ke baad store |
| `POST /reports` | optional | emergency report |
| `POST /triage` | sab | sirf urgency (case banaye bina) |
| `GET /cases/my-reports`, `GET /cases` | login | apne cases (role ke hisaab se), page/limit |
| `GET /cases/:id` | optional | ek case (guest apni report follow kare) |
| `PATCH /cases/:id/status` | rescuer, coordinator, admin | status aage |
| `GET /dispatch/nearby`, `/dispatch/active` | rescuer | alerts, abhi ka rescue |
| `POST /dispatch/:id/accept`, `/decline` | rescuer | jawab |
| `GET/POST /rescuers/profile` | rescuer | profile |
| `PATCH /rescuers/availability`, `/location` | rescuer | Online/Busy, jagah |
| `POST /rescuers/device-token` | rescuer | push ke liye phone ka token |
| `GET /rescuers` | coordinator, admin | rescuer list (phone ke saath) |
| `GET /animals/qr/:id` | **sab (public)** | QR se animal ki history |
| `GET /animals`, `/animals/:id`, `/animals/case/:caseId` | optional | records |
| `POST/PATCH /animals` | rescuer, coordinator, admin | profile banana/badalna |
| `GET /adoptions`, `/adoptions/:id` | sab | listings (page/limit, `?species=`) |
| `POST /adoptions/:id/requests` | sab | adopt karne ki request |
| `POST /adoptions`, `PATCH /adoptions/:id`, `GET /adoptions/:id/requests` | staff | listing sambhalna |
| `DELETE /adoptions/:id` | coordinator, admin | listing hataana |
| `GET /contacts` | sab | 7 helpline (`?category=`, `?search=`) |
| `GET /coordinator/cases` | coordinator, admin | atke cases (page/limit) |
| `POST /coordinator/cases/:id/assign` | coordinator, admin | haath se rescuer |
| `PATCH /coordinator/rescuers/:id/verify` | coordinator, admin | approve/reject |
| `GET /coordinator/stats` | coordinator, admin | dashboard ke numbers |

**Socket.IO events** (live, login token ke saath):
- Client se: `join_case`, `leave_case`, `rescuer_location_update`.
- Server se: `rescuer_location`, `case_status`, `case_created`, `case_assigned` (aur unke `case:updated`, `rescuer:location` jaise alias).
- Rescuer ya coordinator ke alawa koi location nahi bhej sakta, aur status socket se nahi badalta (sirf REST se).

---

## 10. Database: MongoDB Atlas aur demo mode

**MongoDB** data ko "documents" (JSON jaise) mein rakhta hai. **Atlas** uska cloud version hai. **Mongoose** JavaScript aur MongoDB ke beech ka translator hai. Collections: `users`, `rescuers`, `cases`, `animals`, `escalations`, `adoptions`.

### Atlas se kaise judte hain
1. Atlas par cluster banao.
2. **Database User** banao (username + password).
3. **Network Access** mein apna **IP allow karo**. (Sabse aam galti yahi hai. Aapke Wi-Fi ka IP badalne par phir se judna padta hai. Testing mein `0.0.0.0/0` chalta hai, launch par nahi.)
4. Connection string copy karke `animal-rescue-backend/.env` mein `MONGO_URI=...` daalo. Password mein `@` ya `#` ho to URL-encode karo.
5. Server restart. `GET /health` mein `"database":"mongodb"` dikhna chahiye.
6. `npm run seed` chalao (4 rescuers, 1 citizen, 1 coordinator).

Code: [db.js](animal-rescue-backend/src/config/db.js) `mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 })` karta hai. **Fail hone par server band nahi hota**, demo mode mein chala jata hai. Har controller `isDbConnected()` poochta hai.

### Indexes (tez khoj ke liye)
cases: citizen, assignedRescuer, status, timeline.status, `clientRequestId` (unique); rescuers: `available + activeCaseId`, `fcmToken`; escalations: `status + expiresAt`, `caseId + attemptNumber`; adoptions: `status + species`; users: phone (unique).

### Demo mode
Database na ho to data **memory** mein rehta hai aur [devStore.js](animal-rescue-backend/src/utils/devStore.js) use `data/dev-store.json` mein save karta hai (restart ke baad bhi wapas aata hai). `DEV_STORE_PERSIST=false` se saving band.

| | MongoDB mode | Demo mode |
|---|---|---|
| Data | Atlas (cloud, permanent) | memory + `dev-store.json` |
| Auto rescuer matching | **haan** | **nahi** |
| Escalation (5 min, 3 koshish) | haan | nahi (matching hi nahi) |
| Demo accounts | `npm run seed` se (password `rescuer123`) | built-in (password `password123`) |
| Adoption listings | khali shuru hoti hai | 4 demo listings pehle se |

Demo accounts: demo mode mein citizen `9876543210` (Ananya) aur rescuer `9845012345` (Rajesh). MongoDB seed ke baad citizen `9888888888`, rescuers `9876543210...213`, coordinator `9999999999`. **Ek hi phone number dono mode mein alag insaan hota hai!** Login screen ke "Fill Demo" button `/health` dekhkar sahi account bharte hain.

---

## 11. Mobile app ek-ek hissa

### 11.1 React Native ke bunyadi concepts (is project se)
- **Components:** `View` (dabba), `Text`, `Image`, `TextInput`, `TouchableOpacity` (dabane wali cheez), `ScrollView`. Saara text `<Text>` ke andar hona chahiye.
- **Props:** component ko diye gaye inputs (jaise `AppButton title="Submit"`).
- **Style:** `StyleSheet.create` ke objects, flexbox (default column), koi CSS file nahi. `rs()` ([responsive.js](mobile/src/responsive.js)) screen ki chaudai ke hisaab se size badalta hai.
- **Navigation:** React Navigation ka stack. `navigate`, `replace`, `goBack`, aur `route.params` se data.
- **Expo:** tools ka dibba (location, image picker, notifications, fonts). **Expo Go** se phone par bina build ke chala sakte hain.

### 11.2 Hooks jo is project mein hain
| Hook | Kitni baar | Kaam | Example |
|---|---|---|---|
| `useState` | 59 | screen ki yaaddasht | form ke fields, loading |
| `useCallback` | 10 | function ko wahi rakhna | `fetchCases` |
| `useEffect` | 7 | screen ke baad kuch chalana (+ safai) | timer, data load |
| `useFocusEffect` | 5 | screen **har baar dikhne par** chalana | rescuer home ka polling |
| `useRef` | 3 | bina redraw ke yaaddasht | `sendingRef` (double-tap guard) |
| `useMemo`, `createContext`, `useContext` | 1 | sab screens ko login ki jaankari | `SessionContext`, `useSession()` |
| `useFonts`, `useSafeAreaInsets`, `useWindowDimensions` | 1 | library ke hooks | fonts, notch, screen ki chaudai |

### 11.3 Screens
**Shared (3):** Welcome, Auth (login/sign up, role chunna, Fill Demo), ForgotPassword (do kadam: phone → code + naya password).

**Citizen (7):**
- CitizenHome: 3 recent reports, report karne ka bada button.
- ReportEmergency: photo (camera/gallery) → turant AI check → type → description → location → Submit. Double-tap aur retry se bachav.
- ReportSubmitted: urgency aur safe salaah.
- CaseTracking: timeline, rescuer ki jaankari, **map** (RescueMapView), socket se live, nahi to 6 second polling.
- MyReports, EmergencyContacts (server se 7, net na ho to app mein 4 built-in), Adoption (server se listings, filters, request form).

**Rescuer (6):** Home (alerts, Online/Busy, har 8 second refresh), RescueRequest (case ka detail, Accept/Decline), ActiveRescue (progress ke buttons, notes, reporter ko call, map, live location bhejna), AnimalQr (record + QR + share), Profile, History.

**Coordinator (7):** Home (stats cards: Total, Escalated, Active, Completed, Available, Total Rescuers), EscalatedCases (infinite scroll), ActiveCases, CoordinatorCaseDetail (map, history), RescuerSelection (kaun paas, free, capable), CoordinatorRescuers (directory), Profile.

### 11.4 Services (screens ke peeche ka kaam)
| File | Kaam |
|---|---|
| [api.js](mobile/src/services/api.js) | server se baat ka **ek hi dwaar**. Token lagana, timeout (6 s, report 30 s), photo upload (45 s), offline message, token expire par auto sign-out. Backend ka address `EXPO_PUBLIC_API_URL` se, warna Metro ke address se. |
| [socket.js](mobile/src/services/socket.js) | Socket.IO: judna, case room, location bhejna (throttled), reconnect |
| [notifications.js](mobile/src/services/notifications.js) | rescuer ke liye push ki ijazat, device token server ko bhejna, tap par `RescueRequest` kholna |
| [location.js](mobile/src/services/location.js) | GPS aur address (phone ka geocoder, nahi to OpenStreetMap) |
| [storage.js](mobile/src/services/storage.js) | phone ki diary (guest ki reports) |
| [dedupe.js](mobile/src/services/dedupe.js) | purani duplicate reports ek hi dikhana |
| notify.js, rescuerErrors.js | alert/error message |
| mockTriage.js | purana, ab kisi screen mein use nahi |

### 11.5 Live map ka tareeka
[RescueMapView.js](mobile/src/components/RescueMapView.js) `react-native-maps` (Google Maps) use karta hai. Agar **Expo Go ya web** ho, ya **API key na ho**, to map ki jagah **coordinates, doori aur external navigation link** dikhte hain (crash nahi hota). Asli map ke liye `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` aur **development build** chahiye.

---

## 12. Kya asli hai, kya abhi adhura

**Asli kaam kar raha hai (code aur tests se pakka):**
- Login, token, role guard, password reset, rate limit, validation.
- Photo upload + AI photo check, report, duplicate rokna, AI urgency, case timeline.
- Rescuer ka score, ranking, 3 koshish, 5 minute escalation (persistent), decline par agla rescuer (MongoDB ke saath).
- Accept, status ki poori seedhi, complete, animal record, QR, public QR lookup.
- Coordinator ke server routes **aur mobile screens**.
- Adoption (server se), helpline numbers, demo mode, Socket.IO live tracking.
- Mobile ki 23 screens.

**Abhi adhura ya plan se alag:**

1. **README ki technology list vs asli code.**
   - Firebase **Authentication** use nahi hota. Apna login hai: phone + password, bcrypt, JWT.
   - Firebase **FCM push** asli hai, par tab jab server par credentials hon **aur** phone ka token mile. **Expo Go mein Android par push notifications chalte nahi** (Expo ne Expo Go se hata diye, docs se confirm kar lena). Asli push ke liye development build ya APK chahiye.
   - **Cloudinary** asli hai jab 3 settings hon. Na hon to dev mein local disk, aur **production mein upload 503** deta hai.
   - **Google Maps** asli hai jab API key ho aur dev build ho, warna coordinates wala fallback.
   - **Gemini** asli hai jab `GEMINI_API_KEY` ho.
2. **Demo mode mein auto matching nahi** (dispatch sirf MongoDB ke saath)
3. **Jaanwar ke naam aapas mein mel nahi khate.** Citizen screen: Dog, Cat, **Cow**, Bird, **Monkey**, Other. Rescuer sign-up: dog, cat, **cattle**, bird, **wildlife**. Score mein milan seedha shabd-barabar se hota hai, to `cow`/`cattle` aur `monkey`/`wildlife` **nahi milte** aur 20% "capability" ke number chhoot jaate hain. Aasaan fix: dono jagah ek hi naam.
4. **Rescuer ki verification asal mein lagu nahi.** `Rescuer` model mein `isVerified` aur `verificationStatus` **default mein "approved"/true** hain, aur dispatch un par dhyan hi nahi deta. Matlab **jo bhi rescuer ke roop mein sign up kare, usko turant alerts milte hain.** Sarkar ya NGO ke bharose ke liye default `pending` aur dispatch mein sirf `approved` hona chahiye.
5. **Citizen aur coordinator ko asli notification nahi.** Sirf rescuer ko push jata hai. Baaki console mein print hote hain.
6. **ETA (kitne minute door)** nahi dikhta. PRD mein tha. Abhi sirf doori dikhti hai.
7. **Guest ke liye live map nahi.** Socket ko login token chahiye, to guest ka tracking 6 second ke polling par chalta hai (code padhkar ka andaza).
8. **Password reset ka SMS nahi.** Dev mein code response mein hi aa jata hai. Production mein SMS/WhatsApp gateway (jaise Twilio ya MSG91) lagana padega.
9. **QR scan karne wala camera app mein nahi.** Server public lookup deta hai, par scanner screen nahi. QR ke andar ka link (`animalrescue.bengaluru.gov.in`) ek sample address hai.
10. **Hindi aur Kannada nahi.** App sirf English mein hai (PRD mein good-to-have tha).
11. **Adoption listing banane ki screen nahi.** API hai (`POST /adoptions`), par koi screen nahi. MongoDB mode mein listing khali shuru hoti hai, aur seed script adoption nahi bharti.
12. **Offline contacts poori tarah offline nahi.** App mein 4 built-in numbers hain, baaki 7 server se aate hain. Phone mein poori list save nahi hoti.
13. **`trust proxy` set nahi hai** ([app.js](animal-rescue-backend/src/app.js)). Render ya Railway jaise proxy ke peeche rate limiter **sabko ek hi insaan samajh sakta hai**. Deploy se pehle `app.set('trust proxy', 1)` zaroori.
14. **Socket.IO ka CORS `*`** hai (mobile ke liye theek, web ke liye kasna).
15. **`mobile/.env` mein backend ka IP likha hua hai** (`EXPO_PUBLIC_API_URL=http://<IP>:5000/api/v1`). Yeh IP-detection ko **override** karta hai. Wi-Fi badalne par isse update karo (ya line hata do, tab app Metro ke address se khud dhoondh legi).
16. **Expo SDK 57 vs Expo Go.** Play Store ka naya Expo Go SDK 58 ka hai. Project 57 par hai, to "Project is incompatible with this version of Expo Go" aata hai. Do ilaaj (section 13).

---

## 13. Chalane ka tareeka aur dikkatein

**Zarurat:** Node.js (v18+), npm, phone par **Expo Go** (ya development build). MongoDB zaroori nahi (demo mode).

### Backend
```bash
cd animal-rescue-backend
npm install
cp .env.example .env     # phir values bharo
npm start                # ya: npm run dev   (nodemon se auto-restart)
# check: http://localhost:5000/api/v1/health
npm run seed             # sirf MongoDB mode mein
npm test                 # 10 test files
```

### Mobile
```bash
cd mobile
npm install
npx expo start           # QR dikhega, usko Expo Go se scan karo
```
Phone aur PC **ek hi Wi-Fi** par hone chahiye. Mobile ke `.env` mein `EXPO_PUBLIC_API_URL` (aur chaho to `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`).

### QR (Expo Go ke liye)
QR sirf `exp://<PC ka Wi-Fi IP>:8081` ko encode karta hai. IP `ipconfig` ya `Get-NetIPAddress` se milta hai.

### Aam dikkatein aur ilaaj
| Dikkat | Wajah | Ilaaj |
|---|---|---|
| **"Project is incompatible with this version of Expo Go"** | Expo Go SDK 58 ka, project SDK 57 ka | **A:** phone par SDK 57 wala Expo Go lagao (`expo.dev/go`, purana uninstall karo, Play Store ka auto-update band karo). **B:** project ko SDK 58 par upgrade karo (`npx expo install expo@^58 --fix`, pehle commit kar lo). |
| App khulti hai par **"Cannot reach the server"** | backend band, ya `EXPO_PUBLIC_API_URL` mein purana IP | backend chalao, `.env` ka IP theek karo, firewall mein Node.js allow karo |
| QR scan par app load hi nahi hoti | **Metro apna IP shuru hote waqt yaad kar leta hai**; Wi-Fi badalne par wo purana address phone ko batata hai | Expo band karke dobara `npx expo start` chalao |
| Phone PC tak pahunchta hi nahi | **VPN** (jaise Proton) chalu, ya **campus/hostel Wi-Fi** device-to-device block karta hai | VPN band karo; phone ka **hotspot** use karo. Test: phone ke browser mein `http://<PC IP>:5000/api/v1/health` kholo |
| Atlas: "IP isn't whitelisted" | Atlas ke Network Access mein aapka naya IP nahi | Atlas → Network Access → Add Current IP |
| Rate limit ("Too many...") | ek hi IP se bahut requests | 15 minute ruko (testing mein dhyan rakho) |
| Windows Firewall | Node.js ko allow nahi | Private **aur** Public networks par allow karo |

**Ek aur baat:** Metro ko "CI mode" mein chalane par files edit karne par app apne aap reload nahi hoti.

---

## 14. Testing

`npm test` ([runAllTests.js](animal-rescue-backend/tests/runAllTests.js)) 10 test files ek-ek karke chalata hai. Mere chalane par **sab pass** hue.

| Test file | Kya jaanchta hai |
|---|---|
| auth | 36 checks: register/login, recovery, roles, JWT |
| rateLimiter | limiters sach mein rokte hain |
| dispatchScoring | score aur ranking |
| aiTriage | urgency aur fallback |
| imageValidation | photo check, retry, galat jawab (isme 429/503 ke error **jaan-boojh kar** nakli bheje jaate hain) |
| animalsAndQR | animal record, QR |
| contacts | helpline |
| devStoreAndRescuers | demo store, rescuer, coordinator, "sirf checked photo chalti hai" |
| uploadPipeline | 9 checks: photo ke type/size, Android ki bina extension wali photo, unchecked photo refuse |
| simulateEndToEnd | poori rescue ek hi baar mein |

Tests **MongoDB Atlas se nahi judte**, alag temporary data file par chalte hain. Asli data safe rehta hai.

---

## 15. Mentor pooche to

**Q1. Rescuer kaise chuna jata hai?**
Chaar cheezon ka score: doori 40%, availability 30%, jaanwar ka type 20%, pichhla record 10%. Sabse zyada wala chuna jata hai. AI ki urgency isme nahi judti. (Section 6.)

**Q2. AI fail ho jaye to?**
Urgency ke liye 5 second ka intezaar, phir keyword wala simple niyam. Photo check ke liye ek retry, aur check na chale to photo accept nahi hoti, par report ke liye "photo ke bina" raasta hai. (Section 7.)

**Q3. Rescuer jawab na de to?**
5 minute ka timer, saath mein database-wala checker jo restart ke baad bhi kaam karta hai. Agla rescuer, zyada se zyada 3 baar, phir coordinator. (Section 6.)

**Q4. Fake ya internet ki photo kaise rokte ho?**
Gemini vision chaar sawaal poochta hai (asli jaanwar? AI-banayi? stock/web? screen ki photo?). Sirf pass hone par photo store hoti hai, aur report sirf usi URL ko maanti hai. Honest limit: yeh AI ki raay hai, saboot nahi. (Section 7B.)

**Q5. Password safe kaise hai?**
bcrypt hash. Login ke baad 7 din ka token. Reset token ka SHA-256 hash save hota hai, 15 minute chalta hai, ek baar use hota hai.

**Q6. Bina database ke kaise chalta hai?**
Demo mode: memory + `dev-store.json`. Par us mode mein auto matching nahi chalta. (Section 10.)

**Q7. Live tracking kaise?**
Rescuer ka phone ~5 second mein GPS bhejta hai, server case ke private room mein phailata hai, citizen ke map par marker chalta hai. Socket toote to 6 second ka polling. (Step 8.)

**Q8. Project kitna poora hai?**
Server ka poora logic aur tests taiyar, 23 screens judi hui hain. Bache hue kaam: SMS, asli push (build chahiye), rescuer verification lagu karna, Hindi/Kannada, QR scanner, ETA. (Section 12.) Imaandari se batana achha lagta hai.

**Q9. QR kya karta hai?**
Rescue ke baad jaanwar ka permanent record banta hai, QR uski pehchaan hai. Dobara mile to scan karke purani history milti hai.

**Q10. Scale kaise karoge / sarkar ko kaise manaoge?** Sections 17 aur 18.

---

## 16. App kyun, website kyun nahi?

**Chhota jawab:** emergency mein 4 cheezein chahiye jo phone ka app sabse achhe se deta hai: **rescuer ko jagane wala alert**, **GPS aur camera ek tap par**, **rescuer ka chalta hua live location**, aur **hamesha jeb mein hona**. Par sachchai yeh hai ki sahi jawab **"app ya website"** nahi, **"app + halka web"** hai.

| Zaroorat | App (React Native) | Website | Is project mein |
|---|---|---|---|
| Rescuer ko alert jo phone jagaye | **Behtar**: high-priority push, alag "emergency-rescues" channel | Kamzor: browser band ho to bharosa nahi; iPhone par push tabhi jab site Home Screen par add ho | `notificationService.js`, `notifications.js` |
| Live location bhejna | Behtar (GPS pe poora control) | Tab band ya screen lock par ruk jaata hai | `ActiveRescueScreen` (abhi foreground mein; background ke liye dev build chahiye) |
| Camera + GPS | Theek | Browser mein bhi ho jata hai | `ReportEmergencyScreen` |
| Install karne ki jhanjhat | **Nuksan**: bystander install nahi karega | **Fayda**: link kholo, bas | guest mode isiliye hai |
| Offline emergency numbers | Aasaan | PWA/service worker chahiye | `EmergencyContactsScreen` |
| Naye users tak pahunch | Play Store | Google search, WhatsApp link | |
| Coordinator ka bada dashboard, reports, export | Chhoti screen par thik nahi | **Behtar** | abhi mobile par (section 12) |

**Sach mein kya karna chahiye (teen parten):**
1. **Rescuer aur coordinator ke liye app** (alerts aur live tracking ke bina kaam nahi chalta).
2. **Citizen ke liye "bina install" ka raasta:** ek halka **web report page** aur **WhatsApp se report** (PRD mein "Good to Have" tha). Yaad rakho ki bystander ko app install karne ka time nahi hota.
3. **Coordinator / sarkar ke liye web dashboard:** bada screen, filters, CSV export, area-wise charts.

Acchi baat: project mein `react-native-web` pehle se hai (`npx expo start --web`), to **wahi code browser mein bhi chal sakta hai**. Aur backend ek hi rehta hai, jo teeno ko sambhal leta hai.

**Viva mein aise bolna:** "Humne app isliye chuna kyunki rescuer ko push alert aur live GPS chahiye, jo native app mein bharosemand hai. Citizen ke liye hum aage bina-install web aur WhatsApp channel bhi jodenge, aur coordinator ke liye web dashboard."

---

## 17. App ko scale kaise karein

"Scale" ke teen matlab hain: **technical** (zyada users handle ho), **operational** (zyada rescuers aur coordinators), aur **geographic** (zyada sheher). **Asli rukavat aksar operational hoti hai**, technical nahi: agar report karne par rescuer hi na mile, to app ka koi matlab nahi.

### A. Abhi ke code ki seemayein (honestly)
| Jagah | Abhi kaise | Dikkat kab | Ilaaj |
|---|---|---|---|
| Ek hi server | ek Node process | traffic ya crash par sab band | 2+ instances, load balancer |
| Duplicate roko (`withLock`) | server ki memory mein | 2 server hon to alag-alag lock | Atlas ka unique index **backup deta hai** (code mein hai); aage Redis lock |
| Escalation | DB + atomic claim | yeh **pehle se achha** hai, 2 server mein bhi theek | queue (BullMQ) jab bada ho |
| Rescuer dhoondna | **saare free rescuers memory mein laakar** JS mein score | hazaaron rescuers par dheema | MongoDB `2dsphere` index + `$near` (location ko GeoJSON Point banana padega) |
| Socket.IO | ek server | 2 server par rooms alag | Redis adapter + sticky sessions |
| Rate limit | memory, har IP se | **proxy ke peeche sab ek IP** | `trust proxy` + Redis store; shared Wi-Fi/mobile NAT ke liye user-wise limit |
| Photo check | har upload = ek Gemini call | free quota khatam | paid plan, queue, cache |
| Free hosting | (README mein bhi likha) Render free sone chala jata hai, ~30 second cold start | emergency mein 30 second **bardasht nahi** | always-on paid plan |
| Atlas free (M0) | 512 MB | data badhne par | M10+ |
| Polling | rescuer home har 8 s | users badhne par load | socket primary |
| Citizen/coordinator push | console | users ko khabar nahi | FCM, SMS, WhatsApp |

### B. Technical roadmap (teen padaav)

| Padaav | Kitna bada (example) | Kya karna hai |
|---|---|---|
| **0. Pilot** | 1 zone, ~20-50 rescuers, kuch sau users | `trust proxy`; paid always-on hosting; Cloudinary aur FCM asli; Sentry + uptime monitor; Atlas backup; rescuer verification lagu |
| **1. Pura Bengaluru** | ~lakh tak users | Atlas M10+; 2+ server instances; Redis (socket adapter, rate limit, lock); `2dsphere` dispatch; GitHub Actions mein tests; staging; EAS builds; WhatsApp/SMS gateway |
| **2. Kai sheher** | multi-city | city/zone setting (har sheher ke apne rescuers aur coordinators); region-wise data; CDN; analytics pipeline; Hindi/Kannada/aur bhashayein; admin web panel |

(Yeh sirf andaza hai, asli numbers load test se milte hain: kam se kam ek baar **k6/Artillery** se test karo ki ek saath 500 reports par kya hota hai.)

### C. Operational scale (zyada zaroori)
- **Rescuer supply:** har zone mein kam se kam 3-5 active rescuers. Pehle **ghanatva (density)** banao, phir phailo.
- **Verification:** NGO ya vet clinic ka letter / ID. (Abhi default sab approved hai, section 12.)
- **Coordinator shifts:** 24x7 chahiye. Escalated cases ke liye roster.
- **Quality:** har rescue ke baad reporter se ek-line rating, rescuer ka `responseRate` sach mein update ho.
- **Fake / spam reports:** photo check, rate limit, duplicate rokna, aur ek "strike" system.
- **Kharcha:** Gemini, Google Maps, Cloudinary, hosting, SMS ke paise lagenge. FCM mein push free hai. **Har cheez ka latest pricing check karo**, yahan numbers nahi likhe.

### D. Product scale
- Hindi aur Kannada (bahut zaroori Bengaluru ke liye).
- WhatsApp report, aur **1962 helpline ke saath integration** (phone call karne walon ke liye bhi).
- Vet clinics aur ambulance partners ka network.
- **NGO analytics dashboard** (PRD mein good-to-have): area-wise cases, response time.
- Photo similarity se duplicate detection (PRD mein good-to-have).

### E. Data ka fayda (abhi se ready)
Aapke paas pehle se **timeline timestamps** aur `Escalation.responseTimeSeconds` hain. Inse median response time, accept rate, "kis area mein sabse zyada cases" nikal sakte hain. Yahi data **sarkar ko dikhane** ke kaam aayega (section 18).

---

## 18. Sarkar aur citizens tak kaise pahunchein

**Pehla niyam:** sarkar ko "app" nahi, **natija** chahiye: kam response time, jawabdehi (accountability), aur data. Isliye **pehle chhota pilot, phir data, phir sarkar.**

### A. Kaun kaun hai (stakeholders)
| Kaun | Unhe kya chahiye | Aapka pitch | Pehla kadam |
|---|---|---|---|
| **NGOs** (CUPA, CARE, Karuna, PFA jo aapke contacts mein hain) | tez, sorted alerts; sahi jaanwar ke case | "Aapko wahi case milega jo aap sambhal sakte ho" | 2-3 NGO se pilot (PRD ka hi plan) |
| **Veterinary colleges aur clinics** (aapke contacts mein Veterinary College Hebbal ka pata hai) | case ki jaankari pehle se, interns ke liye kaam | structured case + photo | college ke saath tie-up |
| **Karnataka Animal Husbandry & Veterinary Services** (1962 helpline aapke contacts mein hai) | helpline par aane wale calls ko jaldi nipatana | 1962 ke saath integration, dashboard | pilot data ke saath meeting |
| **BBMP** (ab **Greater Bengaluru Authority** ke tahat; naam aur dhancha check kar lena) | stray animals ki shikayat sambhalna, ABC programme | ward-wise dashboard | ek ward mein free pilot |
| **Animal Welfare Board of India (AWBI)** | PCA Act 1960 ka palan, registered NGOs | safe, record-wala rescue process | NGOs ke zariye jaan-pehchaan |
| **Police, traffic police, fire services** | sadak haadse, phase hue jaanwar | seedha coordinator se jodna | baad ke padaav mein |
| **RWAs, apartments, colleges (NSS/NCC/eco clubs)** | samaaj ka kaam, volunteer ghante | citizen aur volunteer base | ek-do apartment se shuru |
| **Companies (CSR)** | impact ki report | Companies Act ke **Schedule VII** mein animal welfare shamil hai (details verify karo) | impact report ke baad |

### B. 90 din ka sarkar-tak playbook
1. **Hafta 1-4: NGO pilot.** 2-3 NGO, ek ya do zone (jaise Indiranagar/Koramangala). Asli rescuers ko login karwao.
2. **Hafta 4-8: data jama karo.** In numbers ko naapo: report se alert tak ka time, alert se accept tak, accept se pahunchne tak, kitne % rescue complete hue, kitne escalate hue, fake report kitni.
3. **Hafta 8-10: ek page ki impact report + 2 minute ka demo video + dashboard screenshots.**
4. **Hafta 10-12: meetings.** College mentor ka letter, incubator, aur department ko **free pilot ka proposal** ("1 zone, 90 din, koi kharcha nahi, data aapka").
5. Baad mein: MoU, aur bade level par **GeM** (Government e-Marketplace) jaise raaste.

### C. Sarkar ke saamne jaane se pehle yeh taiyar rakho (checklist)
- [ ] **Privacy:** app **phone number, live location aur photo** leta hai. **DPDP Act 2023** ke hisaab se consent, "kyun le rahe ho", kitne din rakhoge, aur hataane ka tareeka likhna padega. **Privacy policy aur Terms** banao.
- [ ] **Rescuer verification asal mein lagu karo** (section 12, point 4). Bina iske koi bhi "rescuer" ban sakta hai.
- [ ] **Coordinator web dashboard** CSV export ke saath.
- [ ] **Hindi aur Kannada.**
- [ ] **Asli SMS** (password reset) aur **asli push** (citizen ke liye bhi).
- [ ] **Uptime:** paid hosting, monitoring, backup.
- [ ] **Audit trail:** timeline mein "kisne kab kya badla" pehle se hai. Yeh sarkar ko bhaata hai.
- [ ] **Safety ke niyam:** AI dawai ya bimari nahi batata (pehle se hai). Citizen ko khatre mein jaanwar ko haath lagane ko nahi kehna.

### D. Funding aur support (verify karke dekho)
**Startup India** recognition, Karnataka ka startup support (jaise **Elevate**, eligibility check karo), college incubators, aur **CSR** funding. Ye sab "sambhavnayein" hain, apply karne se pehle latest niyam padho.

### E. Citizens tak pahunchne ki jagahein
Apartments aur RWA ke WhatsApp groups, colleges aur hostels, kutta/billi khilane wale (feeders) ke samuday, pet owners, delivery aur cab chalane wale (jo sadak par sabse zyada dekhte hain), Bengaluru ke local social media aur news. Detail section 19 mein.

---

## 19. App ko popular kaise banayein

**Asli baat:** emergency app ki popularity **bharose** par tiki hoti hai. Ek baar "report kiya aur koi nahi aaya" ho gaya, to log kabhi wapas nahi aate. Isliye **pehle rescuers (supply), phir citizens (demand)**.

### A. Chaar cheezein jo khud phailti hain
1. **Rescue ki kahani.** Rescue ke baad reporter ko "Aapki wajah se Bruno bacha" aur uske ilaaj ki update dikhe (aapke paas `Animal.status`: in_treatment, sheltered, adopted, released pehle se hai). Share card banao.
2. **QR collar.** Bachaye hue jaanwar ke collar par QR. Koi bhi scan kare to uski kahani aur app ka link dikhe. Yeh chalta-phirta ishtihaar hai.
3. **Adoption.** Pyaare jaanwar ki photo logon ko app tak laati hai. (Adoption screen pehle se hai, listing banane ka raasta baaki hai.)
4. **Rescuer ki profile.** Rescuer ko "Verified Rescuer" badge, jise woh apne social media par dikha sake.

### B. Channels
| Channel | Kaise | Maapo kaise |
|---|---|---|
| Apartments / RWA | 5 minute ka demo, "yeh number save karo" | kitne apartments se reports |
| Colleges | NSS, eco club, volunteer hours ka certificate | campus ambassadors |
| NGOs | unke volunteers ko onboard karo | active rescuers |
| Local news aur social media | before/after rescue stories (permission ke saath) | installs |
| Events | **World Animal Day (4 October)**, college fests | sign-ups |
| Delivery aur cab walon ke samuday | "sadak par ghayal jaanwar dikhe to 1 tap" | reports |
| Doctors aur vet clinics | clinic mein poster / QR | referrals |
| Play Store | achhe screenshots, Hindi aur Kannada description, rescue ke baad rating maangna | rating, installs |

### C. Rok-tok kam karo
- **Guest report** pehle se hai. Ise hamesha rakhna.
- Report **60 second se kam** mein (PRD ka target). Form chhota rakho.
- **Hindi aur Kannada.** Yeh popularity ke liye sabse bada, sasta kadam hai.
- **WhatsApp report** (jo app install nahi karna chahte).

### D. Kya naapein (har hafte)
Naye users, haftewaar reports, **report se rescuer ke accept tak ka median time**, kitne % cases complete hue, dobara report karne wale, 30-din wale users jo wapas aaye. **Sabse zaroori number: median accept time.** Agar yeh kam hai, to baaki sab apne aap theek hota hai.

### E. Kya nahi karna
- Raat ko bekaar notifications nahi.
- Fake ya staged rescue ki photo se prachar nahi (aapka hi photo check iska virodh karta hai).
- Zakhmi jaanwar ke saath "selfie" ko badhawa nahi. Log khatre mein na padein.

---

## 20. Gamification kaise karein

**Pehle yeh yaad rakho:** yeh sacchi emergency ka app hai. Gamification ka lakshya **zyada achhi aur sahi madad** hai, **zyada reports nahi**. Galat design se fake reports aur khatarnak jaldbaazi badh sakti hai.

### A. Guardrails (sabse pehle)
1. **Points sirf tab, jab nateeja sahi saabit ho:** case `accepted` ya `completed` ho. Sirf report karne par nahi.
2. **Fake / duplicate / cancelled** case par koi point nahi (aapka photo check aur dedupe isme madad karta hai).
3. **Roz ki seema** (jaise ek din mein max 3 reports par point).
4. **Streak ka dabaav nahi.** Emergency roz nahi aati. "Roz report karo" jaisa kuch nahi.
5. **Paise ya bade inaam reports par nahi.** Wahi fake report ki jad hoti hai. Inaam sirf **pehchaan, certificate, aur chhote saajhedari wale fayde** ke roop mein.
6. **Safety pehle:** koi badge "jaanwar ko haath lagao" ya "sabse tez pahuncho" jaisa nahi.

### B. Citizen ke liye (udaharan)
| Kaam (verified hone par) | Point (example) |
|---|---|
| Report jo rescue tak pahunchi | 20 |
| Photo jo pehli baar AI check mein pass hui | +5 |
| Ek jaanwar ko adopt karna | 50 |
| Dost ko invite jisne pehli report ki | 15 |

- **Levels** (example): Pawprint → Street Guardian → Neighbourhood Hero → City Protector.
- **Badges:** First Report, 3 Rescues, Night Owl (raat ki verified report), Photo Pro, Adopter, Ambassador.
- **Impact counter:** "Aapki wajah se 3 jaanwar bache." Yeh sabse prabhavi aur sabse sasta hai.
- **Jaanwar ki yatra:** reporter ko notification jab jaanwar adopt ho ya wapas chhoda jaye.

### C. Rescuer ke liye (sach mein kaam ki cheez)
Aapke `Rescuer` model mein pehle se `responseRate`, `completedCasesCount`, `averageResponseTime` hain. Inhi par:

| Tier | Kaise |
|---|---|
| Bronze → Silver → Gold → Platinum | completed rescues + accept rate + kam response time |
| Badges | "5 minute ke andar", "Raat ki shift ka hero", "100 rescues" |
| Faayde | profile par Verified badge, NGO certificate, **dispatch mein thoda upar** |

**Sabse achhi baat:** dispatch ke score mein `responseRate` pehle se 10% hai. Yani **achha response dene wale ko zyada cases milte hain**. Yeh asli gamification hai jo seedhe service ko behtar karta hai.

### D. Samuday (team) wala
- **Area-wise board:** ward ya zone ke hisaab se "is mahine kitne jaanwar bache".
- **College vs college** aur **apartment vs apartment** challenge (team mein khelne se log zyada jude rehte hain, aur akele mein shame ka darr nahi).
- **Mahine ka challenge:** jaise "Baarish mein sadak par nazar rakho" ya "Sardi ke kambal".

### E. Inaam (example)
Digital certificate (CSR partner ke naam se), volunteer-hours certificate (students ke liye), vet clinic mein adopter ko free pehla check-up, pet shop ka discount, aur **public shukriya** (mahine ke rescuer ka naam, permission ke saath).

### F. Code mein kaise jodein (design, abhi nahi bana)
```
User:        points, level, badges[]
PointEvent:  userId, type, points, caseId, createdAt      (audit ke liye, kabhi delete nahi)
Hook:        caseController.updateCaseStatus  → jab status === 'completed'
             dispatchController.acceptCase    → rescuer ka accept
Endpoints:   GET /users/me/stats     (points, level, badges, impact counter)
             GET /leaderboard?scope=ward|college
Mobile:      Profile par "My Impact", badge milne par toast, "Share your rescue" card
```
Dhyan rakho: points dene wala code **sirf server par** ho, taaki phone se points na badh sakein.

### G. Kaise jaanchein ki kaam kar raha hai
Sirf "kitne log khele" nahi. Yeh dekho: **kya sahi (verified) reports badhin? Kya fake-report ki dar badh gayi? Kya accept time kam hua?** Agar fake badhe, to gamification ruk jaye.

### H. Kis kram mein banayein
1. **Pehle** impact counter aur kuch badges (sasta, jaldi).
2. **Phir** rescuer tiers.
3. **Aakhir mein** teams aur leaderboards (jab bhaari users hon).

---

## 21. Agle 90 din ka plan

**Pehle 2 hafte: bhaarosa pakka karo (jo adhura hai woh bharo)**
1. `app.set('trust proxy', 1)` aur paid always-on hosting par deploy.
2. **Rescuer verification lagu karo** (default `pending`, dispatch mein sirf `approved`).
3. Jaanwar ke naam ek jaise karo (`cattle`, `wildlife`).
4. Asli push ke liye development build/APK + FCM credentials, aur **citizen ko bhi push**.
5. SMS gateway (password reset).
6. Expo SDK ka mismatch theek karo (Option A ya B, section 13).
7. `mobile/.env` ka IP wala jhanjhat hatao (production URL ka istemaal).

**Hafta 3-6: pilot ke liye taiyari**
8. Hindi aur Kannada.
9. ETA minutes, QR scanner, adoption listing banane ki screen.
10. Coordinator ke liye web dashboard aur CSV export.
11. Privacy policy, Terms, DPDP ke hisaab se consent.

**Hafta 7-12: pilot aur data**
12. 2-3 NGO ke saath pilot, numbers naapo (section 18B).
13. Impact report, demo video, pehli sarkari meeting.
14. Impact counter aur pehle badges (section 20H).

---

## 22. Chhota shabdkosh

| Shabd | Matlab |
|---|---|
| **Server / Backend** | Woh computer jo saara kaam sambhalta hai |
| **Mobile app / Frontend** | Jo phone par dikhta hai |
| **API / Endpoint** | Phone aur server ke beech baat karne ka tareeka / uska ek khaas address (jaise `/reports`) |
| **Node.js / Express** | JavaScript chalane wala engine / uske upar ki server library |
| **Metro** | Expo ka dev server, app ka code phone tak laata hai (port 8081) |
| **Expo / Expo Go** | App banane ke auzaar / phone par chalane wala app |
| **SDK** | Expo ke toolkit ka version number (57, 58...) |
| **Database / MongoDB / Atlas** | Data ka godown / uska ek type / uska cloud version |
| **Mongoose** | JavaScript aur MongoDB ke beech ka translator |
| **Demo mode** | Bina database ke, memory + ek file se chalna |
| **Token / JWT** | Login ke baad mila entry pass |
| **Hash (bcrypt)** | Password ko aisa ulta-pulta karna ki wapas na nikle |
| **Middleware** | Raste mein khada guard jo request jaanchta hai |
| **Controller / Service / Model** | Asli kaam / bade dimaag wale kaam ka dabba / data ka dhancha |
| **Rate limiter** | Ek hi insaan ko bahut zyada requests se rokna |
| **CORS / Helmet** | Kaun si site API bula sakti hai / security headers |
| **Case** | Ek ghayal jaanwar ki ek report |
| **Timeline** | Case mein kab kya hua uski list |
| **Dispatch** | Case ko sahi rescuer tak bhejna |
| **Escalation** | Pehla raasta na chale to agle ko dena |
| **Atomic claim** | Ek hi record ko ek hi worker le sake (do log ek saath nahi) |
| **Triage** | Dekhna ki kaun sa case kitna zaroori hai |
| **Gemini** | Google ka AI (urgency aur photo check dono mein) |
| **Vision check** | AI ka photo dekhkar jaanchna |
| **Haversine** | Do GPS points ke beech doori ka formula |
| **Socket.IO** | Server aur phone ke beech lagatar khuli line |
| **Polling** | Har kuch second mein jaakar poochna "kuch naya?" |
| **FCM** | Firebase ki push notification service |
| **Cloudinary** | Photos ko cloud mein rakhne ki service |
| **AsyncStorage** | Phone ki apni chhoti diary |
| **QR code** | Scan karne par jaankari kholne wala chitr |
| **Guest** | Bina login wala user |
| **`.env`** | Gupt settings ki file (git par nahi jaati) |
| **DPDP Act 2023** | Bharat ka personal data protection kanoon |
| **Gamification** | Game ke tareeke (points, badges) asli kaam mein jodna |
