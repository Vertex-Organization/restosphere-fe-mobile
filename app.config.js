const { readFileSync } = require("node:fs");
const { join } = require("node:path");

module.exports = ({ config }) => {
  if (process.env.NODE_ENV !== "development") return config;

  try {
    const localDevApiUrl = readFileSync(join(__dirname, ".local", "expo-api-url"), "utf8").trim();
    if (localDevApiUrl) {
      return { ...config, extra: { ...config.extra, localDevApiUrl } };
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return config;
};
