import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Counter } from 'k6/metrics';

// Metrics
const errorRate = new Rate('errors');
const requestCount = new Counter('requests');

// Simple load test config
export const options = {
  vus: 10,              // 10 virtual users
  duration: '30s',      // Run for 30 seconds
  thresholds: {
    http_req_duration: ['p(95)<3000'],
    errors: ['rate<0.1'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

const workloads = [
  { path: '/workload/cpu', body: { iterations: 10000 } },
  { path: '/workload/memory', body: { size: 50000 } },
  { path: '/workload/prime', body: { limit: 20000 } },
  { path: '/workload/matrix', body: { size: 80 } },
  { path: '/workload/json', body: { iterations: 1000 } },
];

export default function () {
  // Pick random workload
  const workload = workloads[Math.floor(Math.random() * workloads.length)];
  
  const response = http.post(
    `${BASE_URL}${workload.path}`,
    JSON.stringify(workload.body),
    { headers: { 'Content-Type': 'application/json' } }
  );

  const success = check(response, {
    'status 200': (r) => r.status === 200,
  });

  errorRate.add(!success);
  requestCount.add(1);

  sleep(0.5);
}
