import { createServer } from "node:http";
import { once } from "node:events";
import { parseArgs } from "node:util";
import next from "next";

const { values } = parseArgs({
  options: {
    port: { type: "string", short: "p", default: process.env.PORT ?? "3000" },
    hostname: { type: "string", short: "H", default: "127.0.0.1" },
  },
});
const { hostname } = values;
if (!/^\d+$/.test(values.port)) throw new Error("Expected a valid TCP port");
process.env.LABFLOW_SOCKET_SERVER = "1";
const server = createServer();
function warming(_req, res) {
  res.writeHead(503, { "Retry-After": "2" });
  res.end("Starting LabFlow Web");
}
server.on("request", warming);
server.listen(Number(values.port), hostname);
await once(server, "listening");
const { port } = server.address();
const origin = `http://${hostname.includes(":") ? `[${hostname}]` : hostname}:${port}`;
if (process.send && values.port === "0") process.env.APP_ORIGIN = origin;

const app = next({ dev: false, hostname, port });
try {
  await app.prepare();
} catch (error) {
  server.close();
  throw error;
}
const handle = app.getRequestHandler();
server.off("request", warming);
server.on("request", (req, res) => {
  // Overwrite even if the external client supplied this private header.
  req.headers["x-labflow-peer"] = req.socket.remoteAddress ?? "";
  handle(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});
console.log(`LabFlow Web listening on ${origin}`);
process.send?.({ origin });
async function stop() {
  server.close();
  server.closeAllConnections();
  await app.close();
}
process.once("disconnect", stop);
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
