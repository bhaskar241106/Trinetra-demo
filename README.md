# TRINETRA — Multimodal Disaster Intelligence & Geospatial Damage Assessment

Interactive 9-slide 3D engineering presentation & command assessment engine for **Raghu Engineering College (`17.9935° N, 83.4168° E`, Dakamarri, Visakhapatnam, Andhra Pradesh)** addressing Problem Statement 4.

## Key Capabilities
- **Direct 3D OpenStreetMap + GeoJSON World (`MapLibre GL JS` + `Three.js` CustomLayer):** 38 AutoCAD-grade multi-floor Raghu campus structures (including courtyard wings) welded directly onto live 3D OpenStreetMap architectural paper & Satellite 3D basemaps.
- **Interactive Geofence Disaster Localization:** Locate, resize (`30m–150m`), or erase the seismic geofence directly on the 3D campus to drive dynamic structural damage, fracture/rebar shatter, and recalculated backend priority rankings.
- **Multimodal Acquisition & Exterior Convoy Deployment:** Button-triggered Sentinel-1/2 orbital scan (`Satellite POV` gimbal) and 2 AP Police Patrol SUVs + 5 Khaki officers entering from NH-26 External Highway through the main campus gate.
- **Real Backend Intelligence Pipeline (`FastAPI` + `OpenCV` + `Scikit-learn`):** Satellite CV edge/debris change detection, TF-IDF + Logistic Regression incident classification, modality contribution breakdown, explicit conflict detection (`REC-09` / `REC-15`), non-fabricated reference evaluation metrics, and `CSV` / `GeoJSON` / `PDF` / `GLB` / `PNG` exports.

## Run Locally
1. **Backend (`FastAPI` on `:8000`):**
   ```bash
   uvicorn backend.main:app --host 127.0.0.1 --port 8000
   ```
2. **Frontend (`Vite` + `React` on `:5173`):**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://127.0.0.1:5173/`.
