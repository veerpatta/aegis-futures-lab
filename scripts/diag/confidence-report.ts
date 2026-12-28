import { investigate } from "@/lib/research-loop/study";
import { syntheticTape, fixturePins } from "./payoff-fixture";
console.log(JSON.stringify(investigate(syntheticTape(),fixturePins), null, 2));
