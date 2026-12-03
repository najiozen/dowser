import cron from "node-cron";
import { prisma } from "@dowser/db";
import { config } from "./config";
import { enqueue, JOBS, type JobName } from "./jobs";
import { logAi } from "./log";

async function heartbeat() {
  await prisma.accountHealth.update({ where: { id: "linkedin" }, data: { aiHeartbeat: new Date() } }).catch(() => {});
}

async function main() {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    console.error("ANTHROPIC_API_KEY (veya CLAUDE_CODE_OAUTH_TOKEN) tanımlı değil. AI servisi çalışamaz.");
  }
  await prisma.accountHealth.upsert({ where: { id: "linkedin" }, update: {}, create: { id: "linkedin" } });
  await heartbeat();
  setInterval(heartbeat, 30_000);

  for (const name of Object.keys(JOBS) as JobName[]) {
    cron.schedule(config.cron[name], () => void enqueue(name), { timezone: config.timezone });
    console.log(`⏱  ${JOBS[name].label}: "${config.cron[name]}"`);
  }
  await logAi("OK", "AI servisi başladı");
}

process.on("SIGTERM", async () => {
  await prisma.$disconnect();
  process.exit(0);
});

main();
