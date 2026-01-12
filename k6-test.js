import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

// Custom metrics
const errorRate = new Rate('errors');
const cpuDuration = new Trend('cpu_workload_duration');
const memoryDuration = new Trend('memory_workload_duration');
const primeDuration = new Trend('prime_workload_duration');

// Test configuration
export const options = {
  scenarios: {
    // Smoke test
    smoke: {
      executor: 'constant-vus',
      vus: 1,
      duration: '10s',
      startTime: '0s',
      tags: { scenario: 'smoke' },
    },
    // Load test
    load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 10 },  // Ramp up to 10 users
        { duration: '1m', target: 10 },   // Stay at 10 users
        { duration: '30s', target: 20 },  // Ramp up to 20 users
        { duration: '1m', target: 20 },   // Stay at 20 users
        { duration: '30s', target: 0 },   // Ramp down
      ],
      startTime: '15s',
      tags: { scenario: 'load' },
    },
    // Stress test
    stress: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '20s', target: 50 },  // Ramp up quickly
        { duration: '30s', target: 50 },  // Hold
        { duration: '10s', target: 0 },   // Ramp down
      ],
      startTime: '4m',
      tags: { scenario: 'stress' },
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<5000'],  // 95% of requests under 5s
    errors: ['rate<0.1'],                // Error rate under 10%
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

// Workload configurations
const workloads = {
  cpu: { path: '/workload/cpu', body: { iterations: 20000 } },
  memory: { path: '/workload/memory', body: { size: 100000 } },
  io: { path: '/workload/io', body: { fileCount: 20 } },
  fibonacci: { path: '/workload/fibonacci', body: { n: 30 } },
  matrix: { path: '/workload/matrix', body: { size: 100 } },
  prime: { path: '/workload/prime', body: { limit: 30000 } },
  string: { path: '/workload/string', body: { iterations: 10000 } },
  json: { path: '/workload/json', body: { iterations: 2000 } },
  concurrent: { path: '/workload/concurrent', body: { count: 200 } },
};

// Helper function to make POST requests
function postWorkload(workloadName) {
  const workload = workloads[workloadName];
  const url = `${BASE_URL}${workload.path}`;
  const payload = JSON.stringify(workload.body);
  const params = {
    headers: { 'Content-Type': 'application/json' },
    tags: { workload: workloadName },
  };

  const response = http.post(url, payload, params);
  
  const success = check(response, {
    'status is 200': (r) => r.status === 200,
    'response has duration': (r) => JSON.parse(r.body).duration !== undefined,
  });

  errorRate.add(!success);
  
  return response;
}

// Health check
export function healthCheck() {
  const response = http.get(`${BASE_URL}/health`);
  check(response, {
    'health check passed': (r) => r.status === 200,
    'status is healthy': (r) => JSON.parse(r.body).status === 'healthy',
  });
}

// Main test function
export default function () {
  // Random workload selection for realistic load pattern
  const workloadNames = Object.keys(workloads);
  const randomWorkload = workloadNames[Math.floor(Math.random() * workloadNames.length)];
  
  const response = postWorkload(randomWorkload);
  
  // Track specific workload durations
  if (response.status === 200) {
    const body = JSON.parse(response.body);
    const duration = parseInt(body.duration);
    
    if (randomWorkload === 'cpu') cpuDuration.add(duration);
    if (randomWorkload === 'memory') memoryDuration.add(duration);
    if (randomWorkload === 'prime') primeDuration.add(duration);
  }

  sleep(Math.random() * 2 + 0.5); // Random sleep between 0.5-2.5s
}

// Setup function - runs once before tests
export function setup() {
  console.log(`Testing against: ${BASE_URL}`);
  
  // Verify server is running
  const healthResponse = http.get(`${BASE_URL}/health`);
  if (healthResponse.status !== 200) {
    throw new Error('Server is not healthy!');
  }
  
  console.log('Server health check passed');
  return { startTime: new Date().toISOString() };
}

// Teardown function - runs once after tests
export function teardown(data) {
  console.log(`Test started at: ${data.startTime}`);
  console.log(`Test ended at: ${new Date().toISOString()}`);
  
  // Get final stats
  const statsResponse = http.get(`${BASE_URL}/stats`);
  if (statsResponse.status === 200) {
    console.log('Final server stats:', statsResponse.body);
  }
}
