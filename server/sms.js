// Sends the login code by SMS. With SMS_MODE=console (the default) no SMS is sent: the code is written
// to the server log and to data/sms-outbox.log, for testing on one machine.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

async function sendSms(phone, text, dataDir) {
  const mode = process.env.SMS_MODE || "console";
  if (mode === "console") {
    const line = `${new Date().toISOString()} til ${phone}: ${text}\n`;
    console.log("[SMS] " + line.trim());
    fs.appendFileSync(path.join(dataDir, "sms-outbox.log"), line, { mode: 0o600 });
    return;
  }
  // A real provider (e.g. via its HTTP API) goes here. Keep the API key in an environment variable.
  throw new Error(`SMS_MODE "${mode}" er ikke sat op. Tilføj en SMS-udbyder i sms.js.`);
}

module.exports = { sendSms };
