import { readFileSync } from "node:fs";
import { parseMarketIndex, marketInstallTarget } from "file:///C:/Users/LL/AppData/Local/Programs/DeepSeek%20Harness/resources/app/dsh/node_modules/@deepseek-ai/dsh-plugin-market-index/lib/index.js";
const doc = JSON.parse(readFileSync("C:/Users/LL/Documents/deepseek-harness/default-workspace/publish-repo/dsh-emotion-physio/index.json", "utf8"));
const m = parseMarketIndex(doc, "https://raw.githubusercontent.com/ACGN-leilei/dsh-emotion-physio/main/index.json");
console.log("VALID. plugins:", m.plugins.length, "| name:", m.plugins[0].name, "| version:", m.plugins[0].versions[0].version);
console.log("install target:", JSON.stringify(marketInstallTarget("dsh-emotion-physio", m.plugins[0].versions[0])));