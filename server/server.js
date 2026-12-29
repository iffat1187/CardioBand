import { createCardioBandServer } from "./app.js";

const port = Number(process.env.PORT ?? 5000);
// Loopback only. There is no login yet, so other computers must not reach this.
const host = "127.0.0.1";

const { httpServer } = createCardioBandServer();
httpServer.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${port} is already in use. Stop the other program or set PORT.`
      : error.message,
  );
  process.exit(1);
});
httpServer.listen(port, host, () => {
  console.log(`CardioBand server listening on http://${host}:${port}`);
});
