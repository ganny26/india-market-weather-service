import { createSchema, createYoga } from "graphql-yoga";
import {
  weather,
  stock,
  metalRate,
  fail,
  type Exchange,
} from "../providers.js";
import { version } from "../version.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { LRUCache } from "lru-cache";

const schema = createSchema({
  typeDefs: `
 enum Exchange { NSE BSE }
 type Query {
 version:String!
 goldRate:MetalRate
 silverRate:MetalRate
 currentWeather(city:String!):Weather
 stockDetails(symbol:String!,exchange:Exchange=NSE):Stock
 multipleStocks(symbols:[String!]!,exchange:Exchange=NSE):[Stock]
 }
 type MetalRate { symbol:String! currency:String! pricePerGram:Float! updatedAt:String! }
 type Weather { city:String! country:String! temperature:Float! feelsLike:Float humidity:Int windSpeed:Float condition:String latitude:Float longitude:Float updatedAt:String! }
 type Stock { symbol:String! companyName:String exchange:Exchange! currency:String! currentPrice:Float! previousClose:Float open:Float dayHigh:Float dayLow:Float change:Float changePercent:Float volume:Float marketStatus:String updatedAt:String! }`,
  resolvers: {
    Query: {
      version: () => version,
      goldRate: () => metalRate("XAU"),
      silverRate: () => metalRate("XAG"),
      currentWeather: (_, a) => weather(a.city),
      stockDetails: (_, a) => stock(a.symbol, a.exchange ?? "NSE"),
      multipleStocks: (
        _,
        { symbols, exchange }: { symbols: string[]; exchange?: Exchange },
      ) => {
        if (!symbols.length || symbols.length > 10)
          fail("Request 1 to 10 stocks");
        return symbols.map((s) => stock(s, exchange ?? "NSE"));
      },
    },
  },
});
export const yoga = createYoga({
  schema,
  graphiql: {
    defaultQuery:
      '{ version currentWeather(city:"Chennai"){temperature condition updatedAt} stockDetails(symbol:"TCS"){currentPrice currency updatedAt} }',
  },
});
const counts = new LRUCache<string, number>({ max: 5000, ttl: 60000 });
export default function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader("X-API-Version", version);
  const path = req.url?.split("?")[0];
  if (path === "/health" || path === "/api/health") {
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify({ status: "ok", version }));
  }
  const ip = String(
    process.env.VERCEL
      ? (req.headers["x-vercel-forwarded-for"] ??
          req.headers["x-forwarded-for"])
      : req.socket.remoteAddress,
  );
  const count = counts.get(ip) ?? 0;
  if (count >= Number(process.env.RATE_LIMIT ?? 60)) {
    res.statusCode = 429;
    return res.end("Rate limit exceeded");
  }
  counts.set(ip, count + 1, { noUpdateTTL: true });
  req.url = req.url?.replace(/^\/(api|v1)\/graphql/, "/graphql");
  return yoga(req, res);
}
