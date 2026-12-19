# India market and weather API

Node 24, TypeScript and GraphQL Yoga. Run `npm ci`, `npm run check`, `npm test`, then `npm run dev`. Open http://localhost:4000/graphql for GraphiQL. Docker users can run `docker compose up --build`.

Use /v1/graphql for the stable API or /graphql for the current version. GET /health reports liveness and the deployed version independently of providers.

```graphql
{
  version
  goldRate { symbol currency pricePerGram updatedAt }
  silverRate { symbol currency pricePerGram updatedAt }
  currentWeather(city:"Chennai") { city temperature condition humidity windSpeed updatedAt }
  stockDetails(symbol:"RELIANCE", exchange:BSE) { currentPrice currency updatedAt }
  multipleStocks(symbols:["TCS","INFY","NIFTY 50","SENSEX"]) { symbol exchange changePercent currentPrice }
}
```

Open-Meteo supplies current estimates in °C and km/h for the first Indian geocoding match. See [Open-Meteo](https://open-meteo.com/) and [GeoNames](https://www.geonames.org/). Quotes use the unofficial Yahoo Finance chart endpoint. Use bare symbols, up to ten per list. NSE is the default. Indices select their own exchange. Quotes can be delayed or unavailable. Check updatedAt (UTC), nullable fields and GraphQL errors. Verify provider licenses before commercial use.

Optional environment variables PORT (4000 locally) and RATE_LIMIT (60 requests per IP per minute per instance). In-memory caches last 300 seconds for weather and 30 seconds for stocks. Limits and caches are local to each warm instance.

## Precious metals and stock latency

Gold (XAU) and silver (XAG) use [Gold API](https://gold-api.com/) INR spot quotes cached for 30 seconds. The service divides the troy ounce price by 31.1034768 and rounds to two decimal places per gram. Local retail prices can differ due to purity, premiums, making charges and taxes.

Valid stock requests wait 15 seconds before cache lookup, plus any provider time. Batch symbols wait concurrently. GraphQL returns a combined response when all fields finish, so request metals separately for a faster response. Allow more than 15 seconds in stock clients.

## Production deployments

GitHub Actions checks TypeScript and runs tests on PRs. Pushes to main and manual runs on main deploy to the existing Vercel project after tests pass. Set VERCEL_TOKEN in repository Actions secrets with access to the project team. Keep Vercel Git auto-deploy off to avoid duplicate deployments.

Each run adds build metadata to the package version, for example `1.0.0+gh.123456.1.abc1234567`. The fields identify the run ID, attempt and short commit. The version appears in Vercel metadata, the workflow summary, /health, the GraphQL version query and X-API-Version. Local runs default to the package version.

The workflow checks both production endpoints after deployment and creates a matching Git tag prefixed with v on success. A failed check requires inspection because production may already have changed. To redeploy, run Test and deploy on main. To restore previous code, revert the change on main. Each attempt receives a new version.
