import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const examplePath = resolve(rootDir, "wrangler.example.jsonc");
const wranglerPath = resolve(rootDir, "wrangler.jsonc");
const wranglerBin = resolve(rootDir, "node_modules/.bin/wrangler");

function runWrangler(args, opts = {}) {
  return execFileSync(wranglerBin, args, {
    cwd: rootDir,
    encoding: "utf8",
    stdio: opts.stdio ?? "pipe",
    input: opts.input,
  });
}

function putSecret(name, value) {
  execFileSync(wranglerBin, ["secret", "put", name], {
    cwd: rootDir,
    input: value,
    stdio: ["pipe", "inherit", "inherit"],
  });
}

function stripJsonComments(text) {
  return text.replace(/^\s*\/\/.*$/gm, "");
}

async function main() {
  const rl = createInterface({ input, output });
  try {
    console.log("\n=== Family Calendar Guided Setup ===\n");

    if (existsSync(wranglerPath)) {
      const existing = readFileSync(wranglerPath, "utf8");
      if (!existing.includes("REPLACE_WITH_")) {
        const ans = await rl.question(
          "wrangler.jsonc already exists with real IDs. Overwrite it? (y/N): ",
        );
        if (ans.trim().toLowerCase() !== "y") {
          console.log("Aborted without modifying wrangler.jsonc.");
          return;
        }
      }
    }

    const askDefault = async (prompt, fallback) => {
      const ans = (await rl.question(`${prompt} [${fallback}]: `)).trim();
      return ans || fallback;
    };

    const workerName = await askDefault("Cloudflare Worker name", "family-calendar");
    const calendarTitle = await askDefault("Calendar title", "Family Calendar");
    const childName = await askDefault("Child's display name (blue)", "Rami");
    const parent1Name = await askDefault("Parent 1 display name (red)", "Daddy");
    const parent2Name = await askDefault("Parent 2 display name (orange)", "Mommy");
    const lunchProgram = await askDefault("School lunch program label", "School Foodies");
    const defaultTz = await askDefault(
      "Home IANA timezone",
      "America/Los_Angeles",
    );

    const parent1Email = (
      await rl.question(`Parent 1 (${parent1Name}) Google email: `)
    )
      .trim()
      .toLowerCase();
    const parent2Email = (
      await rl.question(`Parent 2 (${parent2Name}) Google email (optional): `)
    )
      .trim()
      .toLowerCase();

    const allowedEmails = [parent1Email, parent2Email].filter(Boolean).join(",");
    if (!allowedEmails) {
      throw new Error("At least one parent Google email is required.");
    }

    // 1. Check Wrangler login
    console.log("\nChecking Cloudflare authentication...");
    const whoami = spawnSync(wranglerBin, ["whoami"], {
      cwd: rootDir,
      encoding: "utf8",
    });
    if (whoami.status !== 0) {
      console.log("Opening Cloudflare login...");
      execFileSync(wranglerBin, ["login"], { cwd: rootDir, stdio: "inherit" });
    } else {
      console.log("Cloudflare login OK.");
    }

    // 2. Create D1 & KV
    const dbName = `${workerName}-db`;
    console.log(`\nCreating D1 database "${dbName}"...`);
    const d1Out = runWrangler(["d1", "create", dbName], { input: "n\n" });
    const d1Match = /"database_id":\s*"([^"]+)"/.exec(d1Out);
    if (!d1Match) {
      throw new Error(`Could not parse database_id from wrangler output:\n${d1Out}`);
    }
    const d1Id = d1Match[1];
    console.log(`D1 created: ${d1Id}`);

    console.log("\nCreating KV namespace OAUTH_KV...");
    const kvOut = runWrangler(["kv", "namespace", "create", "OAUTH_KV"], {
      input: "n\n",
    });
    const kvMatch = /"id":\s*"([^"]+)"/.exec(kvOut);
    if (!kvMatch) {
      throw new Error(`Could not parse KV namespace id from wrangler output:\n${kvOut}`);
    }
    const kvId = kvMatch[1];
    console.log(`KV created: ${kvId}`);

    // 3. Write wrangler.jsonc
    const config = JSON.parse(stripJsonComments(readFileSync(examplePath, "utf8")));
    config.name = workerName;
    config.vars = {
      CALENDAR_TITLE: calendarTitle,
      CHILD_NAME: childName,
      PARENT1_NAME: parent1Name,
      PARENT2_NAME: parent2Name,
      LUNCH_PROGRAM_NAME: lunchProgram,
      DEFAULT_TIMEZONE: defaultTz,
    };
    config.d1_databases[0].database_name = dbName;
    config.d1_databases[0].database_id = d1Id;
    config.kv_namespaces[0].id = kvId;
    writeFileSync(wranglerPath, JSON.stringify(config, null, 2) + "\n", "utf8");
    console.log("\nWrote wrangler.jsonc.");

    // 4. Apply D1 migrations
    console.log("\nApplying D1 migrations remotely...");
    runWrangler(["d1", "migrations", "apply", dbName, "--remote"], {
      stdio: "inherit",
      input: "yes\n",
    });

    // 5. Build CSS + Deploy Worker
    console.log("\nBuilding CSS and deploying Worker...");
    execFileSync("node", ["scripts/build-css.mjs"], {
      cwd: rootDir,
      stdio: "inherit",
    });
    const deployOut = runWrangler(["deploy"]);
    console.log(deployOut);
    const urlMatch = /(https:\/\/[^\s]+\.workers\.dev)/.exec(deployOut);
    const workerUrl = urlMatch ? urlMatch[1] : `https://${workerName}.<your-subdomain>.workers.dev`;

    // 6. Set secrets
    const viewToken = randomBytes(24).toString("hex");
    console.log("\nSetting Worker secrets...");
    putSecret("VIEW_TOKEN", viewToken);
    putSecret("ALLOWED_EMAILS", allowedEmails);
    if (parent1Email) putSecret("PARENT1_EMAIL", parent1Email);
    if (parent2Email) putSecret("PARENT2_EMAIL", parent2Email);

    console.log("\nNow set up your Google Cloud OAuth Web Application client:");
    console.log("  1. Go to https://console.cloud.google.com/auth/audience");
    console.log("     Choose External, keep status in Testing, and add your email(s) as Test users.");
    console.log("  2. Go to https://console.cloud.google.com/auth/clients -> Create Web application client.");
    console.log(`  3. Add Authorized redirect URI:\n     ${workerUrl}/callback\n`);

    const googleClientId = (
      await rl.question("Paste Google Client ID (or press Enter to set later): ")
    ).trim();
    const googleClientSecret = googleClientId
      ? (await rl.question("Paste Google Client Secret: ")).trim()
      : "";

    if (googleClientId && googleClientSecret) {
      putSecret("GOOGLE_CLIENT_ID", googleClientId);
      putSecret("GOOGLE_CLIENT_SECRET", googleClientSecret);
    } else {
      console.log("\nSkipped Google secrets for now. Run these when ready:");
      console.log("  npx wrangler secret put GOOGLE_CLIENT_ID");
      console.log("  npx wrangler secret put GOOGLE_CLIENT_SECRET");
    }

    console.log("\n=== Setup Complete ===");
    console.log(`Private read-only calendar URL (keep secret!):\n  ${workerUrl}/v/${viewToken}`);
    console.log(`\nClaude.ai / Gemini MCP connector URL:\n  ${workerUrl}/mcp\n`);
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error("\nSetup failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
