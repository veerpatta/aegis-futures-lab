// Offline admission check for the operator. No credentials or database.
import { reserveLease } from "./lease";
import { utc, windowFor } from "./window";
import { MINUTE, intended } from "./slots";

try {
  const env = {CANARY_START:process.env.START,CANARY_END:process.env.END};
  const start = utc(env.CANARY_START);
  const bounds = windowFor(env,start,false,start);
  if (!bounds || start < Date.now() + 20 * MINUTE) throw Error("Insufficient lead time");
  const budget = reserveLease(process.env.LEASE_USAGE,bounds);
  if (utc(JSON.parse(process.env.LEASE_USAGE!).through) > Date.now()) throw Error("Future usage");
  console.log(JSON.stringify({slots:[...intended(start,bounds.end)].length,...budget}));
} catch {
  console.error("Refused. Verify UTC slots, lead time, settled usage cutoff and remaining quotas.");
  process.exitCode = 1;
}
