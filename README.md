# QR Local — Generator de coduri QR pentru afaceri locale

Aplicație web statică, minimalistă (HTML5, CSS3, JavaScript vanilla, fără framework-uri sau bundler-e), optimizată prioritar pentru mobil (`360px–430px`).

Generează coduri QR pentru:
- **Meniu / Link**
- **Wi-Fi** (format standard `WIFI:T:...;S:...;P:...;;`)
- **Instagram** (`@handle` sau URL profil)
- **WhatsApp** (`https://wa.me/...` cu mesaj precompletat)
- **UTM Link** (`utm_source`, `utm_medium`, `utm_campaign`)

Include personalizare culori, corecție erori (`L`/`M`/`Q`/`H`), dimensiune export (`512px`, `1024px`, `2048px`), margine (quiet zone), verificare contrast, export **PNG / SVG**, copiere imagine, și istoric local (ultimele 8 coduri în `localStorage`).

## Structură

- `index.html` — structura semantică și accesibilă
- `styles.css` — stil editorial cald, mobile-first (`overflow-x: clip`, `minmax(0, 1fr)`, ținte ≥ 44px)
- `app.js` — stare, validare, generare QR UTF-8, export, istoric și adaptor Faza 2 (`POST /api/qr`)
- `favicon.svg` — iconiță minimalistă QR
- `README.md` — instrucțiuni de rulare și deploy

## Rulare locală

Poți deschide direct `index.html` în browser, însă pentru suport complet al **Clipboard API** (`Copiază imaginea` / `Copiază textul`) rulează pe `localhost`:

```bash
# Varianta 1 (Node.js)
npx serve .

# Varianta 2 (Python)
python -m http.server 8080
```

Apoi deschide `http://localhost:8080` (sau URL-ul afișat de `serve`).

## Deploy

Fiind un site complet static, nu are nevoie de build step.

### Vercel
1. Încarcă proiectul într-un repository Git și importă-l în Vercel (Framework Preset: **Other**, Build Command: gol, Output Directory: `.`), **sau**
2. Din folderul proiectului rulează:
   ```bash
   npx vercel --prod
   ```

### Cloudflare Pages
1. Conectează repository-ul în Cloudflare Pages (Framework preset: **None**, Build command: gol, Build output directory: `.`), **sau**
2. Din folderul proiectului rulează:
   ```bash
   npx wrangler pages deploy .
   ```

## Faza 2 — Conectare `POST /api/qr` (QR dinamic)

În `app.js`, schimbă `API_CONFIG.enabled = true` și configurează `API_CONFIG.endpoint` (implicit `/api/qr`).

Cererea `POST /api/qr` trimite JSON:
```json
{
  "preset": "menu",
  "label": "Meniu terasă",
  "payload": "https://cafeneaua-ta.ro/meniu",
  "fields": { "url": "https://cafeneaua-ta.ro/meniu" },
  "style": { "fgColor": "#1c1917", "bgColor": "#ffffff", "ecLevel": "M", "exportSize": 1024, "margin": 4, "checkContrast": true }
}
```

Răspunsul așteptat (`200 OK` / `201 Created`):
```json
{
  "id": "abc123",
  "shortUrl": "https://domeniul-tau.ro/q/abc123"
}
```
Dacă API-ul nu răspunde, aplicația revine automat la generarea statică locală.
