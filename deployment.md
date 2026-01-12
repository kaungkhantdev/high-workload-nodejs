# AWS Deployment Guide: Load Balancer + Auto Scaling

Deploy the Node.js stress testing app on AWS with Application Load Balancer and Auto Scaling Group.

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                 Application Load Balancer               │
│                    (stress-test-alb)                    │
└─────────────────────────┬───────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────┐
│                     Target Group                         │
│                   (stress-test-tg)                       │
│                                                          │
│   ┌──────────┐    ┌──────────┐    ┌──────────┐          │
│   │Instance 1│    │Instance 2│    │Instance 3│  ◄─ Auto │
│   │  :3000   │    │  :3000   │    │  :3000   │    added │
│   └──────────┘    └──────────┘    └──────────┘          │
└─────────────────────────────────────────────────────────┘
                          ▲
                          │
┌─────────────────────────┴───────────────────────────────┐
│                  Auto Scaling Group                      │
│                   (stress-test-asg)                      │
│                                                          │
│  • Min: 1, Max: 4, Desired: 2                           │
│  • When CPU > 50% → Add instance → Auto-registers       │
│    to Target Group                                       │
│  • When CPU < 50% → Remove instance → Auto-deregisters  │
└─────────────────────────────────────────────────────────┘
```

---

## How Components Connect

| Event | What AWS Does |
|-------|---------------|
| ASG launches new instance | Auto-registers to Target Group → ALB sends traffic |
| ASG terminates instance | Auto-deregisters from Target Group → ALB stops sending traffic |
| Instance fails health check | ALB stops sending traffic → ASG replaces it |

---

## Step 1: Create Launch Template

1. Go to **EC2 → Launch Templates → Create launch template**

2. **Basic settings:**

   | Setting | Value |
   |---------|-------|
   | Name | `stress-test-template` |
   | AMI | Amazon Linux 2023 (free tier) |
   | Instance type | `t2.micro` |
   | Key pair | Select or create one |

3. **Network settings → Security group:** Create new with rules:

   | Type | Port | Source |
   |------|------|--------|
   | SSH | 22 | Your IP |
   | Custom TCP | 3000 | Anywhere (0.0.0.0/0) |

4. **Advanced details → User data:** Paste this script:

   ```bash
   #!/bin/bash
   yum update -y
   yum install -y git nodejs npm

   cd /home/ec2-user
   git clone https://github.com/YOUR_USERNAME/high-workload-nodejs.git
   cd high-workload-nodejs

   npm install -g pm2
   pm2 start server-multicore.js --name stress-server
   pm2 startup
   pm2 save
   ```

   > **Note:** Replace `YOUR_USERNAME` with your GitHub username, or upload code manually.

5. Click **Create launch template**

---

## Step 2: Create Target Group

1. Go to **EC2 → Target Groups → Create target group**

2. **Basic configuration:**

   | Setting | Value |
   |---------|-------|
   | Target type | Instances |
   | Name | `stress-test-tg` |
   | Protocol | HTTP |
   | Port | `3000` |
   | VPC | Default VPC |

3. **Health checks:**

   | Setting | Value |
   |---------|-------|
   | Protocol | HTTP |
   | Path | `/health` |
   | Healthy threshold | `2` |
   | Unhealthy threshold | `3` |
   | Timeout | `5` seconds |
   | Interval | `30` seconds |

4. Click **Next → Create target group** (don't register targets manually)

---

## Step 3: Create Application Load Balancer

1. Go to **EC2 → Load Balancers → Create Load Balancer**

2. Select **Application Load Balancer**

3. **Basic configuration:**

   | Setting | Value |
   |---------|-------|
   | Name | `stress-test-alb` |
   | Scheme | Internet-facing |
   | IP address type | IPv4 |

4. **Network mapping:**

   - VPC: Default VPC
   - Mappings: Select **at least 2 Availability Zones**

5. **Security group:** Create new with rule:

   | Type | Port | Source |
   |------|------|--------|
   | HTTP | 80 | Anywhere (0.0.0.0/0) |

6. **Listeners and routing:**

   | Protocol | Port | Default action |
   |----------|------|----------------|
   | HTTP | 80 | Forward to `stress-test-tg` |

7. Click **Create load balancer**

---

## Step 4: Create Auto Scaling Group

> **Important:** This is where you connect Load Balancer to Auto Scaling!

1. Go to **EC2 → Auto Scaling Groups → Create Auto Scaling group**

2. **Step 1 - Choose launch template:**

   | Setting | Value |
   |---------|-------|
   | Name | `stress-test-asg` |
   | Launch template | `stress-test-template` |

3. **Step 2 - Choose instance launch options:**

   | Setting | Value |
   |---------|-------|
   | VPC | Default VPC |
   | Availability Zones | Select all available subnets |

4. **Step 3 - Configure advanced options (THE KEY CONNECTION):**

   | Setting | Value |
   |---------|-------|
   | Load balancing | ✅ Attach to an existing load balancer |
   | Choose from your load balancer target groups | `stress-test-tg` |
   | Health checks | ✅ Turn on ELB health checks |
   | Health check grace period | `300` seconds |

   > This tells AWS: *"Every instance this Auto Scaling Group creates → automatically register it to the Target Group → Load Balancer will send traffic to it"*

5. **Step 4 - Configure group size and scaling:**

   **Group size:**

   | Setting | Value |
   |---------|-------|
   | Desired capacity | `2` |
   | Minimum capacity | `1` |
   | Maximum capacity | `4` |

   **Scaling policies:**

   | Setting | Value |
   |---------|-------|
   | Scaling policy type | Target tracking scaling policy |
   | Metric type | Average CPU utilization |
   | Target value | `50` |
   | Instance warmup | `300` seconds |

6. Click through remaining steps → **Create Auto Scaling group**

---

## Step 5: Test the Setup

### Wait for instances to be healthy (3-5 minutes)

Check status:
- **EC2 → Instances** - Should see 2 running instances
- **EC2 → Target Groups → stress-test-tg → Targets** - Should show "healthy"

### Get Load Balancer DNS

1. Go to **EC2 → Load Balancers → stress-test-alb**
2. Copy the **DNS name** (e.g., `stress-test-alb-123456789.us-east-1.elb.amazonaws.com`)

### Test endpoints

```bash
# Set your ALB DNS
ALB_DNS="stress-test-alb-xxxxx.region.elb.amazonaws.com"

# Health check
curl http://$ALB_DNS/health

# View stats
curl http://$ALB_DNS/stats

# List endpoints
curl http://$ALB_DNS/
```

### Trigger Auto Scaling (CPU load test)

```bash
# Light CPU burn (5 seconds)
curl -X POST http://$ALB_DNS/burn \
  -H "Content-Type: application/json" \
  -d '{"duration": 5000}'

# Heavy CPU burn - all cores (30 seconds)
curl -X POST http://$ALB_DNS/burn/all \
  -H "Content-Type: application/json" \
  -d '{"duration": 30000}'

# Maximum stress - triggers auto scaling
curl -X POST http://$ALB_DNS/max \
  -H "Content-Type: application/json" \
  -d '{"duration": 60000}'
```

---

## Step 6: Monitor Auto Scaling

### Watch instances scale

1. **EC2 → Auto Scaling Groups → stress-test-asg → Activity**
   - See scaling events in real-time

2. **EC2 → Auto Scaling Groups → stress-test-asg → Monitoring**
   - View CPU utilization graphs

3. **CloudWatch → Metrics → EC2 → Per-Instance Metrics**
   - Detailed CPU, Network, Disk metrics

### Expected behavior

| CPU Utilization | Auto Scaling Action |
|-----------------|---------------------|
| < 50% | Scale in (remove instances, min 1) |
| > 50% | Scale out (add instances, max 4) |

---

## Creation Order Summary

| Order | Resource | Purpose |
|-------|----------|---------|
| 1 | Launch Template | Defines how to create instances |
| 2 | Target Group | Defines health checks (port 3000, path `/health`) |
| 3 | Load Balancer | Routes traffic to Target Group |
| 4 | Auto Scaling Group | Creates instances & connects to Target Group |

---

## Cleanup (Avoid Charges)

Delete resources in this order:

1. **Auto Scaling Group** → EC2 → Auto Scaling Groups → Delete
2. **Load Balancer** → EC2 → Load Balancers → Delete
3. **Target Group** → EC2 → Target Groups → Delete
4. **Launch Template** → EC2 → Launch Templates → Delete
5. **Security Groups** → EC2 → Security Groups → Delete (created ones)

---

## Troubleshooting

### Instances not becoming healthy

1. Check Security Group allows port 3000
2. SSH into instance and verify app is running:
   ```bash
   curl http://localhost:3000/health
   pm2 status
   pm2 logs
   ```

### Auto Scaling not triggering

1. Verify scaling policy is set to CPU 50%
2. Check CloudWatch metrics are being collected
3. Ensure health check grace period has passed (300s)

### 502 Bad Gateway from ALB

1. App not running on instances
2. Wrong port in Target Group (should be 3000)
3. Health check failing - verify `/health` endpoint works

---

## Cost Estimate (Free Tier Eligible)

| Resource | Free Tier |
|----------|-----------|
| t2.micro instances | 750 hours/month |
| Application Load Balancer | 750 hours/month |
| Data transfer | 15 GB/month |

> **Tip:** Stay within free tier by cleaning up resources when done practicing.
