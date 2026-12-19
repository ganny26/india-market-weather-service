import { test, expect, vi, afterEach } from "vitest";
import { yoga } from "./api/graphql.js";
import pkg from "./package.json" with { type: "json" };
async function query(query: string) {
  return (
    await yoga.fetch("http://localhost/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    })
  ).json();
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
test("version and partial errors", async () => {
  const r = await query(
    '{version multipleStocks(symbols:[]){symbol} stockDetails(symbol:"../"){symbol}}',
  );
  expect(r.data.version).toBe(process.env.DEPLOYMENT_VERSION || pkg.version);
  expect(r.errors).toHaveLength(2);
});
test("Indian weather", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          results: [
            { name: "Mumbai", country_code: "IN", latitude: 19, longitude: 72 },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          current: {
            temperature_2m: 29,
            apparent_temperature: 30,
            weather_code: 0,
            wind_speed_10m: 2,
            relative_humidity_2m: 70,
            time: 123,
          },
        }),
      ),
  );
  expect(
    (await query('{currentWeather(city:"Mumbai"){temperature condition}}')).data
      .currentWeather,
  ).toEqual({ temperature: 29, condition: "Clear" });
});
test("BSE and partial quote failure", async () => {
  const mock = vi.fn().mockResolvedValueOnce(
    Response.json({
      chart: {
        result: [
          {
            meta: {
              regularMarketPrice: 110,
              chartPreviousClose: 100,
              regularMarketTime: 123,
              currency: "INR",
            },
          },
        ],
      },
    }),
  );
  vi.stubGlobal("fetch", mock);
  vi.useFakeTimers();
  const pending = query(
    '{multipleStocks(symbols:["TCS","!"],exchange:BSE){changePercent}}',
  );
  await vi.advanceTimersByTimeAsync(14999);
  expect(mock).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  const r = await pending;
  expect(mock.mock.calls[0][0]).toContain("TCS.BO");
  expect(r.data.multipleStocks).toEqual([{ changePercent: 10 }, null]);
});

test("single and batch stocks share elapsed wait even on cache hits", async () => {
  vi.useFakeTimers();
  const mock = vi.fn(async () =>
    Response.json({
      chart: {
        result: [
          {
            meta: {
              regularMarketPrice: 123,
              regularMarketTime: 123,
              currency: "INR",
            },
          },
        ],
      },
    }),
  );
  vi.stubGlobal("fetch", mock);
  const request =
    '{stockDetails(symbol:"INFY"){currentPrice} multipleStocks(symbols:["INFY","WIPRO"]){currentPrice}}';
  for (const priorCalls of [0, 2]) {
    const done = vi.fn();
    const pending = query(request).then(done);
    await vi.advanceTimersByTimeAsync(14999);
    expect(done).not.toHaveBeenCalled();
    expect(mock).toHaveBeenCalledTimes(priorCalls);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledWith({
      data: {
        stockDetails: { currentPrice: 123 },
        multipleStocks: [{ currentPrice: 123 }, { currentPrice: 123 }],
      },
    });
    await pending;
    expect(mock).toHaveBeenCalledTimes(2);
  }
});

test("rejects incorrect currencies and converts INR per troy ounce to grams", async () => {
  const updatedAt = "2026-01-01T00:00:00Z";
  const mock = vi.fn(async (url: string) => {
    const gold = url.endsWith("/XAU/INR");
    return Response.json({
      symbol: gold ? "XAU" : "XAG",
      price: gold ? 311034.768 : 3110.34768,
      currency: "INR",
      updatedAt,
    });
  });
  mock.mockResolvedValueOnce(
    Response.json({ symbol: "XAU", currency: "USD", price: 3000, updatedAt }),
  );
  vi.stubGlobal("fetch", mock);
  const failed = await query("{version goldRate{pricePerGram}}");
  expect(failed.data.goldRate).toBeNull();
  expect(failed.errors[0].path).toEqual(["goldRate"]);
  expect(failed.data.version).toBeTruthy();
  const result = await query(
    "{goldRate{symbol currency pricePerGram updatedAt} silverRate{symbol currency pricePerGram updatedAt}}",
  );
  expect(result.data).toEqual({
    goldRate: {
      symbol: "XAU",
      currency: "INR",
      pricePerGram: 10000,
      updatedAt,
    },
    silverRate: {
      symbol: "XAG",
      currency: "INR",
      pricePerGram: 100,
      updatedAt,
    },
  });
});
