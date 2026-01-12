import http from 'k6/http';
import { check, sleep } from 'k6';

// AGGRESSIVE config to hit 90%+ CPU
export const options = {
  scenarios: {
    burn_all_cores: {
      executor: 'constant-vus',
      vus: 20,           // 20 concurrent users
      duration: '60s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<30000'], // Allow up to 30s responses
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

const heavyEndpoints = [
  { path: '/burn/all', body: { duration: 3000 } },      // 3 sec burn ALL cores
  { path: '/pbkdf2/all', body: { iterations: 10 } },    // PBKDF2 is brutal
  { path: '/hash/all', body: { count: 100000 } },       // 100k hashes per core
  { path: '/matrix/all', body: { size: 300 } },         // 300x300 matrix
];

export default function () {
  // Pick random heavy endpoint
  const endpoint = heavyEndpoints[Math.floor(Math.random() * heavyEndpoints.length)];
  
  const res = http.post(
    `${BASE_URL}${endpoint.path}`,
    JSON.stringify(endpoint.body),
    { 
      headers: { 'Content-Type': 'application/json' },
      timeout: '60s',
    }
  );

  check(res, { 'status 200': (r) => r.status === 200 });
  
  // Minimal sleep to keep hammering
  sleep(0.1);
}
