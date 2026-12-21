#!/usr/bin/env node
// @trustmodel/a2a-edge-init — scaffolds an A2A edge function wrapping a
// customer's agent fleet. Interactive by default; non-interactive via
// --target=<…> --framework=<…> --dir=<…> --agent-name=<…> for CI.
//
// Templates live alongside the compiled CLI under ../templates/.

import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import process from "node:process";
import prompts from "prompts";

type Target = "local" | "vercel" | "cloudflare" | "lambda" | "gcp";
type Framework = "langchain-http" | "raw-http" | "crewai" | "kairos" | "custom";

interface ScaffoldConfig {
  target: Target;
  framework: Framework;
  dir: string;
  agentName: string;
}

const TARGETS: { value: Target; title: string; description: string }[] = [
  { value: "local", title: "Local (Node + Express)", description: "Run with `npm run dev` on your laptop." },
  { value: "vercel", title: "Vercel", description: "Serverless Node functions under api/." },
  { value: "cloudflare", title: "Cloudflare Workers", description: "Fetch-API handler; deploys via wrangler." },
  { value: "lambda", title: "AWS Lambda", description: "Express under serverless-http; API Gateway v2." },
  { value: "gcp", title: "GCP Cloud Run", description: "Containerised Express; deploys via gcloud." },
];

const FRAMEWORKS: { value: Framework; title: string }[] = [
  { value: "langchain-http", title: "LangChain (HTTP endpoint, e.g. langserve)" },
  { value: "raw-http", title: "Raw HTTP (generic — one POST, one JSON body)" },
  { value: "crewai", title: "CrewAI (TODO — generates a stub)" },
  { value: "kairos", title: "Kairos Domain Harness (TODO — generates a stub)" },
  { value: "custom", title: "Custom (fill in onTask yourself)" },
];

async function main(): Promise<void> {
  const flagConfig = parseFlags(process.argv.slice(2));
  const config = flagConfig ?? (await promptForConfig());
  if (!config) {
    console.error("Cancelled.");
    process.exit(1);
  }

  const destDir = path.resolve(process.cwd(), config.dir);
  await scaffold(config, destDir);

  console.log(`\n✓ Scaffolded ${config.target}/${config.framework} template at ${destDir}\n`);
  printNextSteps(config, destDir);
}

function parseFlags(argv: string[]): ScaffoldConfig | null {
  const flags: Record<string, string> = {};
  for (const arg of argv) {
    if (!arg.startsWith("--")) continue;
    const eq = arg.indexOf("=");
    if (eq < 0) continue;
    flags[arg.slice(2, eq)] = arg.slice(eq + 1);
  }
  const target = flags["target"] as Target | undefined;
  const framework = (flags["framework"] as Framework | undefined) ?? "langchain-http";
  const dir = flags["dir"];
  const agentName = flags["agent-name"];
  if (!target || !dir || !agentName) return null;
  if (!TARGETS.find((t) => t.value === target)) {
    throw new Error(`unknown --target=${target}`);
  }
  if (!FRAMEWORKS.find((f) => f.value === framework)) {
    throw new Error(`unknown --framework=${framework}`);
  }
  return { target, framework, dir, agentName };
}

async function promptForConfig(): Promise<ScaffoldConfig | null> {
  const answers = await prompts(
    [
      {
        type: "select",
        name: "target",
        message: "Deploy target",
        choices: TARGETS,
      },
      {
        type: "select",
        name: "framework",
        message: "Agent framework",
        choices: FRAMEWORKS,
      },
      {
        type: "text",
        name: "dir",
        message: "Destination directory",
        initial: "./my-a2a-edge",
      },
      {
        type: "text",
        name: "agentName",
        message: "Agent name (shown on the agent card)",
        initial: (_prev, values: Record<string, unknown>) => {
          const dirValue = typeof values.dir === "string" ? values.dir : "my-a2a-edge";
          return path.basename(dirValue.replace(/\/+$/, ""));
        },
      },
    ],
    {
      onCancel: () => {
        /* let main() bail */
      },
    },
  );
  if (!answers.target || !answers.framework || !answers.dir || !answers.agentName) {
    return null;
  }
  return answers as ScaffoldConfig;
}

async function scaffold(config: ScaffoldConfig, destDir: string): Promise<void> {
  const templatesRoot = resolveTemplatesRoot();
  const templateDir = path.join(templatesRoot, config.target);
  await mkdir(destDir, { recursive: true });
  await cp(templateDir, destDir, { recursive: true });
  await applyInterpolations(config, destDir);
  await applyOnTaskSnippet(config, destDir, templatesRoot);
}

function resolveTemplatesRoot(): string {
  // dist/cli.js → <pkg>/dist/cli.js; templates/ sits beside dist/ in the
  // published tarball (see package.json "files").
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "templates");
}

async function applyInterpolations(config: ScaffoldConfig, destDir: string): Promise<void> {
  const files = await filesToInterpolate(config.target, destDir);
  for (const file of files) {
    const before = await readFile(file, "utf8");
    const after = before
      .replaceAll("__AGENT_NAME__", config.agentName)
      .replaceAll("__PACKAGE_NAME__", toPackageName(config.agentName))
      .replaceAll("__FRAMEWORK__", config.framework);
    if (after !== before) await writeFile(file, after);
  }
}

function toPackageName(agentName: string): string {
  return agentName
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "a2a-edge";
}

async function filesToInterpolate(target: Target, destDir: string): Promise<string[]> {
  const bySrc: Record<Target, string[]> = {
    local: ["server.ts", "package.json", "README.md"],
    vercel: ["api/[...a2a].ts", "package.json", "README.md"],
    cloudflare: ["src/worker.ts", "package.json", "wrangler.toml", "README.md"],
    lambda: ["src/handler.ts", "package.json", "template.yaml", "README.md"],
    gcp: ["server.ts", "package.json", "Dockerfile", "README.md"],
  };
  return (bySrc[target] ?? []).map((rel) => path.join(destDir, rel));
}

async function applyOnTaskSnippet(
  config: ScaffoldConfig,
  destDir: string,
  templatesRoot: string,
): Promise<void> {
  const snippetPath = path.join(templatesRoot, "_frameworks", `${config.framework}.ts.snippet`);
  let snippet: string;
  try {
    snippet = await readFile(snippetPath, "utf8");
  } catch {
    return; // framework stub not yet written → leave the template's default.
  }
  const targetFileByTarget: Record<Target, string> = {
    local: "server.ts",
    vercel: "api/[...a2a].ts",
    cloudflare: "src/worker.ts",
    lambda: "src/handler.ts",
    gcp: "server.ts",
  };
  const targetFile = path.join(destDir, targetFileByTarget[config.target]);
  const original = await readFile(targetFile, "utf8");
  const next = original.replace(
    /\/\/ __ONTASK_START__[\s\S]*?\/\/ __ONTASK_END__/m,
    snippet.trim(),
  );
  if (next !== original) await writeFile(targetFile, next);
}

function printNextSteps(config: ScaffoldConfig, destDir: string): void {
  const rel = path.relative(process.cwd(), destDir) || ".";
  console.log("Next steps:");
  console.log(`  cd ${rel}`);
  console.log(`  npm install`);
  switch (config.target) {
    case "local":
      console.log(`  export TRUSTMODEL_WEBHOOK_URL=... TRUSTMODEL_CONNECTION_ID=... TRUSTMODEL_WEBHOOK_SECRET=...`);
      console.log(`  npm run dev`);
      break;
    case "vercel":
      console.log(`  vercel env add TRUSTMODEL_CONNECTION_ID`);
      console.log(`  vercel deploy`);
      break;
    case "cloudflare":
      console.log(`  wrangler secret put TRUSTMODEL_CONNECTION_ID`);
      console.log(`  wrangler deploy`);
      break;
    case "lambda":
      console.log(`  sam build && sam deploy --guided`);
      break;
    case "gcp":
      console.log(`  gcloud run deploy ${toPackageName(config.agentName)} --source=. --region=us-central1 --allow-unauthenticated`);
      break;
  }
  console.log(`\nSee ${rel}/README.md for details.`);
}

main().catch((err) => {
  console.error("trustmodel-a2a-edge-init:", err instanceof Error ? err.message : err);
  process.exit(1);
});
