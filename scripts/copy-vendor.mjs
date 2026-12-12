import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const root = process.cwd();
const destDir = join(root, "public", "vendor");
mkdirSync(destDir, { recursive: true });
const copies = [
  [join(root, "node_modules", "heic2any", "dist", "heic2any.js"), "heic2any.js"],
  [join(root, "node_modules", "utif", "UTIF.js"), "UTIF.js"],
  [join(root, "node_modules", "pako", "dist", "pako.min.js"), "pako.min.js"],
];
for (const [from, name] of copies) {
  copyFileSync(from, join(destDir, name));
  console.log(`Copied ${name} to public/vendor`);
}
