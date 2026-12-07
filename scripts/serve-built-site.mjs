#!/usr/bin/env node

import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const host = process.env.HOST || "127.0.0.1";
const port = Number.parseInt(process.env.PORT || "0", 10);
const siteRoot = path.resolve(process.env.SITE_DIR || "site");

if (!fs.existsSync(siteRoot) || !fs.statSync(siteRoot).isDirectory()) {
  console.error(`Built site directory is missing: ${siteRoot}`);
  process.exit(1);
}

const contentTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".gif", "image/gif"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".md", "text/markdown; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".map", "application/json; charset=utf-8"],
  [".mp4", "video/mp4"],
  [".png", "image/png"],
  [".svg", "image/svg+xml; charset=utf-8"],
  [".txt", "text/plain; charset=utf-8"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
]);

const server = http.createServer((request, response) => {
  if (!request.url || !["GET", "HEAD"].includes(request.method || "")) {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, `http://${host}`).pathname);
  } catch {
    response.writeHead(400);
    response.end("Bad request");
    return;
  }

  const relativePath = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
  let filePath = path.resolve(siteRoot, `.${relativePath}`);
  if (filePath !== siteRoot && !filePath.startsWith(`${siteRoot}${path.sep}`)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  const stat = fs.statSync(filePath);
  const contentType = contentTypes.get(path.extname(filePath).toLowerCase()) || "application/octet-stream";
  const headers = {
    "Cache-Control": "no-store",
    "Content-Length": stat.size,
    "Content-Type": contentType,
  };
  let range;
  if (contentType === "video/mp4") {
    headers["Accept-Ranges"] = "bytes";
    const requested = request.method === "GET" && !request.headers["if-range"]
      && /^bytes=(\d*)-(\d*)$/i.exec(request.headers.range || "");
    if (requested && (requested[1] || requested[2])) {
      const [, first, last] = requested;
      const start = first ? Number(first) : Math.max(0, stat.size - Number(last));
      const end = first && last ? Math.min(Number(last), stat.size - 1) : stat.size - 1;
      if (start > end) {
        response.writeHead(416, { ...headers, "Content-Length": 0, "Content-Range": `bytes */${stat.size}` });
        response.end();
        return;
      }
      range = { start, end };
      headers["Content-Length"] = end - start + 1;
      headers["Content-Range"] = `bytes ${start}-${end}/${stat.size}`;
    }
  }
  response.writeHead(range ? 206 : 200, headers);
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  const stream = fs.createReadStream(filePath, range);
  response.on("close", () => stream.destroy());
  stream.on("error", error => response.destroy(error));
  stream.pipe(response);
});

server.listen(port, host, () => {
  const address = server.address();
  const activePort = typeof address === "object" && address ? address.port : port;
  console.log(JSON.stringify({ ready: true, url: `http://${host}:${activePort}/` }));
});

const stop = () => server.close(() => process.exit(0));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
