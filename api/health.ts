import type { IncomingMessage, ServerResponse } from "node:http";
import { version } from "../version.js";

export default function health(_: IncomingMessage, res: ServerResponse) {
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ status: "ok", version }));
}
