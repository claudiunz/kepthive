import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

// Connects lazily on the first query, so builds don't need a database.
export const db = drizzle(process.env.DATABASE_URL ?? "", { schema });
