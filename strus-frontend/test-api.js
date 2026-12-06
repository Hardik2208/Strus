// Standalone manual smoke-test script (not part of the application build).
// The API base URL comes from TEST_API_URL so no backend origin is hardcoded.
const apiUrl = process.env.TEST_API_URL ?? "http://localhost:3000/api/v1";
const target = new URL(`${apiUrl}/workspaces`);

const options = {
  hostname: target.hostname,
  port: target.port || (target.protocol === "https:" ? 443 : 80),
  path: `${target.pathname}${target.search}`,
  method: "GET",
};

const http = await import(
  target.protocol === "https:" ? "node:https" : "node:http"
);

const req = http.request(options, (res) => {
  let data = "";
  res.on("data", (chunk) => (data += chunk));
  res.on("end", () => console.log("Response:", data));
});
req.on("error", (e) => console.error(e));
req.end();
