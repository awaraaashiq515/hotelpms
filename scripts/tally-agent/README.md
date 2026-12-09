# GuestFlow TallyPrime Sync Agent

Lightweight, zero-dependency Node.js (18+) agent that runs on the hotel's Windows PC alongside TallyPrime.

## 1. TallyPrime Setup (Sandbox or Live)
1. Open **TallyPrime** (Educational Mode is free for testing; use dates **1st, 2nd, or last day of a month**).
2. Press **F1 (Help) > Settings > Connectivity > Client/Server configuration**:
   - **TallyPrime acts as**: `Both`
   - **Enable ODBC**: `Yes`
   - **Port**: `9000`
3. Save (`Ctrl+A`) and restart TallyPrime. Open your company (e.g., `GuestFlow Test Hotel`).

## 2. Generate API Key in GuestFlow
1. Open **Hotel Settings > TallyPrime Sync** (`/hotel/settings/tally`).
2. Enter your exact Tally Company Name, enable sync, and click **Generate Key**.

## 3. Run the Agent
```bash
node scripts/tally-agent/index.mjs \
  --api-url=https://your-guestflow-url \
  --api-key=gf_tally_your_key_here
```

Optional flags:
- `--tally-url=http://localhost:9000` (or LAN IP of Tally PC)
- `--interval=60` (poll interval in seconds)
- `--once` (run one sync cycle and exit)

Logs are written daily to `scripts/tally-agent/logs/YYYY-MM-DD.log` and automatically pruned after 30 days.
