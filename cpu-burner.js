const { Worker, isMainThread, parentPort } = require('worker_threads');
const os = require('os');

const NUM_CPUS = os.cpus().length; // 8 on M1

// ============================================
// WORKER CODE - Pure CPU burn
// ============================================
if (!isMainThread) {
  // Infinite CPU burn loop
  const burn = () => {
    while (true) {
      // Heavy math - no async, no waiting
      for (let i = 0; i < 1000000; i++) {
        Math.sqrt(Math.random() * 999999999);
        Math.pow(Math.random(), Math.random());
        Math.sin(i) * Math.cos(i) * Math.tan(i % 1000);
        Math.log(Math.abs(Math.random() * 1000) + 1);
        Math.atan2(Math.random(), Math.random());
      }
    }
  };
  burn();
}

// ============================================
// MAIN THREAD - Spawn workers for all cores
// ============================================
if (isMainThread) {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║              🔥 CPU BURNER - M1 KILLER 🔥                 ║
╠═══════════════════════════════════════════════════════════╣
║  Cores detected: ${NUM_CPUS.toString().padEnd(40)}║
║  Spawning ${NUM_CPUS} worker threads...                            ║
╚═══════════════════════════════════════════════════════════╝
`);

  const workers = [];

  // Spawn a worker for EACH CPU core
  for (let i = 0; i < NUM_CPUS; i++) {
    const worker = new Worker(__filename);
    workers.push(worker);
    console.log(`  ✓ Worker ${i + 1} started`);
  }

  console.log(`\n🔥 All ${NUM_CPUS} cores burning! Press Ctrl+C to stop.\n`);

  // Monitor CPU usage
  let lastCpus = os.cpus();
  
  setInterval(() => {
    const currentCpus = os.cpus();
    let totalIdle = 0;
    let totalTick = 0;

    for (let i = 0; i < currentCpus.length; i++) {
      const lastTimes = lastCpus[i].times;
      const currTimes = currentCpus[i].times;

      const idle = currTimes.idle - lastTimes.idle;
      const total = (currTimes.user - lastTimes.user) +
                    (currTimes.nice - lastTimes.nice) +
                    (currTimes.sys - lastTimes.sys) +
                    (currTimes.irq - lastTimes.irq) +
                    idle;

      totalIdle += idle;
      totalTick += total;
    }

    lastCpus = currentCpus;
    const usage = ((1 - totalIdle / totalTick) * 100).toFixed(1);
    const mem = process.memoryUsage();
    
    console.log(`CPU: ${usage}% | Memory: ${(mem.heapUsed / 1024 / 1024).toFixed(1)}MB | Workers: ${workers.length}`);
  }, 1000);

  // Graceful shutdown
  process.on('SIGINT', () => {
    console.log('\n\nShutting down workers...');
    workers.forEach(w => w.terminate());
    process.exit(0);
  });
}
