import { MongoMemoryReplSet } from "mongodb-memory-server";
import type { TestProject } from "vitest/node";

const ROOT = { user: "admin", pwd: "test-admin" };

declare module "vitest" {
  export interface ProvidedContext {
    /** Admin connection string of the run's replica set (auth enabled). */
    mongoUri: string;
  }
}

/** One single-node replica set for the whole run; each test file takes its own database. */
export default async function setup(project: TestProject) {
  const replSet = await MongoMemoryReplSet.create({
    binary: { version: "8.0.17" },
    replSet: {
      count: 1,
      storageEngine: "wiredTiger",
      auth: { enable: true, customRootName: ROOT.user, customRootPwd: ROOT.pwd },
    },
  });

  const uri = new URL(replSet.getUri());
  uri.username = ROOT.user;
  uri.password = ROOT.pwd;
  uri.searchParams.set("authSource", "admin");
  project.provide("mongoUri", uri.toString());

  return async () => {
    await replSet.stop();
  };
}
