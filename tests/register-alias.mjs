import { registerHooks } from "node:module";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import nextEnv from "@next/env";
import ts from "typescript";

const root = path.resolve(import.meta.dirname, "..");
nextEnv.loadEnvConfig(root);

function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function resolveLocal(targetPath) {
  const candidates = [
    targetPath,
    `${targetPath}.ts`,
    `${targetPath}.tsx`,
    path.join(targetPath, "index.ts"),
    path.join(targetPath, "index.tsx"),
  ];
  for (const c of candidates) {
    if (isFile(c)) return pathToFileURL(c).href;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") {
      return nextResolve("next/server.js", context);
    }
    if (specifier === "next/headers") {
      return {
        shortCircuit: true,
        url: pathToFileURL(path.join(import.meta.dirname, "next-headers-shim.mjs")).href,
      };
    }
    if (specifier === "server-only") {
      return {
        shortCircuit: true,
        url: pathToFileURL(path.join(import.meta.dirname, "server-only-shim.mjs")).href,
      };
    }
    if (specifier.startsWith("@/")) {
      const url = resolveLocal(path.join(root, specifier.slice(2)));
      if (url) return { shortCircuit: true, url };
    }
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const url = resolveLocal(path.resolve(parentDir, specifier));
      if (url) return { shortCircuit: true, url };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith("file:") && (url.endsWith(".ts") || url.endsWith(".tsx")) && !url.includes("/node_modules/")) {
      const filePath = fileURLToPath(url);
      const source = readFileSync(filePath, "utf8");
      const transpiled = ts.transpileModule(source, {
        fileName: filePath,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
        },
      });
      return {
        shortCircuit: true,
        format: "module",
        source: transpiled.outputText,
      };
    }
    return nextLoad(url, context);
  },
});
