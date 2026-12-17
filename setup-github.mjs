#!/usr/bin/env node
/**
 * One-time script: creates the GitHub repo under the authenticated user
 * and pushes the nightshift project to it.
 *
 * Usage:
 *   GITHUB_TOKEN=ghp_xxx node setup-github.mjs
 *
 * Token needs: repo (full control) or Contents+Pull requests write.
 * Get one at: https://github.com/settings/tokens
 */

import { execSync } from "child_process";

const TOKEN = process.env.GITHUB_TOKEN;
const REPO_NAME = "night-shift-tech-debt-crew";
const DESCRIPTION = "AI agents that fix SonarQube issues overnight. Built with Tirion + Omega for the WeMakeDevs Night Shift Hackathon.";
const TOPICS = ["hackathon", "ai-agents", "sonarqube", "tirion", "omega", "wemakedevs", "night-shift"];

if (!TOKEN) {
  console.error("Error: GITHUB_TOKEN is not set.");
  console.error("  export GITHUB_TOKEN=ghp_your_token_here");
  console.error("  Get one at: https://github.com/settings/tokens");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "Content-Type": "application/json",
  "User-Agent": "night-shift-setup",
};

async function gh(path, method = "GET", body) {
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok && res.status !== 422) {
    throw new Error(`GitHub ${method} ${path} → ${res.status}: ${text}`);
  }
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

function run(cmd, opts = {}) {
  console.log(`  $ ${cmd}`);
  return execSync(cmd, { stdio: opts.silent ? "pipe" : "inherit", cwd: opts.cwd });
}

async function main() {
  // Auto-detect owner from the token
  const meRes = await gh("/user");
  const OWNER = meRes.data.login;
  console.log(`\nAuthenticated as: ${OWNER}`);
  console.log(`Setting up GitHub repo: ${OWNER}/${REPO_NAME}\n`);

  // 1. Create the repo (422 = already exists, that's fine)
  console.log("── Creating repo ──");
  const { status, data } = await gh("/user/repos", "POST", {
    name: REPO_NAME,
    description: DESCRIPTION,
    private: false,
    auto_init: false,
    has_issues: true,
    has_projects: false,
    has_wiki: false,
    license_template: "mit",
  });

  if (status === 422) {
    console.log("  Repo already exists — continuing.");
  } else {
    console.log(`  ✓ Created: ${data.html_url}`);
  }

  // 2. Set topics
  console.log("\n── Setting repo topics ──");
  await gh(`/repos/${OWNER}/${REPO_NAME}/topics`, "PUT", { names: TOPICS });
  console.log(`  ✓ Topics: ${TOPICS.join(", ")}`);

  // 3. Set up git remote and push
  console.log("\n── Pushing to GitHub ──");
  const repoDir = new URL(".", import.meta.url).pathname;

  try {
    run(`git remote remove origin`, { cwd: repoDir, silent: true });
  } catch {}

  run(
    `git remote add origin https://${OWNER}:${TOKEN}@github.com/${OWNER}/${REPO_NAME}.git`,
    { cwd: repoDir }
  );

  // Stage the new files
  run(`git add README.md manage-prs.mjs`, { cwd: repoDir });

  // Commit if there's anything new
  try {
    run(
      `git commit -m "chore: add README, PR manager script, and repo setup

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>"`,
      { cwd: repoDir }
    );
  } catch {
    console.log("  Nothing new to commit.");
  }

  run(`git push -u origin main`, { cwd: repoDir });

  console.log(`\n✅ Done!\n`);
  console.log(`  Repo:   https://github.com/${OWNER}/${REPO_NAME}`);
  console.log(`  PRs:    https://github.com/${OWNER}/${REPO_NAME}/pulls`);
  console.log(`\nNext steps:`);
  console.log(`  1. Go to https://sonarcloud.io and import this repo`);
  console.log(`  2. Run: tirion /config vortex  (connect Tirion to SonarQube)`);
  console.log(`  3. Star Omega: https://github.com/future-agi/omega`);
  console.log(`  4. On Dec 17: open Tirion in this folder and start building!\n`);
}

main().catch(err => {
  console.error("\nFatal:", err.message);
  process.exit(1);
});
