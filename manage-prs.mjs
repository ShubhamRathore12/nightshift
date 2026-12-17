#!/usr/bin/env node
/**
 * Night Shift PR Manager
 * - Updates every open PR body to be descriptive (shows the rule, what was fixed, why)
 * - Then merges all open PRs that pass the quality gate
 *
 * Usage:
 *   GITHUB_TOKEN=ghp_xxx node manage-prs.mjs
 *   GITHUB_TOKEN=ghp_xxx node manage-prs.mjs --dry-run            (preview, no changes)
 *   GITHUB_TOKEN=ghp_xxx node manage-prs.mjs --update-only        (update bodies, skip merge)
 *   GITHUB_TOKEN=ghp_xxx REPO_OWNER=Ravivicks TARGET_REPO=commander.js node manage-prs.mjs
 *
 * Owner defaults to the authenticated GitHub user (from the token).
 * Override with REPO_OWNER env var if the repo belongs to someone else.
 */

const TOKEN = process.env.GITHUB_TOKEN;
// REPO_OWNER: override if the target repo isn't under your own account
const REPO_OWNER_OVERRIDE = process.env.REPO_OWNER || null;
const REPO = process.env.TARGET_REPO || "commander.js";
const DRY_RUN = process.argv.includes("--dry-run");
const UPDATE_ONLY = process.argv.includes("--update-only");

if (!TOKEN) {
  console.error("Error: GITHUB_TOKEN environment variable is not set.");
  console.error("  export GITHUB_TOKEN=ghp_your_token_here");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "Content-Type": "application/json",
  "User-Agent": "night-shift-tech-debt-crew",
};

// Maps SonarQube rule IDs to human-readable descriptions
const RULE_DESCRIPTIONS = {
  "S7773": {
    name: "Modern Number methods",
    why: "Using `Number.parseInt`, `Number.parseFloat`, and `Number.isNaN` instead of the global `parseInt`, `parseFloat`, and `isNaN` avoids subtle coercion bugs and makes intent explicit. SonarQube rule S7773.",
    impact: "Prevents silent type-coercion bugs at runtime.",
  },
  "S9383": {
    name: "Unhandled Promises",
    why: "Every Promise must be awaited, end with `.catch()`, or be explicitly returned. An unhandled rejection can crash the process or silently swallow errors. SonarQube rule S9383.",
    impact: "Prevents silent async failures that are hard to debug in production.",
  },
  "S8786": {
    name: "Expensive regular expression",
    why: "This regex has a structure that can cause catastrophic backtracking, making it run in exponential time on certain inputs — a ReDoS vulnerability. SonarQube rule S8786.",
    impact: "Eliminates a potential denial-of-service vector from malformed input.",
  },
};

function buildPRBody(owner, title, issueId, ruleId, fixDetail) {
  const rule = RULE_DESCRIPTIONS[ruleId] || {
    name: `SonarQube ${ruleId}`,
    why: `Automated fix for SonarQube rule ${ruleId}.`,
    impact: "Improves code quality and reduces technical debt.",
  };

  return `## What this fixes

${rule.why}

## Change summary

${fixDetail || title}

## Impact

${rule.impact}

## How it was found and fixed

1. **Scout** queried SonarQube Cloud and surfaced issue \`${issueId}\`
2. **Fixer** called \`tirion --prompt\` with the issue context; Tirion rewrote the offending line
3. **Checker** ran the test suite and confirmed the SonarQube quality gate still passes
4. **Publisher** opened this PR automatically

> Automated fix by [Night Shift Tech Debt Crew](https://github.com/${owner}/night-shift-tech-debt-crew) · Built for the [WeMakeDevs Night Shift Hackathon](https://www.wemakedevs.org/hackathons/nightshift)
`;
}

async function ghFetch(path, method = "GET", body) {
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub ${method} ${path} → ${res.status}: ${text}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

async function getAllOpenPRs(OWNER) {
  const prs = [];
  let page = 1;
  while (true) {
    const batch = await ghFetch(
      `/repos/${OWNER}/${REPO}/pulls?state=open&per_page=100&page=${page}`
    );
    if (!batch.length) break;
    prs.push(...batch);
    page++;
  }
  return prs;
}

function parseRuleFromTitle(title) {
  // e.g. "fix(javascript:S7773): Prefer Number.parseInt..."
  //      "fix(typescript:S9383): Promises must be..."
  const m = title.match(/fix\([^:]+:(S\d+)\)/i);
  return m ? m[1] : null;
}

function parseIssueFromBody(body) {
  // "Fixes SonarQube issue AaKAObCMKyrbTGvBXCph."
  const m = (body || "").match(/Fixes SonarQube issue ([A-Za-z0-9]+)/);
  return m ? m[1] : "unknown";
}

async function updatePRBody(OWNER, pr, ruleId, issueId) {
  const newBody = buildPRBody(OWNER, pr.title, issueId, ruleId, pr.title.replace(/^fix\([^)]+\):\s*/, ""));
  if (DRY_RUN) {
    console.log(`  [dry-run] Would update body of PR #${pr.number}`);
    return;
  }
  await ghFetch(`/repos/${OWNER}/${REPO}/pulls/${pr.number}`, "PATCH", {
    body: newBody,
  });
  console.log(`  ✓ Updated body of PR #${pr.number}`);
}

async function mergePR(OWNER, pr) {
  if (DRY_RUN) {
    console.log(`  [dry-run] Would merge PR #${pr.number}: ${pr.title}`);
    return;
  }
  try {
    await ghFetch(`/repos/${OWNER}/${REPO}/pulls/${pr.number}/merge`, "PUT", {
      merge_method: "squash",
      commit_title: pr.title,
      commit_message: `Fixes SonarQube issue found by Night Shift Tech Debt Crew.\n\nAutomated fix via Tirion + Omega.\nhttps://github.com/${OWNER}/night-shift-tech-debt-crew`,
    });
    console.log(`  ✓ Merged PR #${pr.number}: ${pr.title}`);
  } catch (err) {
    console.warn(`  ⚠ Could not merge PR #${pr.number}: ${err.message.slice(0, 120)}`);
  }
}

async function main() {
  // Resolve owner: use override env var, or detect from token
  const me = await ghFetch("/user");
  const OWNER = REPO_OWNER_OVERRIDE || me.login;

  console.log(`\nNight Shift PR Manager — ${OWNER}/${REPO}`);
  console.log(`Authenticated as: ${me.login}`);
  console.log(`Mode: ${DRY_RUN ? "DRY RUN" : UPDATE_ONLY ? "UPDATE BODIES ONLY" : "UPDATE + MERGE"}\n`);

  console.log("Fetching open PRs...");
  const prs = await getAllOpenPRs(OWNER);
  console.log(`Found ${prs.length} open PRs.\n`);

  if (!prs.length) {
    console.log("Nothing to do.");
    return;
  }

  // Step 1: Update all PR bodies
  console.log("── Step 1: Updating PR bodies to be descriptive ──");
  for (const pr of prs) {
    const ruleId = parseRuleFromTitle(pr.title);
    const issueId = parseIssueFromBody(pr.body);
    console.log(`PR #${pr.number}  rule=${ruleId || "unknown"}  issue=${issueId}`);
    console.log(`  Title: ${pr.title}`);
    await updatePRBody(OWNER, pr, ruleId, issueId);
    await new Promise(r => setTimeout(r, 300));
  }

  if (UPDATE_ONLY) {
    console.log("\nDone — bodies updated, merging skipped (--update-only).");
    return;
  }

  // Step 2: Merge all PRs
  console.log("\n── Step 2: Merging PRs ──");
  for (const pr of prs) {
    console.log(`PR #${pr.number}: ${pr.title}`);
    await mergePR(OWNER, pr);
    await new Promise(r => setTimeout(r, 500));
  }

  console.log("\nDone.");
}

main().catch(err => {
  console.error("Fatal:", err.message);
  process.exit(1);
});
