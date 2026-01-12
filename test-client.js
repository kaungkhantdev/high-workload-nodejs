const http = require('http');

const BASE_URL = 'http://localhost:3000';

const request = (method, path, body = null) => {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method,
      headers: { 'Content-Type': 'application/json' }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch {
          resolve(data);
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
};

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const runTests = async () => {
  console.log('\n🚀 Starting High Workload Tests\n');
  console.log('='.repeat(60));

  const tests = [
    { name: 'CPU Intensive', path: '/workload/cpu', body: { iterations: 50000 } },
    { name: 'Memory Intensive', path: '/workload/memory', body: { size: 500000 } },
    { name: 'I/O Intensive', path: '/workload/io', body: { fileCount: 50 } },
    { name: 'Fibonacci', path: '/workload/fibonacci', body: { n: 35 } },
    { name: 'Matrix Multiplication', path: '/workload/matrix', body: { size: 150 } },
    { name: 'Prime Generation', path: '/workload/prime', body: { limit: 50000 } },
    { name: 'String Manipulation', path: '/workload/string', body: { iterations: 20000 } },
    { name: 'JSON Operations', path: '/workload/json', body: { iterations: 5000 } },
    { name: 'Concurrent Async', path: '/workload/concurrent', body: { count: 500 } },
    { name: 'Combined Stress', path: '/workload/combined', body: {} }
  ];

  for (const test of tests) {
    try {
      console.log(`\n⏳ Running: ${test.name}...`);
      const startTime = Date.now();
      const result = await request('POST', test.path, test.body);
      const clientDuration = Date.now() - startTime;
      
      console.log(`✅ ${test.name}`);
      console.log(`   Server Duration: ${result.duration}`);
      console.log(`   Client Duration: ${clientDuration}ms`);
      console.log(`   Result:`, JSON.stringify(result, null, 2).split('\n').map(l => '   ' + l).join('\n'));
      
      await delay(500); // Brief pause between tests
    } catch (error) {
      console.log(`❌ ${test.name} failed: ${error.message}`);
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log('📊 Getting server stats...\n');
  
  const stats = await request('GET', '/stats');
  console.log('Server Stats:', JSON.stringify(stats, null, 2));

  console.log('\n✨ All tests completed!\n');
};

// Concurrent load test
const runConcurrentLoad = async (concurrency = 10, duration = 10000) => {
  console.log(`\n🔥 Running concurrent load test`);
  console.log(`   Concurrency: ${concurrency}`);
  console.log(`   Duration: ${duration}ms\n`);

  const endTime = Date.now() + duration;
  let completed = 0;
  let errors = 0;
  const startTime = Date.now();

  const worker = async () => {
    while (Date.now() < endTime) {
      try {
        await request('POST', '/workload/cpu', { iterations: 10000 });
        completed++;
      } catch {
        errors++;
      }
    }
  };

  const workers = Array(concurrency).fill(null).map(() => worker());
  await Promise.all(workers);

  const elapsed = Date.now() - startTime;
  console.log(`\n📈 Load Test Results:`);
  console.log(`   Completed Requests: ${completed}`);
  console.log(`   Errors: ${errors}`);
  console.log(`   Requests/sec: ${(completed / (elapsed / 1000)).toFixed(2)}`);
  console.log(`   Elapsed Time: ${elapsed}ms`);
};

// Parse command line args
const args = process.argv.slice(2);

if (args[0] === 'load') {
  const concurrency = parseInt(args[1]) || 10;
  const duration = parseInt(args[2]) || 10000;
  runConcurrentLoad(concurrency, duration);
} else {
  runTests();
}
