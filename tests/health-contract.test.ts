import { expect, test } from "vitest";
import { safeSchedule } from "@/lib/paper-report/status";
import { paper_health, unix } from "../e2e/paper-case";
test("untrusted coverage cannot report negative failures",()=>{
  expect(safeSchedule({...paper_health,coverage:[{days:7,due:1,verified:1,outside:null,failed:-1} as never]},unix(0))).toBeNull();
});
