"use strict";

const fs = require("fs/promises");
const net = require("net");
const os = require("os");
const path = require("path");

const APP_GROUP_SUFFIX = "com.guidepup.tts";
const APP_GROUP =
  process.env.GUIDEPUP_APP_GROUP ||
  (process.env.DEVELOPMENT_TEAM
    ? `${process.env.DEVELOPMENT_TEAM}.${APP_GROUP_SUFFIX}`
    : APP_GROUP_SUFFIX);

const SOCKET_PATH = path.join(
  os.homedir(),
  "Library",
  "Group Containers",
  APP_GROUP,
  "s.sock",
);

module.exports = {
  command: "listen",
  describe: "Listen for macOS speech events and print raw messages",
  async handler() {
    await fs.mkdir(path.dirname(SOCKET_PATH), { recursive: true });
    await fs.unlink(SOCKET_PATH).catch(() => {});

    const server = net.createServer((socket) => {
      let data = "";
      socket.on("data", (chunk) => (data += chunk));
      socket.on("end", () => console.log(new Date().toISOString(), data));
    });

    server.listen({ path: SOCKET_PATH, writableAll: true }, () => {
      console.log(`Listening on ${SOCKET_PATH}`);
    });
  },
};
