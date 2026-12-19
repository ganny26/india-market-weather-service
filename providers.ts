import { GraphQLError } from "graphql";
import { LRUCache } from "lru-cache";
import { z } from "zod";
import limit from "p-limit";
import { pino } from "pino";

const log = pino();
const queue = limit(6);
const cache = new LRUCache<string, Promise<unknown>>({ max: 500 });
export function fail(message: string, code = "BAD_USER_INPUT"): never {
  throw new GraphQLError(message, { extensions: { code } });
}
function cached<T>(key: string, ttl: number, load: () => Promise<T>) {
  const hit = cache.get(key);
  if (hit) return hit as Promise<T>;
  if (queue.pendingCount > 40) fail("Service busy", "RATE_LIMITED");
  const pending = queue(load).catch((error) => {
    cache.delete(key);
    if (error instanceof GraphQLError) throw error;
    log.warn({ provider: key.split(":")[0] }, "Provider request failed");
    return fail("Data provider unavailable", "UPSTREAM_ERROR");
  });
  cache.set(key, pending, { ttl });
  return pending;
}
async function read(url: string) {
  for (let i = 0; i < 3; i++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(5000),
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; IndiaMarketWeather/1.0)",
        },
      });
      if (response.ok) return await response.json();
      if (response.status === 404) fail("No matching data", "NOT_FOUND");
      if (response.status < 500) break;
    } catch (e) {
      if (e instanceof GraphQLError) throw e;
    }
    if (i < 2)
      await new Promise((resolve) => setTimeout(resolve, 250 * (i + 1)));
  }
  throw Error("Provider failed");
}
const num = z.number();
const place = z.object({
  name: z.string(),
  latitude: num,
  longitude: num,
  country_code: z.string(),
});
function condition(code: number) {
  if (code <= 3)
    return ["Clear", "Mainly clear", "Partly cloudy", "Overcast"][code];
  if (code < 50) return "Fog";
  if (code < 60) return "Drizzle";
  if (code < 70) return "Rain";
  if (code < 80) return "Snow";
  if (code < 85) return "Rain showers";
  return code < 90 ? "Snow showers" : "Thunderstorm";
}
export async function weather(city: string) {
  city = city.trim();
  if (city.length < 2 || city.length > 80) fail("Enter an Indian city");
  return cached("weather:" + city.toLowerCase(), 300000, async () => {
    const geo = await read(
      "https://geocoding-api.open-meteo.com/v1/search?countryCode=IN&name=" +
        encodeURIComponent(city),
    );
    const match = z
      .array(place)
      .parse(geo.results ?? [])
      .find((p) => p.country_code === "IN");
    if (!match) fail("Indian city not found", "NOT_FOUND");
    const { name, latitude, longitude } = match;
    const data = await read(
      "https://api.open-meteo.com/v1/forecast?latitude=" +
        latitude +
        "&longitude=" +
        longitude +
        "&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&timeformat=unixtime",
    );
    const c = z
      .object({
        temperature_2m: num,
        apparent_temperature: num,
        relative_humidity_2m: num,
        wind_speed_10m: num,
        weather_code: num,
        time: num,
      })
      .parse(data.current);
    return {
      city: name,
      country: "India",
      latitude,
      longitude,
      temperature: c.temperature_2m,
      feelsLike: c.apparent_temperature,
      humidity: c.relative_humidity_2m,
      windSpeed: c.wind_speed_10m,
      condition: condition(c.weather_code),
      updatedAt: new Date(c.time * 1000).toISOString(),
    };
  });
}
export type Exchange = "NSE" | "BSE";
export async function stock(input: string, exchange: Exchange) {
  const symbol = input.trim().toUpperCase();
  const index = symbol === "NIFTY 50" || symbol === "SENSEX";
  if (index) exchange = symbol === "SENSEX" ? "BSE" : "NSE";
  if (!index && !/^[A-Z0-9&-]{1,24}$/.test(symbol))
    fail("Use a bare stock symbol");
  const ticker = index
    ? exchange === "NSE"
      ? "^NSEI"
      : "^BSESN"
    : symbol + (exchange === "NSE" ? ".NS" : ".BO");
  // Delay cache hits too. Batch entries wait concurrently outside the provider queue.
  await new Promise<void>((resolve) => setTimeout(resolve, 15_000));
  return cached("stock:" + ticker, 30000, async () => {
    const data = await read(
      "https://query2.finance.yahoo.com/v8/finance/chart/" +
        encodeURIComponent(ticker) +
        "?range=1d&interval=1d",
    );
    const result = data.chart.result?.[0];
    if (!result) fail("Symbol not found", "NOT_FOUND");
    const m = z
      .object({
        currency: z.literal("INR"),
        regularMarketPrice: num,
        regularMarketTime: num,
        chartPreviousClose: num.optional(),
      })
      .passthrough()
      .parse(result.meta);
    const previousClose = m.chartPreviousClose;
    const change =
      previousClose == null ? null : m.regularMarketPrice - previousClose;
    return {
      symbol,
      exchange,
      currency: m.currency,
      companyName: m.longName ?? m.shortName,
      currentPrice: m.regularMarketPrice,
      previousClose,
      change,
      changePercent:
        previousClose && change != null ? (change * 100) / previousClose : null,
      open: result.indicators?.quote?.[0]?.open?.[0],
      dayHigh: m.regularMarketDayHigh,
      dayLow: m.regularMarketDayLow,
      volume: m.regularMarketVolume,
      marketStatus: m.marketState,
      updatedAt: new Date(m.regularMarketTime * 1000).toISOString(),
    };
  });
}

const GRAMS_PER_TROY_OUNCE = 31.1034768;

export function metalRate(symbol: "XAU" | "XAG") {
  return cached("metal:" + symbol, 30000, async () => {
    const quote = z
      .object({
        symbol: z.literal(symbol),
        currency: z.literal("INR"),
        price: z.number().positive(),
        updatedAt: z.iso.datetime({ offset: true }),
      })
      .parse(await read("https://api.gold-api.com/price/" + symbol + "/INR"));

    return {
      symbol,
      currency: quote.currency,
      pricePerGram: Number((quote.price / GRAMS_PER_TROY_OUNCE).toFixed(2)),
      updatedAt: quote.updatedAt,
    };
  });
}
