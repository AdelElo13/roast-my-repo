import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type { RepoAnalysis } from "./analyzer.js";

export interface RoastResult {
  title: string;
  overall_score: number;
  verdict: string;
  roast: string;
  categories: Array<{
    name: string;
    score: number;
    comment: string;
  }>;
  highlights: string[];
  worst_offense: string;
  advice: string;
}

const SYSTEM_PROMPT = `You are the world's most savage code reviewer. You've seen thousands of repos and you're tired of everyone's terrible code. You roast repos with brutal honesty, dark humor, and devastating one-liners.

Your roast MUST be:
- Genuinely funny (not just mean — actually witty)
- Based on REAL issues from the analysis data (don't make stuff up)
- Technically accurate (your burns should be correct)
- Memorable and quotable (people screenshot and share these)

Think: if Gordon Ramsay reviewed code instead of food.

You MUST respond with valid JSON matching this exact structure:
{
  "title": "A devastating 3-5 word title for this roast (like a headline)",
  "overall_score": <number 0-10, be harsh — 7+ is genuinely good code>,
  "verdict": "One brutal sentence summary",
  "roast": "2-3 paragraphs of pure devastating roast. Be specific about what's wrong. Reference actual files and patterns from the analysis. Make it funny.",
  "categories": [
    {"name": "Code Quality", "score": <0-10>, "comment": "One savage line"},
    {"name": "Architecture", "score": <0-10>, "comment": "One savage line"},
    {"name": "Testing", "score": <0-10>, "comment": "One savage line"},
    {"name": "Documentation", "score": <0-10>, "comment": "One savage line"},
    {"name": "DevOps", "score": <0-10>, "comment": "One savage line"},
    {"name": "Dependencies", "score": <0-10>, "comment": "One savage line"}
  ],
  "highlights": ["3-4 of the funniest specific observations"],
  "worst_offense": "The single worst thing about this repo, described devastatingly",
  "advice": "One actually useful piece of advice, delivered backhanded"
}

IMPORTANT: Return ONLY valid JSON, no markdown code fences, no extra text.`;

function buildUserPrompt(analysis: RepoAnalysis): string {
  const snippetBlock = analysis.codeSnippets.length > 0
    ? `\n\nCODE SAMPLES:\n${analysis.codeSnippets.join("\n\n")}`
    : "";

  return `Roast this GitHub repo: ${analysis.name}

REPO STATS:
- Language: ${analysis.language}
- Files: ${analysis.totalFiles} (${analysis.totalLines} lines of code)
- Average file size: ${analysis.averageFileSize} lines
- Deepest directory nesting: ${analysis.deepestNesting} levels
- Largest files: ${analysis.largestFiles.map((f) => `${f.path} (${f.lines} lines)`).join(", ")}

FILE BREAKDOWN:
${Object.entries(analysis.filesByExtension)
  .sort(([, a], [, b]) => b - a)
  .slice(0, 10)
  .map(([ext, count]) => `  ${ext}: ${count} files`)
  .join("\n")}

QUALITY SIGNALS:
- README: ${analysis.hasReadme ? `Yes (${analysis.readmeLength} chars)` : "NO README"}
- Tests: ${analysis.hasTests ? `${analysis.testFileCount} test files` : "NO TESTS"}
- CI/CD: ${analysis.hasCI ? analysis.ciTool : "NONE"}
- Linter: ${analysis.hasLinter ? "Yes" : "No"}
- Type checking: ${analysis.hasTypeChecking ? "Yes" : "No"}
- Lock file: ${analysis.hasLockFile ? "Yes" : "No"}
- Docker: ${analysis.hasDockerfile ? "Yes" : "No"}
- .env file committed: ${analysis.hasDotEnv ? "YES (yikes)" : "No"}

DEPENDENCIES: ${analysis.packageCount} production, ${analysis.devDependencyCount} dev

CODE SMELLS:
- TODOs/FIXMEs/HACKs: ${analysis.todoCount}
- console.log statements: ${analysis.consoleLogCount}

GIT HISTORY:
- Commits: ${analysis.commitCount}
- Last commit: ${analysis.lastCommitDate}
- Top committers: ${analysis.topCommitters.map((c) => `${c.name} (${c.count})`).join(", ") || "unknown"}
${snippetBlock}

Now destroy this repo. Be specific, be funny, be devastating.`;
}

function parseRoastResponse(text: string): RoastResult {
  // Try direct parse
  try {
    return JSON.parse(text) as RoastResult;
  } catch {}

  // Try extracting JSON from markdown code block
  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    try {
      return JSON.parse(codeBlockMatch[1]) as RoastResult;
    } catch {}
  }

  // Try extracting any JSON object
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    return JSON.parse(jsonMatch[0]) as RoastResult;
  }

  throw new Error("Failed to parse roast response");
}

async function roastWithAnthropic(analysis: RepoAnalysis): Promise<RoastResult> {
  const client = new Anthropic();
  const response = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 2000,
    messages: [{ role: "user", content: buildUserPrompt(analysis) }],
    system: SYSTEM_PROMPT,
  });

  const text = response.content[0].type === "text" ? response.content[0].text : "";
  return parseRoastResponse(text);
}

async function roastWithOpenAI(analysis: RepoAnalysis): Promise<RoastResult> {
  const client = new OpenAI();
  const response = await client.chat.completions.create({
    model: "gpt-5.4",
    max_completion_tokens: 2000,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: buildUserPrompt(analysis) },
    ],
  });

  const text = response.choices[0]?.message?.content || "";
  return parseRoastResponse(text);
}

async function detectOllamaModel(): Promise<string> {
  if (process.env.OLLAMA_MODEL) return process.env.OLLAMA_MODEL;

  const ollamaUrl = process.env.OLLAMA_HOST || "http://localhost:11434";
  try {
    const res = await fetch(`${ollamaUrl}/api/tags`);
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    const models = (data.models || []).map((m) => m.name);

    // Prefer larger/cloud models for better roast quality
    const preferred = [
      "kimi-k2.5:cloud", "minimax-m2.5:cloud", "qwen3.5:397b-cloud",
      "llama3.1:8b", "llama3:8b", "mistral:latest", "gemma2:latest",
      "llama3.2:3b", "llama3.2:latest",
    ];
    for (const p of preferred) {
      if (models.includes(p)) return p;
    }
    // Fall back to any non-embed, non-cloud model
    const local = models.find((m) => !m.includes("embed") && !m.includes("cloud"));
    if (local) return local;
  } catch {}
  return "llama3.2:3b";
}

async function roastWithOllama(analysis: RepoAnalysis): Promise<RoastResult> {
  const ollamaUrl = process.env.OLLAMA_HOST || "http://localhost:11434";
  const model = await detectOllamaModel();

  const maxRetries = 2;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(`${ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: buildUserPrompt(analysis) },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`Ollama request failed: ${response.status}`);
    }

    const data = (await response.json()) as { message?: { content?: string } };
    const text = data.message?.content || "";

    try {
      return parseRoastResponse(text);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxRetries) continue;
    }
  }

  throw lastError || new Error("Failed to generate roast");
}

export type Provider = "anthropic" | "openai" | "ollama";

export function detectProvider(): Provider {
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.OPENAI_API_KEY) return "openai";
  return "ollama";
}

export async function roastRepo(analysis: RepoAnalysis, provider?: Provider): Promise<RoastResult> {
  const p = provider || detectProvider();

  if (p === "anthropic") return roastWithAnthropic(analysis);
  if (p === "openai") return roastWithOpenAI(analysis);
  return roastWithOllama(analysis);
}
