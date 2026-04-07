import { execFileSync, execSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync, rmSync } from "node:fs";
import { join, extname, basename } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

export interface RepoAnalysis {
  name: string;
  url: string;
  language: string;
  totalFiles: number;
  totalLines: number;
  filesByExtension: Record<string, number>;
  largestFiles: Array<{ path: string; lines: number }>;
  hasReadme: boolean;
  readmeLength: number;
  hasTests: boolean;
  testFileCount: number;
  hasCI: boolean;
  ciTool: string | null;
  hasLinter: boolean;
  hasTypeChecking: boolean;
  hasDotEnv: boolean;
  hasLockFile: boolean;
  packageCount: number;
  devDependencyCount: number;
  hasDockerfile: boolean;
  commitCount: number;
  lastCommitDate: string;
  topCommitters: Array<{ name: string; count: number }>;
  averageFileSize: number;
  deepestNesting: number;
  todoCount: number;
  consoleLogCount: number;
  codeSnippets: string[];
}

const IGNORE_DIRS = new Set([
  "node_modules", ".git", "dist", "build", ".next", "__pycache__",
  "venv", ".venv", "vendor", "target", ".cache", "coverage",
  ".turbo", ".nuxt", ".output", "out",
]);

const CODE_EXTENSIONS = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".py", ".go", ".rs", ".java",
  ".rb", ".php", ".swift", ".kt", ".c", ".cpp", ".h", ".cs",
  ".vue", ".svelte", ".astro", ".html", ".css", ".scss",
]);

function walkFiles(dir: string, maxDepth = 10, depth = 0): string[] {
  if (depth > maxDepth) return [];
  const files: string[] = [];
  try {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") && entry.name !== ".github") continue;
      if (IGNORE_DIRS.has(entry.name)) continue;
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...walkFiles(fullPath, maxDepth, depth + 1));
      } else {
        files.push(fullPath);
      }
    }
  } catch {}
  return files;
}

function countLines(filePath: string): number {
  try {
    return readFileSync(filePath, "utf-8").split("\n").length;
  } catch {
    return 0;
  }
}

function safeRead(filePath: string): string {
  try {
    return readFileSync(filePath, "utf-8");
  } catch {
    return "";
  }
}

function detectLanguage(filesByExt: Record<string, number>): string {
  const langMap: Record<string, string> = {
    ".ts": "TypeScript", ".tsx": "TypeScript", ".js": "JavaScript",
    ".jsx": "JavaScript", ".py": "Python", ".go": "Go", ".rs": "Rust",
    ".java": "Java", ".rb": "Ruby", ".php": "PHP", ".swift": "Swift",
    ".kt": "Kotlin", ".cs": "C#", ".cpp": "C++", ".c": "C",
    ".vue": "Vue", ".svelte": "Svelte",
  };
  let topExt = "";
  let topCount = 0;
  for (const [ext, count] of Object.entries(filesByExt)) {
    if (langMap[ext] && count > topCount) {
      topExt = ext;
      topCount = count;
    }
  }
  return langMap[topExt] || "Unknown";
}

function getDeepestNesting(dir: string): number {
  let max = 0;
  function walk(d: string, depth: number) {
    if (depth > 20) return;
    try {
      for (const entry of readdirSync(d, { withFileTypes: true })) {
        if (IGNORE_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
        if (entry.isDirectory()) {
          max = Math.max(max, depth + 1);
          walk(join(d, entry.name), depth + 1);
        }
      }
    } catch {}
  }
  walk(dir, 0);
  return max;
}

function grabCodeSnippets(files: string[], repoDir: string): string[] {
  const snippets: string[] = [];
  const codeFiles = files.filter((f) => CODE_EXTENSIONS.has(extname(f)));
  const step = Math.max(1, Math.floor(codeFiles.length / 8));
  for (let i = 0; i < codeFiles.length && snippets.length < 8; i += step) {
    const file = codeFiles[i];
    const content = safeRead(file);
    const lines = content.split("\n");
    const snippet = lines.slice(0, 40).join("\n");
    if (snippet.trim().length > 20) {
      const relPath = file.replace(repoDir + "/", "");
      snippets.push(`--- ${relPath} ---\n${snippet}`);
    }
  }
  return snippets;
}

/** Validate and normalize a GitHub URL or owner/repo shorthand */
function normalizeGitUrl(input: string): string {
  // owner/repo shorthand
  if (/^[\w.-]+\/[\w.-]+$/.test(input)) {
    return `https://github.com/${input}.git`;
  }
  // Full GitHub URL
  if (/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+(\.git)?$/.test(input.replace(/\/$/, ""))) {
    const cleaned = input.replace(/\/$/, "");
    return cleaned.endsWith(".git") ? cleaned : `${cleaned}.git`;
  }
  throw new Error(`Invalid repo URL: ${input}. Use https://github.com/owner/repo or owner/repo`);
}

export function cloneRepo(url: string): string {
  const cloneDir = join(tmpdir(), `roast-${randomUUID().slice(0, 8)}`);
  const gitUrl = normalizeGitUrl(url);

  // Using execFileSync to avoid shell injection — gitUrl is validated above
  execFileSync("git", ["clone", "--depth", "50", gitUrl, cloneDir], {
    timeout: 30000,
    stdio: "ignore",
  });
  return cloneDir;
}

export function analyzeRepo(repoDir: string, url: string): RepoAnalysis {
  const files = walkFiles(repoDir);

  const filesByExtension: Record<string, number> = {};
  const fileSizes: Array<{ path: string; lines: number }> = [];
  let totalLines = 0;
  let todoCount = 0;
  let consoleLogCount = 0;

  for (const file of files) {
    const ext = extname(file);
    filesByExtension[ext] = (filesByExtension[ext] || 0) + 1;

    if (CODE_EXTENSIONS.has(ext)) {
      const lines = countLines(file);
      totalLines += lines;
      const relPath = file.replace(repoDir + "/", "");
      fileSizes.push({ path: relPath, lines });

      const content = safeRead(file);
      todoCount += (content.match(/TODO|FIXME|HACK|XXX/gi) || []).length;
      consoleLogCount += (content.match(/console\.(log|warn|error|debug)/g) || []).length;
    }
  }

  fileSizes.sort((a, b) => b.lines - a.lines);

  // README
  const readmePath = files.find((f) => basename(f).toLowerCase() === "readme.md");
  const readmeContent = readmePath ? safeRead(readmePath) : "";

  // Tests
  const testFiles = files.filter(
    (f) =>
      f.includes("test") ||
      f.includes("spec") ||
      f.includes("__tests__") ||
      basename(f).startsWith("test_"),
  );

  // CI
  const hasGithubActions = existsSync(join(repoDir, ".github", "workflows"));
  const hasCircleCI = existsSync(join(repoDir, ".circleci"));
  const hasTravis = existsSync(join(repoDir, ".travis.yml"));
  const hasCI = hasGithubActions || hasCircleCI || hasTravis;
  const ciTool = hasGithubActions ? "GitHub Actions" : hasCircleCI ? "CircleCI" : hasTravis ? "Travis CI" : null;

  // Linting & types
  const hasLinter =
    existsSync(join(repoDir, ".eslintrc.js")) ||
    existsSync(join(repoDir, ".eslintrc.json")) ||
    existsSync(join(repoDir, "eslint.config.js")) ||
    existsSync(join(repoDir, "eslint.config.mjs")) ||
    existsSync(join(repoDir, ".pylintrc")) ||
    existsSync(join(repoDir, "pyproject.toml"));

  const hasTypeChecking =
    existsSync(join(repoDir, "tsconfig.json")) ||
    existsSync(join(repoDir, "pyrightconfig.json")) ||
    existsSync(join(repoDir, "mypy.ini"));

  // Package deps
  let packageCount = 0;
  let devDependencyCount = 0;
  const pkgPath = join(repoDir, "package.json");
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(safeRead(pkgPath));
      packageCount = Object.keys(pkg.dependencies || {}).length;
      devDependencyCount = Object.keys(pkg.devDependencies || {}).length;
    } catch {}
  }
  const reqPath = join(repoDir, "requirements.txt");
  if (existsSync(reqPath)) {
    packageCount = safeRead(reqPath).split("\n").filter((l) => l.trim() && !l.startsWith("#")).length;
  }

  // Git info — using execFileSync where possible, shell pipe only for shortlog
  let commitCount = 0;
  let lastCommitDate = "unknown";
  let topCommitters: Array<{ name: string; count: number }> = [];
  try {
    const logOutput = execFileSync("git", ["log", "--oneline"], { cwd: repoDir }).toString();
    commitCount = logOutput.trim().split("\n").filter(Boolean).length;

    lastCommitDate = execFileSync("git", ["log", "-1", "--format=%cr"], { cwd: repoDir })
      .toString()
      .trim();

    // shortlog needs shell pipe for head, so we parse in JS instead
    const shortlogOutput = execFileSync("git", ["shortlog", "-sn", "--no-merges"], { cwd: repoDir })
      .toString()
      .trim();
    topCommitters = shortlogOutput
      .split("\n")
      .slice(0, 5)
      .filter(Boolean)
      .map((line) => {
        const match = line.trim().match(/(\d+)\t(.+)/);
        return match ? { name: match[2], count: parseInt(match[1]) } : null;
      })
      .filter(Boolean) as Array<{ name: string; count: number }>;
  } catch {}

  const repoName = url.split("/").slice(-2).join("/").replace(".git", "");

  return {
    name: repoName,
    url,
    language: detectLanguage(filesByExtension),
    totalFiles: files.length,
    totalLines,
    filesByExtension,
    largestFiles: fileSizes.slice(0, 5),
    hasReadme: !!readmePath,
    readmeLength: readmeContent.length,
    hasTests: testFiles.length > 0,
    testFileCount: testFiles.length,
    hasCI,
    ciTool,
    hasLinter,
    hasTypeChecking,
    hasDotEnv: existsSync(join(repoDir, ".env")) || existsSync(join(repoDir, ".env.local")),
    hasLockFile:
      existsSync(join(repoDir, "package-lock.json")) ||
      existsSync(join(repoDir, "yarn.lock")) ||
      existsSync(join(repoDir, "pnpm-lock.yaml")) ||
      existsSync(join(repoDir, "bun.lockb")),
    packageCount,
    devDependencyCount,
    hasDockerfile: existsSync(join(repoDir, "Dockerfile")),
    commitCount,
    lastCommitDate,
    topCommitters,
    averageFileSize: files.length > 0 ? Math.round(totalLines / files.length) : 0,
    deepestNesting: getDeepestNesting(repoDir),
    todoCount,
    consoleLogCount,
    codeSnippets: grabCodeSnippets(files, repoDir),
  };
}

export function cleanupRepo(repoDir: string): void {
  try {
    rmSync(repoDir, { recursive: true, force: true });
  } catch {}
}
