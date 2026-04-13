import chalk from "chalk";
import boxen from "boxen";
import Table from "cli-table3";
import type { RoastResult } from "./roaster.js";

function scoreBar(score: number): string {
  const filled = Math.round(score);
  const empty = 10 - filled;
  const color = score <= 3 ? chalk.red : score <= 6 ? chalk.yellow : chalk.green;
  return color("█".repeat(filled)) + chalk.gray("░".repeat(empty)) + ` ${score}/10`;
}

function scoreEmoji(score: number): string {
  if (score <= 2) return "💀";
  if (score <= 4) return "🗑️";
  if (score <= 6) return "😬";
  if (score <= 8) return "👍";
  return "🏆";
}

function titleArt(title: string, score: number): string {
  const emoji = scoreEmoji(score);
  return boxen(
    `${emoji}  ${chalk.bold.red(title)}  ${emoji}\n\n${chalk.white("Overall: ")}${scoreBar(score)}`,
    {
      padding: 1,
      margin: { top: 1, bottom: 0, left: 0, right: 0 },
      borderStyle: "double",
      borderColor: score <= 3 ? "red" : score <= 6 ? "yellow" : "green",
      title: "ROAST-MY-REPO",
      titleAlignment: "center",
    },
  );
}

export function displayRoast(roast: RoastResult): void {
  // Title and score
  console.log(titleArt(roast.title, roast.overall_score));

  // Verdict
  console.log(
    boxen(chalk.italic.yellow(roast.verdict), {
      padding: { top: 0, bottom: 0, left: 1, right: 1 },
      margin: { top: 1, bottom: 0, left: 0, right: 0 },
      borderStyle: "round",
      borderColor: "yellow",
    }),
  );

  // Main roast
  console.log("");
  console.log(chalk.bold("  THE ROAST"));
  console.log(chalk.gray("  ─────────────────────────────────────────"));
  const roastLines = roast.roast.split("\n");
  for (const line of roastLines) {
    console.log(`  ${chalk.white(line)}`);
  }
  console.log("");

  // Category scores table
  const table = new Table({
    head: [
      chalk.bold("Category"),
      chalk.bold("Score"),
      chalk.bold("Verdict"),
    ],
    style: { head: [], border: ["gray"] },
    colWidths: [18, 20, 50],
    wordWrap: true,
  });

  for (const cat of roast.categories) {
    table.push([
      chalk.cyan(cat.name),
      scoreBar(cat.score),
      chalk.white(cat.comment),
    ]);
  }

  console.log(table.toString());

  // Highlights
  if (roast.highlights.length > 0) {
    console.log("");
    console.log(chalk.bold("  🔥 HIGHLIGHT REEL"));
    console.log(chalk.gray("  ─────────────────────────────────────────"));
    for (const h of roast.highlights) {
      console.log(`  ${chalk.red("•")} ${chalk.white(h)}`);
    }
  }

  // Worst offense
  console.log("");
  console.log(
    boxen(
      `${chalk.bold.red("WORST OFFENSE")}\n\n${chalk.white(roast.worst_offense)}`,
      {
        padding: 1,
        margin: { top: 0, bottom: 0, left: 0, right: 0 },
        borderStyle: "round",
        borderColor: "red",
      },
    ),
  );

  // Advice
  console.log(
    boxen(
      `${chalk.bold.green("FREE ADVICE")}\n\n${chalk.white(roast.advice)}`,
      {
        padding: 1,
        margin: { top: 1, bottom: 1, left: 0, right: 0 },
        borderStyle: "round",
        borderColor: "green",
      },
    ),
  );

  // Share CTA
  console.log(
    chalk.gray(
      "  Share your roast! Screenshot this and post to X with #roastmyrepo",
    ),
  );
  console.log(
    chalk.gray(
      "  Enjoyed it? ") + chalk.yellow("★ Star us: ") + chalk.cyan("https://github.com/AdelElo13/roast-my-repo"),
  );
  console.log("");
}
