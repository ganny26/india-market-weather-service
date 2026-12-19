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
  const mock = vi
    .fn()
    .mockResolvedValueOnce(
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
  const r = await query(
    '{multipleStocks(symbols:["TCS","!"],exchange:BSE){changePercent}}',
  );
  expect(mock.mock.calls[0][0]).toContain("TCS.BO");
  expect(r.data.multipleStocks).toEqual([{ changePercent: 10 }, null]);
});
