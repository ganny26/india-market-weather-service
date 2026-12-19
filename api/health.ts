import type { IncomingMessage, ServerResponse } from "node:http";
import pkg from "../package.json" with { type: "json" };

export default function health(_: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ status: "ok", version: pkg.version }));
}
