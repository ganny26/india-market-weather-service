import pkg from "./package.json" with { type: "json" };

export const version = process.env.DEPLOYMENT_VERSION || pkg.version;
