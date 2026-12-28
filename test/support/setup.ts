import { beforeEach } from "vitest";
import { newDatabase } from "./database.ts";

// Every test starts with the database a new installation has.
beforeEach(() => newDatabase());
