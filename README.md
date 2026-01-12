# High Workload Node.js Server

Pure vanilla Node.js stress testing application with multi-core support. Designed to push CPU to 90%+ on M1 Macs.

## Files Overview

| File | Description |
|------|-------------|
| `server.js` | Single-threaded server (basic workloads) |
| `server-multicore.js` | Multi-threaded server (uses all CPU cores) |
| `cpu-burner.js` | Instant CPU burner (no HTTP, just burns all cores) |
| `test-client.js` | Native Node.js test client |
| `k6-test.js` | Full k6 scenario test (smoke → load → stress) |
| `k6-quick.js` | Quick k6 test for rapid iteration |
| `k6-90percent.js` | Aggressive k6 test to hit 90%+ CPU |

## Quick Start

### Option 1: Instant 90% CPU (No Server)
```bash
node cpu-burner.js
# Press Ctrl+C to stop
```

### Option 2: Multi-core Server + k6
```bash
# Terminal 1
node server-multicore.js

# Terminal 2
k6 run k6-90percent.js
```

### Option 3: Single-threaded Server
```bash
# Terminal 1
node server.js

# Terminal 2
node test-client.js
# or
k6 run k6-quick.js
```

## Install k6

```bash
# macOS
brew install k6

# Ubuntu/Debian
sudo gpg -k
sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update
sudo apt-get install k6

# Windows
choco install k6

# Docker
docker run -i grafana/k6 run - <k6-quick.js
```

## Endpoints

### Single-threaded Server (`server.js`)

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Health check |
| `/stats` | GET | Server statistics |
| `/workload/cpu` | POST | SHA-512 hashing `{ iterations }` |
| `/workload/memory` | POST | Array operations `{ size }` |
| `/workload/io` | POST | File read/write `{ fileCount }` |
| `/workload/fibonacci` | POST | Recursive fib `{ n }` |
| `/workload/matrix` | POST | Matrix multiply `{ size }` |
| `/workload/prime` | POST | Prime sieve `{ limit }` |
| `/workload/string` | POST | String ops `{ iterations }` |
| `/workload/json` | POST | JSON parse/stringify `{ iterations }` |
| `/workload/concurrent` | POST | Async tasks `{ count }` |
| `/workload/combined` | POST | Combined stress |
| `/workload/all` | POST | Run all workloads |

### Multi-core Server (`server-multicore.js`) 🔥

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/burn` | POST | CPU burn 1 worker `{ duration }` |
| `/burn/all` | POST | CPU burn ALL cores `{ duration }` |
| `/hash` | POST | Hash flood 1 worker `{ count }` |
| `/hash/all` | POST | Hash flood ALL cores |
| `/pbkdf2` | POST | PBKDF2 stress `{ iterations }` |
| `/pbkdf2/all` | POST | PBKDF2 ALL cores (very heavy) |
| `/matrix` | POST | Matrix multiply `{ size }` |
| `/matrix/all` | POST | Matrix ALL cores |
| `/fib` | POST | Fibonacci `{ n }` |
| `/fib/all` | POST | Fibonacci ALL cores |
| `/prime` | POST | Prime sieve `{ limit }` |
| `/prime/all` | POST | Prime sieve ALL cores |
| `/max` | POST | 🔥 EVERYTHING at once |

## npm Scripts

```bash
npm start              # Start single-threaded server
npm run start:multicore # Start multi-core server
npm run burn           # Instant CPU burner
npm test               # Run test-client.js
npm run k6             # Full k6 scenario test
npm run k6:quick       # Quick k6 test
npm run k6:90          # Aggressive 90% CPU test
npm run k6:max         # Maximum stress (50 VUs, 2min)
```

## Example Commands

```bash
# Test multicore server endpoints
curl -X POST http://localhost:3000/burn/all \
  -H "Content-Type: application/json" \
  -d '{"duration": 5000}'

curl -X POST http://localhost:3000/pbkdf2/all \
  -H "Content-Type: application/json" \
  -d '{"iterations": 20}'

curl -X POST http://localhost:3000/max

# k6 with custom settings
k6 run --vus 30 --duration 1m k6-90percent.js
k6 run -e BASE_URL=http://your-server:3000 k6-test.js
```

## Why 40% vs 90%?

- **Single-threaded** (`server.js`): Node.js runs on 1 core = ~12% max on 8-core M1
- **Multi-threaded** (`server-multicore.js`): Uses Worker Threads = all 8 cores = 90%+

## Sample k6 Output

```
  scenarios: (100.00%) 1 scenario, 20 max VUs, 1m30s max duration
           * burn_all_cores: 20 looping VUs for 1m0s

     ✓ status 200

     checks.....................: 100.00% ✓ 156   ✗ 0
     http_req_duration..........: avg=7.2s  min=3.1s  max=12.4s
     http_reqs..................: 156     2.6/s
     iterations.................: 156     2.6/s
```
