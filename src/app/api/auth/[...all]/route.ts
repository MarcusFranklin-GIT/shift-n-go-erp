import { getAuth } from "@/server/auth/auth";

/** better-auth's endpoints (sign in, sign out). Public: it checks and rate limits itself. */
const handle = (request: Request) => getAuth().handler(request);

export { handle as GET, handle as POST };
