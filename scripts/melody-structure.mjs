// Prints the structure of content/melody-scanner.json without dumping all text.
import fs from "node:fs";
const j = JSON.parse(fs.readFileSync("content/melody-scanner.json", "utf8"));
const walk = (obj, path, out) => {
  if (typeof obj === "string") {
    out.push(`${path}: ${obj.length} chars | ${obj.slice(0, 80).replace(/\n/g, " ")}`);
    return;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => walk(v, `${path}[${i}]`, out));
    return;
  }
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) walk(v, path ? `${path}.${k}` : k, out);
  }
};
const out = [];
walk(j, "", out);
console.log(out.join("\n"));
