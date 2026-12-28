// Load the exact packaged modules. No secrets and no upstream network.
const {createRequire}=require("node:module"), {resolve}=require("node:path"), assert=require("node:assert/strict");
const {Miniflare}=createRequire(resolve(process.env.AEGIS_PROOF_TOOLS,"package.json"))("miniflare");
(async()=>{
  for (const name of ["engine","watchdog"]) {
    for (const state of ["disabled","expired"]) {
      const config=require("../wrangler."+name+".json");
      const bindings=state==="disabled" ? {ENABLED:"false"} : {
        ENABLED:"true", CANARY_START:"2026-01-05T04:06:00Z", CANARY_END:"2026-01-05T05:46:00Z",
        ALERT_MODE:"workers-logs"
      };
      const mf=new Miniflare({modules:true,scriptPath:"scheduler/"+config.main,
        compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,
        outboundService:{network:{allow:["127.0.0.1/32"]}},bindings});
      try {
        await mf.ready;
        const worker=await mf.getWorker();
        const result=await worker.scheduled({scheduledTime:Date.parse(bindings.CANARY_START||"2026-01-05T04:06:00Z")+
          (name==="engine"?0:240000), cron:config.env.scheduled.triggers.crons[1]});
        assert.equal(result.outcome,"ok");
        assert.equal(result.noRetry,true);
        console.log(JSON.stringify({name,state,...result}));
      } finally {await mf.dispose();}
    }
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
