# Neuro Care Test — Sattya Vijayate Bahu Uddeshiya Seva Bhavi Mandal Sanstha

Students ke liye 3D website: Registration → Payment proof → Admin verification → Exam. Admin console alag frontend deployment par hai; dono same backend aur MongoDB database use karte hain.

## Chalane ka tarika (apne computer par)

1. Computer par **Node.js 20.19 ya naya** install karein (https://nodejs.org).
2. `backend/.env.example` ko copy karke `backend/.env` banayein. `MONGODB_URI` me apna MongoDB Atlas connection string aur `ADMIN_PASSWORD` me unique, kam-se-kam 12-character password rakhein. `.env` ko share ya commit na karein.
3. `backend` folder me terminal/command prompt kholein aur chalayein:

   ```
   npm install
   npm start
   ```
4. Student frontend browser me kholein: **http://localhost:3000**

   Admin frontend ko alag deploy karein (steps neeche). Local admin testing me `admin-frontend` ko port `3001` par host karein aur `.env` me `ADMIN_FRONTEND_URL=http://localhost:3001` set karein; yeh frontend local backend `localhost:3000` ko call karta hai.

Server start hone se pehle MongoDB connection verify hota hai. Registration, answers, results, questions, settings aur sessions MongoDB Atlas me save hote hain. Existing `data/db.json` pehli baar MongoDB khali hone par migrate hoti hai.

## Poora flow

| Step | Kaun | Kya hota hai |
|------|------|--------------|
| 1 | Student | Full Name, Email, Mobile, test, username aur password ke saath registration; checkbox se Terms & Conditions accept karna zaroori hai. Terms ko alag link se English ya Hindi me padh sakte hain; isme payment verification, refund aur transaction responsibility bhi shamil hai (18 se kam umra ke liye parent/legal guardian consent) |
| 2 | Student | Registration ke baad username aur password se login karta hai; phir selected test fee aur `images/paytm QR.jpeg` ka Paytm UPI QR payment screen dikhta hai (Neuro Care ₹149, IQ ₹200) |
| 3 | Student | UTR / transaction ID aur PNG, JPEG ya WebP payment screenshot (max 2 MB) upload karta hai |
| 4 | Admin | Alag Admin Console → **Requests** → student details me UTR aur screenshot check karein. Bank/UPI app me payment match karne ke baad **Verify payment & unlock test** karein |
| 5 | Student | Approval ke baad test seedha start hota hai (fullscreen permission nahi maangi jaati); Neuro Care Test 45 minutes me auto-submit hota hai |
| 6 | Admin | **Students** → View: student ki details, payment proof, answers aur result |

**Important:** Live payment se pehle `images/paytm QR.jpeg` ke QR, UPI handle aur account details ko bank/UPI app me verify karein. UTR aur screenshot admin review ke liye collect hote hain; app payment ko khud verify nahi karta.

**History retention:** Backend policy ke mutabik student records 30 din baad automatically purge hote hain; admin console usi shared database ka current retained data dikhata hai.

Admin console me aur kya hai:
- **Dashboard** — total / pending / approved / completed count.
- **Students** — search, filter, CSV export, retake allow, student ka password reset, delete.
- **Questions** — question add / edit / delete aur **Bulk Import**.
- **Settings** — Instagram, YouTube, WhatsApp, Email ke links (footer me dikhte hain) aur admin password.

## Apne questions kaise daalein

Abhi dono tests me **sample (random) 56-56 questions** hain. Admin → **Questions** me:

- **Add Question** — ek ek karke.
- **Bulk Import** — bahut saare ek saath. Har question ke beech ek khaali line:

  IQ Test (answer zaroori):
  ```
  What is 12 + 8?
  A) 18
  B) 20
  C) 22
  D) 24
  Answer: B
  ```

  Neuro Care Test (score optional; na dene par pehla option = sabse zyada score):
  ```
  मैं पढ़ाई में ध्यान लगा पाता हूँ।
  A) हमेशा
  B) अक्सर
  C) कभी-कभी
  D) कभी नहीं
  Score: 4,3,2,1
  Domain: dhyan
  ```
  Domain: `dhyan, smaran, bhavna, samajik, tanav, neend, seekhna` (result me category-wise bar bante hain).

"Pehle ke questions hata kar naye add karein" tick karne par purane questions replace ho jaate hain.

**Result kaise nikalta hai:** IQ Test = sahi answers ka % (band: Exceptional / Above Average / Average / Below Average / Needs Support). Neuro Care Test = options ke scores ka total, 7 categories me alag-alag. Ye sirf **jaankari/margdarshan** ke liye hai, medical diagnosis nahi.

## Internet par live karna (Vercel student + Vercel admin + Render backend)

1. **Student frontend (Vercel):** Existing project ka Root Directory `frontend` rakhein. Build command ki zaroorat nahi hai. Is Vercel origin ko note karein.
2. **Admin frontend (alag Vercel project):** Same repository se doosra Vercel project banayein, Root Directory `admin-frontend`, build command blank aur output directory `.` rakhein. Isse alag admin URL milega; chahein to us par custom domain lagayein. Admin frontend students ke navigation me linked nahi hai.
3. **Backend (Render):** Existing Web Service ka Root Directory `backend`, Build Command `npm install`, Start Command `npm start` rakhein. `MONGODB_URI`, `ADMIN_USER`, `ADMIN_PASSWORD`, `FRONTEND_URL`, aur `ADMIN_FRONTEND_URL` environment variables set karein. `FRONTEND_URL` me student-site origin aur `ADMIN_FRONTEND_URL` me admin-site origin rakhein, jaise `https://your-students.vercel.app` aur `https://your-admin.vercel.app`.
4. `frontend/config.js` aur `admin-frontend/config.js` me `window.NCT_API_BASE_URL` ko wahi Render backend URL par set rakhein. URL me `/api` add na karein. Agar Render URL badle to `admin-frontend/vercel.json` ke `connect-src` me bhi naya backend origin add karein.
5. Student aur admin dono frontends ek hi Render API ko use karte hain. MongoDB URI sirf Render backend me configure karein—Vercel frontend me kabhi nahi. Isliye admin console me ek hi database ke sabhi students ki history aati rahegi.
6. Dono Vercel projects aur Render service par HTTPS use karein. Admin URL ko chhupana sirf extra privacy hai; security admin password aur backend ki har `/api/admin/*` request ke session authorization se aati hai.

Purane database me `mustChange` flag wala admin account ho to Render me `ADMIN_PASSWORD` ko unique 12+ character password set karein. Backend agle request par account migrate karke existing admin sessions revoke karega. Password change ke baad bhi purane admin sessions revoke ho jaate hain.

Local run ke liye `backend` folder se `npm install` aur `npm start` chalayein. Backend local development me frontend bhi serve karta hai. `backend/.env.example` ko `backend/.env` me copy karein. `.env` file GitHub par upload na karein.

Backend environment variables:

| Variable | Matlab |
|----------|--------|
| `PORT` | Server port (default 3000) |
| `ADMIN_PASSWORD` | Required for a new database; unique password of at least 12 characters |
| `ADMIN_USER` | Admin username (default `admin`) |
| `TRUST_PROXY` | `1` rakhein jab backend trusted proxy ke peeche ho |
| `FRONTEND_URL` | Vercel frontend origin; multiple origins comma-separated ho sakte hain |
| `ADMIN_FRONTEND_URL` | Separate admin Vercel origin; multiple origins comma-separated ho sakte hain |
| `MONGODB_URI` | MongoDB Atlas connection string (required) |

**Backup:** MongoDB Atlas backups enable karein. Database me `students`, `questions`, `sessions` aur `app_settings` collections bante hain.

## Files

```
frontend/
  index.html     # student portal
  config.js      # Render backend URL for the Vercel deployment
  images/        # website images
  video/         # homepage intro video
admin-frontend/
  index.html     # separately deployed admin console
  config.js      # same Render API URL; no database credentials
  vercel.json    # no-index and security headers
backend/
  server.js      # API and local static-site server
  storage.js     # MongoDB persistence
  seed.js        # Neuro Care and IQ questions
  .env.example   # local environment template
```

## Security notes

- Passwords hashed (scrypt) store hote hain; admin bhi student ka password dekh nahi sakta, sirf reset kar sakta hai.
- Student UI me admin link nahi hai; `/#/admin` aur `/#/admin-login` student home par redirect hote hain. Separate admin frontend sirf UI separation hai—actual access control har `/api/admin/*` request par backend session check se hota hai.
- Koi built-in/default admin password nahi hai. Fresh database ke liye backend `ADMIN_PASSWORD` (minimum 12 characters) required hai; existing unconfigured default account login se blocked rehta hai. Password hashes scrypt se store hote hain aur password change purane admin sessions revoke karta hai.
- Student frontend aur admin frontend ek hi Render API + MongoDB use karte hain; database credentials admin frontend ko nahi milte. CORS me sirf dono frontend origins allow karein.
- Galat login par rate-limit hai (8 koshish / 10 min).
- Student sirf apna data dekh sakta hai; exam tabhi khulta hai jab admin approve kare.
- Accepted Terms ka timestamp/version admin details aur CSV export me record hota hai. Browser-observable screenshot, recording, ya print shortcut par exam turant auto-submit hota hai; browser OS/device ke har screenshot ya recording tareeke ko detect ya block nahi kar sakta.
- Bachchon ka data hai — website ko HTTPS par hi chalayein aur admin password mazboot rakhein.
