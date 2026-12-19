# India market and weather API

Node 24, TypeScript and GraphQL Yoga. Run `npm ci`, `npm run check`, `npm test`, then `npm run dev`. Open http://localhost:4000/graphql for GraphiQL. Docker users can run `docker compose up --build`.

Use /v1/graphql for the stable API or /graphql for the current version. GET /health reports liveness and package version independently of providers. Release with semantic Git tags matching package.json. Use npm version patch, minor or major, then push main and the tag. Vercel uses api/ functions and vercel.json.

```graphql
{
  version
  currentWeather(city:"Chennai") { city temperature condition humidity windSpeed updatedAt }
  stockDetails(symbol:"RELIANCE", exchange:BSE) { currentPrice currency updatedAt }
  multipleStocks(symbols:["TCS","INFY","NIFTY 50","SENSEX"]) { symbol exchange changePercent currentPrice }
}
```

Open-Meteo supplies current estimates in °C and km/h for the first Indian geocoding match. See [Open-Meteo](https://open-meteo.com/) and [GeoNames](https://www.geonames.org/). Quotes use the unofficial Yahoo Finance chart endpoint. Use bare symbols, up to ten per list. NSE is the default. Indices select their own exchange. Quotes can be delayed or unavailable. Check updatedAt (UTC), nullable fields and GraphQL errors. Verify provider licenses before commercial use.

Optional environment variables PORT (4000 locally) and RATE_LIMIT (60 requests per IP per minute per instance). In-memory caches last 300 seconds for weather and 30 seconds for stocks. Limits and caches are local to each warm instance.
