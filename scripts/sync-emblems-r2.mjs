#!/usr/bin/env node
// Mirror the seven current MLBB emblem-set icons into the shared R2 asset bucket.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sources = {
  common: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEg4N1c-73ef9Xw3L43pGQe-FGg42g9X3YAXR6mRoTXtf0oC407EO6yswfncG5DyMyha-QxyVKT0xA_wLuwyLr_SbUZYHgqxZ06dHbOqB5bE8vpP5z3FI9KiH5DUTNhZCTiN6zn4HQr2MWtgmj4DS8i-K-DuZWFLcnMn5-u7QPYiKkSYTMMfEenjFs0lT7um/s1850/common-emblem.png",
  tank: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjYHOhLFeOPEkxNFBPhSH_3LL9UBkYUAeIQE9jZeX7WzkQIXAckIo3oewQ_FHAtQ9H685mttzEXFfZVSTZUBZjQvgnBHCR1MzZZtyfR-8nFH5znBmovEbD5RSVuVP2siX-pTCWct6rGwbuoLVp-fPDYdaC3i5IommqC8K0sdMWY9FZgY8jtUOHtyfSLOlhW/s931/tank-emblem.png",
  assassin: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgLn8xXZ6-qQyecOm6_25RFkb7PJUEDA_kVw-dnoPyWBVCC9hCoY0OW0kmirI8LW5JsHlEBqY8qmzAMvjbf8W7IJiB1EMCF_gmflNipmiY6cJnx8TEDQnT5ERZKdBr4IRyoCjU1PkpFBkAotB2vY0Xb1VdlRr1HCs_TU-v0Zmbg8hvASUUhz2TAHK4rTAcQ/s932/assassin-emblem.png",
  mage: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjMozqkxT1tlyrc5lJC9SKmb9vyfXczGJNApMEyLb8snler7FZ-rC9MVT13rLLMSUrd6PizgmdTCp61RXhdvC1Yj2GHNovd7l54yF8DhDgTWZye4UrePgtidQj0bO2G20bihRD3itvBv8SIySiZF5OZocrMmNNJgjhuxGesbfX8GQYkxzzi8jYSO-8PjsDU/s914/mage-emblem.png",
  fighter: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgfcseguU1FcGOn50tz3GkP_FODrq2qHr4k-Xgk2-jcO4NrhkHaTyjs_StHUGEThdlJJBvFzstHQXsE7bZfjBknYvKR8twCVUizfBJJ7XvmSKBnDWEUC5AXVW27crVadgujQFueoqA40qfFhpDHd4NwZvgPOwGiL6P-e38MqY3AIA8vVj8rjqSPRYiKwS2s/s934/fighter-emblem.png",
  support: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjxLRKrshEB8ElmEfiirAJA3HifoT_2QqcypyXwO3GVAwlMlQmVFyAtl9LizGK5_dKMEs4FU2f0zqEGlgB3RxJOS81YahUUjYDJH44_aoHTceQdRligGnFsrjOGQw4WoVoNUR3f8O_bxaAhRfYGfKJfJ9U0t5VJ1DKpXd0v0ngWUjZj0bDjGsyC87Qeu1Qp/s934/support-emblem.png",
  marksman: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhQqRgOkInIexCKZ2MgH7TFeRhqFafxhnYSfkub-C6HocFwsIJ13eiXejDz9MqDOlxgkY8MavnTVAp73M0hMk2QWSRwFm1SqfOoN3m0vwfdZiT2-L-rZBjZTkOD3dOJ6o8hSaqPRU7mapRD1x82u20qQlo0R9n8pKizNP16mCByuXZhNeqEoXUDVlp9yv97/s1816/marksman-emblem.png",
};
const allowedHost = "blogger.googleusercontent.com";
const wrangler = path.join(root, "node_modules/wrangler/bin/wrangler.js");
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "society-emblems-r2-"));
const report = [];

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wrangler, ...args], {
      cwd: root, shell: false, windowsHide: true,
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" }, stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error(output.slice(-1000))));
  });
}

try {
  for (const [name, source] of Object.entries(sources)) {
    const response = await fetch(source, { signal: AbortSignal.timeout(30000) });
    const finalUrl = new URL(response.url);
    const contentType = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
    if (!response.ok || finalUrl.hostname !== allowedHost || !contentType.startsWith("image/")) {
      throw new Error(`${name}: fonte recusada (HTTP ${response.status}, ${contentType}, ${finalUrl.hostname})`);
    }
    const optimized = await sharp(Buffer.from(await response.arrayBuffer()), { failOn: "error" })
      .rotate().resize({ width: 256, height: 256, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 88, effort: 5 }).toBuffer();
    const file = path.join(scratch, `${name}.webp`);
    await fs.writeFile(file, optimized);
    await run(["r2", "object", "put", `mlbb-society/assets/emblems/${name}.webp`, "--file", file,
      "--remote", "--content-type", "image/webp", "--cache-control", "public, max-age=31536000, immutable"]);
    report.push({ name, key: `assets/emblems/${name}.webp`, source: "Novazenn MLBB emblem asset collection", bytes: optimized.length, status: "uploaded" });
    console.log(`ok ${name}.webp ${optimized.length} bytes`);
  }
} finally {
  await fs.rm(scratch, { recursive: true, force: true });
}
await fs.mkdir(path.join(root, "reports"), { recursive: true });
await fs.writeFile(path.join(root, "reports/emblem-r2-sync.json"), JSON.stringify({ checkedAt: new Date().toISOString(), files: report }, null, 2) + "\n");
