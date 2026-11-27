# Roadmap Genius Agency

Backend: **Firebase** (Authentication + Firestore + Storage + Hosting).
Frontend: React + Vite (sa ki deja la a).

Legend: ✅ fini · 🔄 an kou · ⬜ poko kòmanse · 👤 se ou menm ki pou fè l

---

## Faz 0 — Sit vitrin (FINI ✅)

- ✅ 5 paj: Akèy, Sèvis, Fòmasyon, Afilyasyon, Kontak
- ✅ Logo, chwa police, adaptasyon mobil (ba navigasyon anba)
- ✅ Kòd la sou GitHub (`Cgenius77/genius-site`)
- 👤 ⬜ Mete pri fòmasyon yo ak nimewo peman yo (oswa voye yo bay Claude)

---

## Faz 1 — Kont itilizatè (kòd fini ✅ — rete tès)

**Objektif:** moun ka kreye kont, konekte, epi lyen ajan an anrejistre kiyès ki mennen yo.

- 👤 ⬜ Kreye pwojè Firebase la epi voye konfigirasyon an (gade "Etap Firebase" anba a)
- ✅ Konekte sit la ak Firebase
- ✅ Paj **Inscription** (non, telefòn, imèl, modpas)
- ✅ Paj **Connexion** + "Modpas bliye"
- ✅ Paj **Mon compte** (pwofil, dekoneksyon)
- ✅ Lyen ajan: `…/?ref=KOD` sonje ajan an pandan enskripsyon an
- ✅ Règ sekirite Firestore (yon moun pa ka chanje wòl li ni ajan ki mennen l)
- ⬜ Kont admin pou ou menm

**Fini lè:** ou ka kreye yon kont sou telefòn ou, konekte, epi wè pwofil ou.

---

## Faz 2 — Kòmand ak peman manyèl (kòd fini ✅ — rete tès)

**Objektif:** peman fòmasyon yo pase sou sit la olye de WhatsApp.

- ✅ Pri fòmasyon yo ak nimewo peman yo nan baz done a (ou chanje yo san manyen kòd)
- ✅ Moun nan peye → antre ID tranzaksyon (foto prèv: pita)
- ✅ "Mon compte": lis kòmand ak estati (an atant / valide / refize)
- ✅ Paj **Admin**: lis kòmand an atant → **Valide** / **Refize**
- ✅ Lè ou valide: moun nan jwenn aksè fòmasyon an otomatikman
- ⬜ Notifikasyon pou ou lè gen nouvo kòmand (WhatsApp/imèl — pou detèmine)
- 👤 ⬜ Antre pri fòmasyon yo + nimewo MonCash/NatCash nan **Admin → Prix et paiements**

**Fini lè:** yon moun peye yon fòmasyon, ou valide l nan admin, li wè fòmasyon an nan kont li.

---

## Faz 3 — Afilyasyon ak dashboard ajan (2–3 jou)

**Objektif:** ajan yo touche komisyon epi swiv yo nan pwòp dashboard yo.

- ⬜ Demann pou vin ajan + apwobasyon nan admin (oswa otomatik — selon desizyon w)
- ⬜ Kòd ajan + lyen pèsonèl
- ⬜ Komisyon kreye otomatikman lè ou valide yon peman
- ⬜ **Dashboard ajan**: balans, komisyon pa mwa, kliyan, ajan rekrite, lyen
- ⬜ Demann retrè → admin make "peye"
- ⬜ Admin: chanje pousantaj yo, wè tout ajan ak komisyon
- 👤 ⬜ Reponn kesyon "Desizyon" yo anba a

**Fini lè:** yon kliyan enskri ak lyen yon ajan, achte yon fòmasyon, ou valide → ajan an wè komisyon an nan dashboard li.

---

## Faz 4 — Lanse an liy (½ jou)

- ⬜ Mete sit la sou **Firebase Hosting** (gratis, pa bezwen nimewo telefòn tankou Vercel) — oswa Vercel si li debloke
- ⬜ Konekte non domèn (si w genyen youn)
- ⬜ Tès konplè sou telefòn
- ⬜ Retire bouton chwa police a (lè w fin chwazi police definitif la)
- ⬜ Ranplase done demonstrasyon yo (chif, temwayaj)

---

## Faz 5 — Otomatizasyon (pita)

- ⬜ **MonCash Business API**: peman valide poukont li
- ⬜ Imèl/WhatsApp otomatik (konfimasyon kòmand, nouvo komisyon)
- 👤 ⬜ Kont MonCash Business + kle API
- ⚠️ Faz sa a bezwen **Cloud Functions** → plan **Blaze** Firebase (kat kredi, peye selon itilizasyon). Faz 1–4 mache sou plan gratis (**Spark**).

---

## Kòman done yo òganize (Firestore)

| Koleksyon | Kontni | Kiyès ki ka ekri |
|---|---|---|
| `users/{uid}` | non, telefòn, wòl (client/agent/admin), kòd ajan, `referredBy` | moun nan (san wòl), admin |
| `referralCodes/{kod}` | uid ajan an | admin |
| `formations/{id}` | non, pri, deskripsyon, aktif | admin |
| `orders/{id}` | kiyès, kisa, montan, metòd, ID tranzaksyon, estati | moun nan kreye; admin valide |
| `enrollments/{uid_formation}` | aksè a yon fòmasyon | admin |
| `commissions/{id}` | ajan, kòmand, montan, estati | admin sèlman |
| `withdrawals/{id}` | ajan, montan, metòd, estati | ajan an mande; admin peye |
| `settings/app` | pousantaj, minimòm retrè, nimewo peman | admin |

**Poukisa sa mache sou plan gratis:** komisyon yo kreye nan menm operasyon an lè **admin** valide yon peman. Règ sekirite yo pa kite pèsonn lòt ekri nan `commissions`, kidonk pa bezwen Cloud Functions pou kounye a.

---

## Etap Firebase (👤 pou ou fè)

1. Ale sou **console.firebase.google.com** → konekte ak kont Google ou.
2. **Ajouter un projet** → non: `genius-agency` → ou ka dezaktive Google Analytics → **Créer**.
3. Nan pwojè a, klike ikòn **`</>`** (Web) → non: `genius-site` → **pa** koche Firebase Hosting pou kounye a → **Enregistrer**.
4. Kopye blòk `firebaseConfig` la (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId) epi voye l bay Claude.
   - Konfigirasyon sa a fèt pou parèt nan sit la — li pa sekrè. Sekirite a soti nan règ Firestore yo.
5. Meni gòch → **Authentication** → **Commencer** → **E-mail/Mot de passe** → aktive → **Enregistrer**.
6. Meni gòch → **Firestore Database** → **Créer une base de données** → lokasyon: **nam5 (United States)** → mòd **production** → **Créer**.

---

## Desizyon pou pran (anvan Faz 3)

1. Pousantaj komisyon sou **sèvis** ak sou **fòmasyon**?
2. Komisyon sou **nouvo ajan**: (A) bonis fiks lè ajan rekrite a fè premye vant li, oswa (B) ti % sou vant li yo (1 nivo sèlman)?
   ⚠️ Toujou mare komisyon sa a ak yon vrè vant — pa ak enskripsyon sèlman (pou evite modèl piramid).
3. Ajan yo: otomatik oswa ou apwouve chak moun?
4. Retrè: montan minimòm, metòd (MonCash/NatCash/USDT), delè peman?
5. Konbyen jou yon komisyon rete "an atant" anvan li disponib?
6. Kòman moun swiv fòmasyon yo (videyo sou sit, gwoup WhatsApp/Telegram, an pèsòn)?

---

## Kòman pou ajoute yon admin (👤 sèlman nan konsòl Firebase)

Admin yo **pa** yon wòl nan pwofil kliyan yo. Yo nan yon lis apa (`admins`) ke **pèsonn pa ka modifye soti nan sit la**, menm yon admin. Se sèlman pwopriyetè pwojè a ki ajoute yo, nan konsòl Firebase la.

1. **Kreye kont admin nan** (pa sèvi ak paj enskripsyon sit la):
   Console Firebase → **Authentication** → **Users** → **Add user** → imèl + modpas solid → **Add user**.
   Kopye **User UID** ki parèt nan lis la.
2. **Mete l nan lis admin yo:**
   Console Firebase → **Firestore Database** → **Data** → **+ Start collection** (oswa louvri koleksyon `admins` si li egziste deja)
   - Collection ID: `admins`
   - Document ID: kole **User UID** a
   - Ajoute yon chan: `email` (string) = imèl admin nan → **Save**
3. Konekte sou sit admin nan (`genius-agency-admin.web.app`, oswa `localhost:5174/admin.html` sou òdinatè a).

**Retire yon admin:** efase dokiman li nan koleksyon `admins` (aksè a koupe touswit).

**Sekirite verifye (27 nov 2026):** yon kont konekte pa ka ajoute tèt li nan `admins`, pa ka kreye pwofil ak `role: admin`, pa ka li kòmand lòt moun, ni chanje pri yo.
