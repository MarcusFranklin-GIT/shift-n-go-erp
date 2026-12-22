import "server-only";

import { MongoClient, type Db } from "mongodb";

/** One client per server process (and across dev hot reloads), small pool. */
const cache = globalThis as unknown as { mongoClient?: MongoClient };

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export function getClient(): MongoClient {
  cache.mongoClient ??= new MongoClient(env("MONGODB_URI"), { maxPoolSize: 5 });
  return cache.mongoClient;
}

export function getDb(): Db {
  return getClient().db(env("MONGODB_DB"));
}
