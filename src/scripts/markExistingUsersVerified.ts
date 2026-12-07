// src/scripts/markExistingUsersVerified.ts
//
// One-off migration for the email-confirmation feature. Accounts created before
// `emailVerified` existed are treated as verified so they are not locked out.
//
//   pnpm run migrate-email-verified

try {
  process.loadEnvFile();
} catch {
  // no .env file, fall through to system env
}

import mongoose from "mongoose";
import User from "../models/User";

const MONGO_URL = process.env.DB_URL ?? process.env.MONGODB_URL;
if (!MONGO_URL) {
  console.error("DB_URL (or MONGODB_URL) env var is required");
  process.exit(1);
}

async function main() {
  await mongoose.connect(MONGO_URL as string);
  console.log("connected to DB");

  const result = await User.updateMany(
    {
      $or: [{ emailVerified: { $exists: false } }, { emailVerified: null }],
    },
    { $set: { emailVerified: true } }
  );

  console.log(`marked ${result.modifiedCount} existing user(s) as verified`);
  await mongoose.disconnect();
  console.log("done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
