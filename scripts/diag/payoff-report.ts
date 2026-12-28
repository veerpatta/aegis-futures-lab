import { compare } from "@/lib/payoff-study/compare";
import { syntheticTape, fixturePins } from "./payoff-fixture";

// No input arguments, connections, outputs to the app or access to a final window.
const { forecastDigests, ...summary } = compare(syntheticTape(), fixturePins);
console.log(JSON.stringify(summary, null, 2));
