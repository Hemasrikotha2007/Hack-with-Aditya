# CropBridge AI — Commit History

Repository: `https://github.com/Hemasrikotha2007/Hack-with-Aditya.git`
Branch: `main`

## Git Commits

### `be68de6` — 2026-12-20 — `dhanushya`
**Complete CropBridge AI (R1-R5): Advisor, LightGBM Forecast, Live Pipeline, RBAC/Audit, EN/TE/HI Voice, FPO & Admin Dashboards**

- **Stats:** `49 files changed, 29,450 insertions(+), 18 deletions(-)`
- **Key additions & upgrades:**
  - **R1 (`mandi_advisor.py`, `MandiAdvisorPanel.jsx`, `MandiMap.jsx`):** 214+ real APMC/herbal mandis + OSM fallback, India Leaflet map tracing, vehicle/EV/own transport, `kg`/`Quintal`/`Tonne` units (100 kg min), Profit Ranking benchmark, itemized market invoices, `SELL_NOW` / `HOLD` / `MOVE_MANDI` advice.
  - **R2 (`train_lgbm_model.py`, `lgbm_forecast.py`, `ForecastPanel.jsx`, `crop_lgbm_model.joblib`, `model_metrics.json`):** LightGBM GBDT trained on 2-year dataset (`crop_dataset_2025_2026_all_crops.csv`, 10,000 rows, 178 crops, `Jan 2025 – Dec 2026`), **97.56% accuracy / 2.44% MAPE / R² 0.999**, 178/178 crops passing `MAPE ≤ 12%`, separate Forecast & Precast graphs, Low/Expected/High intervals, and Backtest Chart & Report.
  - **R3 (`live_pipeline.py`, `LiveAlertsPanel.jsx`, `ProfitPopupToast.jsx`):** Daily scheduled `data.gov.in` Agmarknet fetch (with 12h misfire grace, catch-up, and `429` handling), accumulated `Fetched Live Crops` view (empty until manually run), Open-Meteo weather context, `>48h` stale freshness pill/warning, WhatsApp/SMS/Push alerts, `SOLD` alert preservation, and **3×/day** scheduled notification slots (`08:00 AM`, `02:00 PM`, `08:00 PM`).
  - **R4 (`security.py`, `app.py`, `authService.js`, auth screens):** Role-based access control (`farmer`, `fpo_officer`, `admin`), bcrypt password hashing, JWT auth with server-side revocation (`jti`), `.env`-only secrets, input validation, `64 KB` payload cap (`413`), rate limiting (`429`), security headers, restricted CORS, Unique Farmer IDs (`CB-FMR-1001+`), place-scoped FPO visibility, and redacted Admin-only audit log.
  - **R5 (`translations.js`, `LanguageContext.jsx`, `localizeNames.js`, `speechService.js`, `voiceInputService.js`, `OnboardingModal.jsx`):** English/Telugu/Hindi translations (258+ keys), localized market/district/state names, fluent `gTTS` audio output (`POST /api/tts`), multilingual voice-to-input mic buttons, 5-step replayable onboarding, and `360 px` accessible layout.
  - **Role-Specific Dashboards (`FpoDashboard.jsx`, `AdminDashboard.jsx`, `platform_admin.py`):** Unique FPO Officer district dashboard with collapsible `Farmer ID | Ready to Sell` cards, top regional crops, and ready-to-sell alerts; unique Admin Console with Pin-to-Pin architecture/accuracy, Farmers & FPO directory, and feature/update management.
- **Excluded from Git (`.gitignore`):** `.env`, `users_db.json`, `audit_log.json`, `notification_slots.json`, `__pycache__/`, `node_modules/`, `dist/`.

### `5ee8156` — 2026-10-25 — `hemasri`
**Initial commit - CropBridge AI**

- **Stats:** `20 files changed, 10,805 insertions(+)`
- Initial web application setup (`src/`, `app.py`, `train_model.py`, `crop_price_model.joblib`, `README.md`, `package.json`, `vite.config.js`).
