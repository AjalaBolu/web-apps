# Campus Shuttle Tracking and Arrival Prediction System

Final-year project prototype: simulated GPS positions go to a Flask API, are stored in SQLite and shown on a live map with arrival-time estimates.

The app, its setup steps, demo accounts and deployment notes are in [`shuttle_tracker/`](shuttle_tracker) (see its README and `DEPLOY.md`).

## What it includes

- **Student map** (Leaflet) with shuttles, stops, routes, destination and ETA
- **Driver console** to pick a route and start or stop a trip
- **Admin dashboard** to manage shuttles, drivers, stops and active trips
- Server-side GPS simulator and ETA calculation (`simulator.py`, `eta.py`)
- Render deployment file (`render.yaml`)

Stack: Flask, SQLite, Leaflet, plain HTML and JavaScript.
