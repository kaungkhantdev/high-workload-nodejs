const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const cluster = require('cluster');
const os = require('os');

const PORT = 3000;
const DATA_DIR = path.join(__dirname, 'data');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// ============================================
// WORKLOAD SIMULATORS
// ============================================

const workloads = {
  // CPU-Intensive: Heavy cryptographic operations
  cpuIntensive: async (iterations = 100000) => {
    const results = [];
    for (let i = 0; i < iterations; i++) {
      const hash = crypto.createHash('sha512');
      hash.update(`data-${i}-${Date.now()}-${Math.random()}`);
      results.push(hash.digest('hex'));
    }
    return { type: 'cpu', iterations, sampleHash: results[0] };
  },

  // Memory-Intensive: Large array operations
  memoryIntensive: async (size = 1000000) => {
    const bigArray = [];
    for (let i = 0; i < size; i++) {
      bigArray.push({
        id: i,
        data: crypto.randomBytes(64).toString('hex'),
        timestamp: Date.now(),
        nested: { value: Math.random() * 1000 }
      });
    }
    
    // Perform operations on the array
    const filtered = bigArray.filter(item => item.nested.value > 500);
    const sorted = filtered.sort((a, b) => a.nested.value - b.nested.value);
    const mapped = sorted.map(item => ({ ...item, processed: true }));
    
    return { 
      type: 'memory', 
      originalSize: size, 
      filteredSize: filtered.length,
      processedCount: mapped.length 
    };
  },

  // I/O-Intensive: File system operations
  ioIntensive: async (fileCount = 100) => {
    const files = [];
    
    // Write files
    for (let i = 0; i < fileCount; i++) {
      const filename = path.join(DATA_DIR, `temp_${Date.now()}_${i}.txt`);
      const content = crypto.randomBytes(10240).toString('hex'); // 20KB per file
      fs.writeFileSync(filename, content);
      files.push(filename);
    }
    
    // Read and process files
    let totalBytes = 0;
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      totalBytes += content.length;
    }
    
    // Cleanup
    for (const file of files) {
      fs.unlinkSync(file);
    }
    
    return { type: 'io', filesProcessed: fileCount, totalBytes };
  },

  // Recursive computation: Fibonacci (intentionally slow)
  fibonacci: async (n = 40) => {
    const fib = (num) => {
      if (num <= 1) return num;
      return fib(num - 1) + fib(num - 2);
    };
    
    const result = fib(n);
    return { type: 'fibonacci', n, result };
  },

  // Matrix operations
  matrixMultiplication: async (size = 200) => {
    const createMatrix = (rows, cols) => {
      return Array.from({ length: rows }, () =>
        Array.from({ length: cols }, () => Math.random() * 100)
      );
    };

    const multiply = (a, b) => {
      const result = [];
      for (let i = 0; i < a.length; i++) {
        result[i] = [];
        for (let j = 0; j < b[0].length; j++) {
          let sum = 0;
          for (let k = 0; k < a[0].length; k++) {
            sum += a[i][k] * b[k][j];
          }
          result[i][j] = sum;
        }
      }
      return result;
    };

    const matrixA = createMatrix(size, size);
    const matrixB = createMatrix(size, size);
    const resultMatrix = multiply(matrixA, matrixB);

    return { 
      type: 'matrix', 
      size: `${size}x${size}`, 
      sampleValue: resultMatrix[0][0] 
    };
  },

  // Prime number generation
  primeGeneration: async (limit = 100000) => {
    const primes = [];
    
    const isPrime = (num) => {
      if (num < 2) return false;
      for (let i = 2; i <= Math.sqrt(num); i++) {
        if (num % i === 0) return false;
      }
      return true;
    };

    for (let i = 2; i <= limit; i++) {
      if (isPrime(i)) primes.push(i);
    }

    return { 
      type: 'prime', 
      limit, 
      primesFound: primes.length, 
      largestPrime: primes[primes.length - 1] 
    };
  },

  // String manipulation heavy
  stringManipulation: async (iterations = 50000) => {
    let result = '';
    
    for (let i = 0; i < iterations; i++) {
      const str = crypto.randomBytes(100).toString('base64');
      result += str.split('').reverse().join('');
      result = result.substring(0, 10000); // Keep trimming to avoid memory explosion
    }

    const finalHash = crypto.createHash('md5').update(result).digest('hex');
    return { type: 'string', iterations, resultLength: result.length, hash: finalHash };
  },

  // JSON parsing/serialization heavy
  jsonIntensive: async (iterations = 10000) => {
    const objects = [];
    
    for (let i = 0; i < iterations; i++) {
      const obj = {
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        data: Array.from({ length: 100 }, (_, idx) => ({
          key: `key_${idx}`,
          value: Math.random(),
          nested: { deep: { deeper: { value: crypto.randomBytes(32).toString('hex') } } }
        }))
      };
      
      const serialized = JSON.stringify(obj);
      const parsed = JSON.parse(serialized);
      objects.push(parsed.id);
    }

    return { type: 'json', iterations, objectsProcessed: objects.length };
  },

  // Concurrent async operations
  concurrentAsync: async (count = 1000) => {
    const tasks = [];
    
    for (let i = 0; i < count; i++) {
      tasks.push(
        new Promise((resolve) => {
          setTimeout(() => {
            const hash = crypto.createHash('sha256')
              .update(`task-${i}`)
              .digest('hex');
            resolve(hash);
          }, Math.random() * 100);
        })
      );
    }

    const results = await Promise.all(tasks);
    return { type: 'concurrent', tasksCompleted: results.length };
  },

  // Combined stress test
  combinedStress: async () => {
    const startTime = Date.now();
    
    const results = await Promise.all([
      workloads.cpuIntensive(10000),
      workloads.memoryIntensive(100000),
      workloads.primeGeneration(50000),
      workloads.matrixMultiplication(100),
      workloads.stringManipulation(5000)
    ]);

    return { 
      type: 'combined', 
      duration: Date.now() - startTime,
      subtasks: results.map(r => r.type)
    };
  }
};

// ============================================
// HTTP SERVER
// ============================================

const parseBody = (req) => {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
  });
};

const sendJson = (res, statusCode, data) => {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data, null, 2));
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;
  const startTime = Date.now();

  console.log(`[${new Date().toISOString()}] ${req.method} ${pathname}`);

  try {
    // Route handling
    if (pathname === '/' && req.method === 'GET') {
      sendJson(res, 200, {
        message: 'High Workload Node.js Server',
        endpoints: {
          'GET /': 'This help message',
          'GET /health': 'Health check',
          'GET /stats': 'Server statistics',
          'POST /workload/cpu': 'CPU intensive task { iterations: number }',
          'POST /workload/memory': 'Memory intensive task { size: number }',
          'POST /workload/io': 'I/O intensive task { fileCount: number }',
          'POST /workload/fibonacci': 'Fibonacci calculation { n: number }',
          'POST /workload/matrix': 'Matrix multiplication { size: number }',
          'POST /workload/prime': 'Prime generation { limit: number }',
          'POST /workload/string': 'String manipulation { iterations: number }',
          'POST /workload/json': 'JSON operations { iterations: number }',
          'POST /workload/concurrent': 'Concurrent async { count: number }',
          'POST /workload/combined': 'Combined stress test',
          'POST /workload/all': 'Run all workloads sequentially'
        }
      });
    }
    
    else if (pathname === '/health' && req.method === 'GET') {
      sendJson(res, 200, { 
        status: 'healthy', 
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
      });
    }
    
    else if (pathname === '/stats' && req.method === 'GET') {
      const memUsage = process.memoryUsage();
      sendJson(res, 200, {
        memory: {
          heapUsed: `${(memUsage.heapUsed / 1024 / 1024).toFixed(2)} MB`,
          heapTotal: `${(memUsage.heapTotal / 1024 / 1024).toFixed(2)} MB`,
          external: `${(memUsage.external / 1024 / 1024).toFixed(2)} MB`,
          rss: `${(memUsage.rss / 1024 / 1024).toFixed(2)} MB`
        },
        cpu: os.cpus().length,
        platform: os.platform(),
        nodeVersion: process.version,
        uptime: `${process.uptime().toFixed(2)} seconds`,
        pid: process.pid
      });
    }
    
    else if (pathname.startsWith('/workload/') && req.method === 'POST') {
      const workloadType = pathname.split('/')[2];
      const body = await parseBody(req);
      
      // Map URL paths to workload functions
      const workloadMap = {
        'cpu': 'cpuIntensive',
        'memory': 'memoryIntensive',
        'io': 'ioIntensive',
        'fibonacci': 'fibonacci',
        'matrix': 'matrixMultiplication',
        'prime': 'primeGeneration',
        'string': 'stringManipulation',
        'json': 'jsonIntensive',
        'concurrent': 'concurrentAsync',
        'combined': 'combinedStress'
      };
      
      if (workloadType === 'all') {
        const allResults = {};
        for (const [name, fn] of Object.entries(workloads)) {
          if (name !== 'combinedStress') {
            const taskStart = Date.now();
            allResults[name] = await fn();
            allResults[name].duration = `${Date.now() - taskStart}ms`;
          }
        }
        sendJson(res, 200, {
          results: allResults,
          totalDuration: `${Date.now() - startTime}ms`
        });
      }
      else if (workloadMap[workloadType]) {
        const workloadFn = workloads[workloadMap[workloadType]];
        const param = body.iterations || body.size || body.fileCount || 
                      body.n || body.limit || body.count;
        const result = await workloadFn(param);
        sendJson(res, 200, {
          ...result,
          duration: `${Date.now() - startTime}ms`
        });
      }
      else {
        sendJson(res, 404, { error: `Unknown workload: ${workloadType}` });
      }
    }
    
    else {
      sendJson(res, 404, { error: 'Not found' });
    }
    
  } catch (error) {
    console.error('Error:', error);
    sendJson(res, 500, { 
      error: error.message,
      duration: `${Date.now() - startTime}ms`
    });
  }
});

server.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║         HIGH WORKLOAD NODE.JS SERVER                      ║
╠═══════════════════════════════════════════════════════════╣
║  Server running on: http://localhost:${PORT}                 ║
║  Process ID: ${process.pid.toString().padEnd(43)}║
║  Node Version: ${process.version.padEnd(41)}║
╚═══════════════════════════════════════════════════════════╝

Available workload endpoints:
  • POST /workload/cpu        - CPU intensive (hashing)
  • POST /workload/memory     - Memory intensive (array ops)
  • POST /workload/io         - I/O intensive (file ops)
  • POST /workload/fibonacci  - Recursive fibonacci
  • POST /workload/matrix     - Matrix multiplication
  • POST /workload/prime      - Prime number generation
  • POST /workload/string     - String manipulation
  • POST /workload/json       - JSON parse/serialize
  • POST /workload/concurrent - Concurrent async tasks
  • POST /workload/combined   - Combined stress test
  • POST /workload/all        - Run all workloads
`);
});
