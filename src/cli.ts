#!/usr/bin/env node

import chalk from "chalk";
import ora from "ora";
import { cloneRepo, analyzeRepo, cleanupRepo } from "./analyzer.js";
import { roastRepo, detectProvider } from "./roaster.js";
import { displayRoast } from "./display.js";

const BANNER = `
${chalk.red("🔥 ROAST MY REPO 🔥")}
${chalk.gray("The AI code reviewer that doesn't care about your feelings")}
`;

function printUsage(): void {
  console.log(BANNER);
  console.log(`${chalk.bold("Usage:")} npx roast-my-repo <github-url-or-owner/repo>`);
  console.log("");
  console.log(`${chalk.bold("Examples:")}`);
  console.log("  npx roast-my-repo https://github.com/facebook/react");
  console.log("  npx roast-my-repo facebook/react");
  console.log("");
  console.log(`${chalk.bold("Providers (auto-detected):")}`);
  console.log("  ANTHROPIC_API_KEY   Claude Sonnet 4.6 (Anthropic)");
  console.log("  OPENAI_API_KEY      GPT-5.4 (OpenAI)");
  console.log("  Ollama running      Local LLM (free, no key needed)");
  console.log("");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    printUsage();
    process.exit(0);
  }

  const url = args[0];
  const provider = detectProvider();

  // If no provider available, check if Ollama is actually running
  if (provider === "ollama") {
    try {
      const res = await fetch("http://localhost:11434/api/tags");
      if (!res.ok) throw new Error();
    } catch {
      console.log(BANNER);
      console.log(chalk.red("  No AI provider found!"));
      console.log("");
      console.log(chalk.white("  Option 1: Set OPENAI_API_KEY"));
      console.log(chalk.gray("    Get one at https://platform.openai.com"));
      console.log("");
      console.log(chalk.white("  Option 2: Set ANTHROPIC_API_KEY"));
      console.log(chalk.gray("    Get one at https://console.anthropic.com"));
      console.log("");
      console.log(chalk.white("  Option 3: Run Ollama locally (free)"));
      console.log(chalk.gray("    brew install ollama && ollama pull llama3.2"));
      console.log("");
      process.exit(1);
    }
  }

  console.log(BANNER);
  const providerLabel = provider === "anthropic" ? "Claude Sonnet 4.6 (Anthropic)" : provider === "openai" ? "GPT-5.4 (OpenAI)" : "Ollama (local)";
  console.log(chalk.gray(`  Using: ${providerLabel}`));
  console.log("");

  // Clone
  const spinnerClone = ora("Cloning repo...").start();
  let repoDir: string;
  try {
    repoDir = cloneRepo(url);
    spinnerClone.succeed("Repo cloned");
  } catch {
    spinnerClone.fail("Failed to clone repo");
    console.log(chalk.red(`  Could not clone: ${url}`));
    console.log(chalk.gray("  Make sure it's a valid public GitHub repo"));
    process.exit(1);
  }

  try {
    // Analyze
    const spinnerAnalyze = ora("Analyzing code (judging silently)...").start();
    const analysis = analyzeRepo(repoDir, url);
    spinnerAnalyze.succeed(
      `Analyzed ${analysis.totalFiles} files, ${analysis.totalLines} lines of ${analysis.language}`,
    );

    // Roast
    const spinnerRoast = ora("Generating roast (this might hurt)...").start();
    const roast = await roastRepo(analysis, provider);
    spinnerRoast.succeed("Roast ready");

    console.log("");

    // Display
    displayRoast(roast);
  } finally {
    cleanupRepo(repoDir);
  }
}

main().catch((err) => {
  console.error(chalk.red("Fatal error:"), err.message);
  process.exit(1);
});
