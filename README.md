# Night Shift — Tech Debt Crew

> Built for the [WeMakeDevs Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift) · Dec 17–23, 2026

A team of four AI agents that runs overnight, finds SonarQube issues in a codebase, fixes them with Tirion, and opens pull requests — while you sleep.

**Built with:** [Tirion](https://www.tirioncode.com) by Sonar · [Omega](https://github.com/future-agi/omega) by Future AGI · [SonarQube Cloud](https://sonarcloud.io)

---

## How it works

```
Scout → Fixer → Checker → Publisher → repeat
```

| Agent | What it does |
|-------|-------------|
| **Scout** | Queries SonarQube Cloud for the next open issue |
| **Fixer** | Calls `tirion --prompt` with the issue context; Tirion rewrites the offending code |
| **Checker** | Runs the test suite and verifies the SonarQube quality gate still passes |
| **Publisher** | Creates a branch, commits the fix, pushes, and opens a descriptive PR |

Each step writes a checkpoint to disk. If the process is killed mid-job and you run `npm run resume`, it picks up from the last completed step — no work is redone. This is the **pull-the-plug** guarantee.

---

## Project structure

```
nightshift/
├── night-shift-agents/        # Omega agent framework project
│   ├── src/
│   │   ├── index.mjs          # Entry point and preflight checks
│   │   ├── workflow.mjs       # Overnight loop with checkpointing
│   │   ├── agents.mjs         # Scout, Fixer, Checker, Publisher definitions
│   │   ├── checkpoint.mjs     # Checkpoint save / load
│   │   ├── logger.mjs         # JSONL run-log writer
│   │   ├── status.mjs         # Quick status check
│   │   ├── morning-report.mjs # Morning report generator
│   │   └── tools/
│   │       ├── sonarqube.mjs
│   │       ├── tirion.mjs
│   │       ├── github.mjs
│   │       └── testing.mjs
│   ├── omega.agent.json
│   ├── omega.workflow.json
│   └── package.json
├── manage-prs.mjs             # Utility: update PR bodies + merge via GitHub API
└── runs/                      # Timestamped run logs (generated at runtime)
```

---

## Prerequisites

- Node.js ≥ 22.18
- [Tirion](https://www.tirioncode.com) installed and connected to a model provider
- [SonarQube Cloud](https://sonarcloud.io) account (free for public repos)
- GitHub fine-grained token with `Pull requests: read & write` on the target repo
- A target repo to fix (your own fork of an open-source project works)

---

## Setup

```bash
# 1. Clone this repo
git clone https://github.com/ShubhamRathore12/night-shift-tech-debt-crew
cd night-shift-tech-debt-crew/night-shift-agents

# 2. Install dependencies
npm install

# 3. Copy and fill in env vars
cp .env.example .env
# Set GITHUB_TOKEN, SONARQUBE_TOKEN, TARGET_REPO_OWNER, TARGET_REPO_NAME

# 4. Connect Tirion to SonarQube
tirion /config vortex
# → Sign in, pick your SonarQube Cloud org and project

# 5. Clone a target repo to fix
git clone https://github.com/YOUR_USERNAME/target-repo target-repo
```

---

## Running

```bash
# Start a fresh overnight run
npm run start:live

# Resume after a crash (pull-the-plug test)
npm run resume

# Check progress from another terminal
npm run status

# Generate the morning report
npm run morning-report
```

---

## Pull-the-plug test

1. Start the crew: `npm run start:live`
2. Wait for one full iteration to complete (watch the logs)
3. Kill the process: `Ctrl+C` or `kill -9 <pid>`
4. Restart: `npm run resume`
5. Confirm finished steps are skipped — the crew continues from the next unfinished step

---

## Managing PRs

```bash
# Preview only (no changes)
GITHUB_TOKEN=ghp_xxx node manage-prs.mjs --dry-run

# Update PR bodies to be descriptive
GITHUB_TOKEN=ghp_xxx node manage-prs.mjs --update-only

# Update bodies and merge all PRs
GITHUB_TOKEN=ghp_xxx node manage-prs.mjs
```

---

## Submission checklist

- [x] Public repo with MIT license and README
- [ ] SonarQube Cloud project link with quality gate passing on `main`
- [ ] Run log (`runs/run-log.jsonl`) with ≥ 6 hours of unattended timestamps
- [ ] Demo video (≤ 3 minutes) showing Tirion, agents running, pull-the-plug test
- [ ] Feedback form on Tirion and Omega filled in at submission
- [ ] Social posts on X and LinkedIn (bonus prize)

---

## License

MIT
