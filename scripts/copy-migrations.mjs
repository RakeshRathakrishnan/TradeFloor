import fs from "node:fs";

fs.mkdirSync("dist-server/migrations", { recursive: true });
for (const file of fs.readdirSync("server/migrations")) {
  if (!file.endsWith(".sql")) continue;
  fs.copyFileSync(`server/migrations/${file}`, `dist-server/migrations/${file}`);
}
