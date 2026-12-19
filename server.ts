import { createServer } from "node:http";
import handler from "./api/graphql.js";
createServer(handler).listen(Number(process.env.PORT ?? 4000));
