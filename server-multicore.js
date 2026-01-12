const http = require('http');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const os = require('os');
const crypto = require('crypto');

const PORT = 3000;
const NUM_CPUS = os.cpus().length;

// ============================================
// WORKER THREAD CODE
// ============================================
const workerCode = `
const { parentPort } = require('worker_threads');
const crypto = require('crypto');

parentPort.on('message', (msg) => {
  const { task, params, id } = msg;
  const start = Date.now();
  let result;

  switch (task) {
    case 'burn':
      // Pure CPU burn for N milliseconds
      const end = Date.now() + (params.duration || 1000);
      let ops = 0;
      while (Date.now() < end) {
        for (let i = 0; i < 10000; i++) {
          Math.sqrt(Math.random() * 999999999);
          Math.pow(Math.random(), Math.random());
          Math.sin(ops) * Math.cos(ops);
        }
        ops++;
      }
      result = { ops: ops * 10000 };
      break;

    case 'hash':
      // Hash flooding
      const hashes = [];
      for (let i = 0; i < (params.count || 100000); i++) {
        const h = crypto.createHash('sha512');
        h.update(crypto.randomBytes(64));
        hashes.push(h.digest('hex'));
      }
      result = { hashes: hashes.length };
      break;

    case 'pbkdf2':
      // PBKDF2 is extremely CPU intensive
      for (let i = 0; i < (params.iterations || 10); i++) {
        crypto.pbkdf2Sync('password', crypto.randomBytes(32), 100000, 64, 'sha512');
      }
      result = { iterations: params.iterations || 10 };
      break;

    case 'matrix':
      // Matrix multiplication
      const size = params.size || 300;
      const a = Array.from({ length: size }, () => Array.from({ length: size }, () => Math.random()));
      const b = Array.from({ length: size }, () => Array.from({ length: size }, () => Math.random()));
      const c = Array.from({ length: size }, () => new Array(size).fill(0));
      for (let i = 0; i < size; i++) {
        for (let j = 0; j < size; j++) {
          for (let k = 0; k < size; k++) {
            c[i][j] += a[i][k] * b[k][j];
          }
        }
      }
      result = { size };
      break;

    case 'fib':
      // Recursive fibonacci
      const fib = (n) => n <= 1 ? n : fib(n - 1) + fib(n - 2);
      result = { value: fib(params.n || 40) };
      break;

    case 'prime':
      // Prime sieve
      const limit = params.limit || 1000000;
      const sieve = new Array(limit + 1).fill(true);
      for (let i = 2; i * i <= limit; i++) {
        if (sieve[i]) {
          for (let j = i * i; j <= limit; j += i) sieve[j] = false;
        }
      }
      result = { primes: sieve.filter(Boolean).length - 2 };
      break;

    default:
      result = { error: 'Unknown task' };
  }

  parentPort.postMessage({ id, result, duration: Date.now() - start });
});
`;

// ============================================
// MAIN SERVER
// ============================================
if (isMainThread) {
  // Create worker pool
  const workers = [];
  const pendingTasks = new Map();
  let taskIdCounter = 0;
  let workerIndex = 0;

  // Spawn workers for all cores
  for (let i = 0; i < NUM_CPUS; i++) {
    const worker = new Worker(workerCode, { eval: true });
    
    worker.on('message', (msg) => {
      const { id, result, duration } = msg;
      const pending = pendingTasks.get(id);
      if (pending) {
        pending.resolve({ ...result, duration: `${duration}ms`, worker: i });
        pendingTasks.delete(id);
      }
    });

    worker.on('error', (err) => {
      console.error(`Worker ${i} error:`, err);
    });

    workers.push(worker);
  }

  // Dispatch task to workers (round-robin)
  const dispatch = (task, params) => {
    return new Promise((resolve, reject) => {
      const id = taskIdCounter++;
      pendingTasks.set(id, { resolve, reject });
      
      // Round-robin worker selection
      workers[workerIndex].postMessage({ task, params, id });
      workerIndex = (workerIndex + 1) % NUM_CPUS;
    });
  };

  // Dispatch to ALL workers simultaneously
  const dispatchAll = async (task, params) => {
    const promises = workers.map((worker, i) => {
      return new Promise((resolve) => {
        const id = taskIdCounter++;
        pendingTasks.set(id, { resolve });
        worker.postMessage({ task, params, id });
      });
    });
    return Promise.all(promises);
  };

  // HTTP Server
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const path = url.pathname;

    const json = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data, null, 2));
    };

    const parseBody = () => new Promise((resolve) => {
      let body = '';
      req.on('data', c => body += c);
      req.on('end', () => resolve(body ? JSON.parse(body) : {}));
    });

    try {
      if (path === '/') {
        json(200, {
          message: '🔥 High CPU Server (Multi-threaded)',
          cores: NUM_CPUS,
          endpoints: {
            'POST /burn': 'CPU burn { duration: ms } - uses 1 worker',
            'POST /burn/all': 'CPU burn ALL cores { duration: ms }',
            'POST /hash': 'Hash flood { count: number }',
            'POST /hash/all': 'Hash flood ALL cores',
            'POST /pbkdf2': 'PBKDF2 stress { iterations: number }',
            'POST /pbkdf2/all': 'PBKDF2 ALL cores',
            'POST /matrix': 'Matrix multiply { size: number }',
            'POST /matrix/all': 'Matrix ALL cores',
            'POST /fib': 'Fibonacci { n: number }',
            'POST /fib/all': 'Fibonacci ALL cores',
            'POST /prime': 'Prime sieve { limit: number }',
            'POST /prime/all': 'Prime sieve ALL cores',
            'POST /max': '🔥 MAX STRESS - all tasks on all cores'
          }
        });
      }
      else if (path === '/stats') {
        const mem = process.memoryUsage();
        json(200, {
          workers: NUM_CPUS,
          memory: `${(mem.heapUsed / 1024 / 1024).toFixed(1)}MB`,
          uptime: `${process.uptime().toFixed(1)}s`
        });
      }
      else if (req.method === 'POST') {
        const body = await parseBody();
        const isAll = path.endsWith('/all');
        const task = path.replace('/all', '').substring(1);

        if (task === 'max') {
          // MAX STRESS - run everything on all cores
          const results = await Promise.all([
            dispatchAll('burn', { duration: 2000 }),
            dispatchAll('hash', { count: 50000 }),
            dispatchAll('pbkdf2', { iterations: 5 }),
            dispatchAll('matrix', { size: 200 }),
          ]);
          json(200, { stress: 'MAXIMUM', results: results.flat() });
        }
        else if (isAll) {
          const results = await dispatchAll(task, body);
          json(200, { task, cores: NUM_CPUS, results });
        }
        else {
          const result = await dispatch(task, body);
          json(200, { task, ...result });
        }
      }
      else {
        json(404, { error: 'Not found' });
      }
    } catch (err) {
      json(500, { error: err.message });
    }
  });

  server.listen(PORT, () => {
    console.log(`
╔═══════════════════════════════════════════════════════════╗
║          🔥 HIGH CPU SERVER (MULTI-THREADED) 🔥           ║
╠═══════════════════════════════════════════════════════════╣
║  URL: http://localhost:${PORT}                               ║
║  Workers: ${NUM_CPUS} (one per CPU core)                           ║
╚═══════════════════════════════════════════════════════════╝

Endpoints to MAX OUT your CPU:
  POST /burn/all      - Pure CPU burn on ALL cores
  POST /hash/all      - Hash flooding on ALL cores  
  POST /pbkdf2/all    - PBKDF2 (very heavy) on ALL cores
  POST /matrix/all    - Matrix ops on ALL cores
  POST /max           - 🔥 EVERYTHING at once

Example:
  curl -X POST http://localhost:3000/burn/all -H "Content-Type: application/json" -d '{"duration":5000}'
`);
  });
}
