import { readdir, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";

const packageRoot = resolve("packages/ecosystem-runtime");
const sourceRoot = join(packageRoot, "src");
const violations = [];

async function collect(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collect(path));
    else if (entry.isFile() && entry.name.endsWith(".ts") && !path.includes(sep + "__tests__" + sep)) files.push(path);
  }
  return files;
}

const manifest = JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8"));
if (Object.keys(manifest.dependencies ?? {}).length || Object.keys(manifest.optionalDependencies ?? {}).length) {
  violations.push("Runtime dependencies are not permitted.");
}

const importPattern = /\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\bimport\s+["']([^"']+)["']/g;
const forbiddenRuntimeApi = /\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|window|document|process|globalThis|setTimeout|setInterval|setImmediate|console)\b|\bDate\.now\s*\(|\bMath\.random\s*\(|\bcrypto\.randomUUID\s*\(/g;

for (const file of await collect(sourceRoot)) {
  const source = await readFile(file, "utf8");
  for (const match of source.matchAll(importPattern)) {
    const specifier = match[1] ?? match[2] ?? match[3];
    if (!specifier.startsWith(".")) {
      violations.push(relative(process.cwd(), file) + ' imports external module "' + specifier + '".');
      continue;
    }
    const target = resolve(dirname(file), specifier);
    const rel = relative(sourceRoot, target);
    if (rel === ".." || rel.startsWith(".." + sep)) {
      violations.push(relative(process.cwd(), file) + " imports outside the package source boundary.");
    }
  }
  if (forbiddenRuntimeApi.test(source)) {
    violations.push(relative(process.cwd(), file) + " references a forbidden runtime API.");
    forbiddenRuntimeApi.lastIndex = 0;
  }
}

if (violations.length) {
  console.error("Ecosystem Runtime architecture boundary violations:");
  for (const violation of violations) console.error("- " + violation);
  process.exitCode = 1;
} else {
  console.log("Ecosystem Runtime architecture boundary: PASS");
}
