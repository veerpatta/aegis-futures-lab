// Offline only. PGlite is supplied externally and never ships in the app.
const {PGlite}=require("@electric-sql/pglite");
const {runOnce}=require("./maintenance.ts");
const fs=require("node:fs"), assert=require("node:assert/strict");
async function prove(){
 const db=new PGlite(), read=name=>fs.readFileSync("ops/staged/"+name+".sql","utf8");
 await db.exec(`create schema aegis_private;create role anonymous;create role authenticated;
 create table aegis_private.scheduler_control(singleton boolean,mode text,build text,active_from timestamptz,active_until timestamptz);
 create table aegis_private.scheduler_watch(singleton boolean,checked timestamptz,incident jsonb);
 create table aegis_private.scheduler_attempt(id int,build text);
 create table aegis_private.scheduler_health(id int,slot timestamptz,started timestamptz,finished timestamptz,state text,stage text,verified boolean,receipt jsonb);
 insert into aegis_private.scheduler_control values(true,'paused',repeat('a',40),null,null);
 insert into aegis_private.scheduler_watch values(true,now()-interval '20 minutes','{"private":"hidden"}');
 insert into aegis_private.scheduler_attempt values(1,repeat('a',40));
 insert into aegis_private.scheduler_health values(1,now()-interval '20 minutes',now()-interval '20 minutes',now()-interval '18 minutes','committed','private',true,
 '{"forward":true,"lab":"ok","backlog":0,"components":[],"before":5,"dataAsOf":10,"requiredThrough":10,"private":"hidden"}');`);
 await db.exec(read("paper-health"));
 for(const role of ["anonymous","authenticated"]){
  await db.exec("set role "+role);
  const row=(await db.query("select summary from public.paper_health")).rows[0].summary;
  assert(row.paused && row.incident && !JSON.stringify(row).includes("hidden"));
  assert.deepEqual(row.observations.map(x=>x.verified),[1,1]);
  await assert.rejects(db.query("select * from aegis_private.scheduler_control"));
  await assert.rejects(db.query("delete from public.paper_health"));
  await db.exec("reset role");
 }
 await db.exec(read("rollback-paper-health"));
 await assert.rejects(db.query("select * from public.paper_health"));
 await db.exec(read("research-receipts"));
 const slot=Date.parse("2026-12-29T06:50:00Z")/1000;
 const p={slot,job:"training",expires:slot+600,build:"a".repeat(40)};
 let now=slot+3, counter=0;
 const atomic=fn=>db.transaction(tx=>fn({query:(s,v)=>s.includes("clock_timestamp")?Promise.resolve({rows:[{t:now}]}):tx.query(s,v)}));
 const good=async()=>{counter++;return {digest:"d".repeat(64),observations:11,cutoff:slot}};
 assert.equal(await runOnce(p,atomic,good),"denied");
 await db.query("insert into aegis_private.research_permit values('training',$1,$2,$3,true)",[slot,p.expires,p.build]);
 await assert.rejects(runOnce(p,atomic,async()=>{throw Error("crash")}));
 await assert.rejects(runOnce(p,atomic,async()=>{now=p.expires;return good()}));
 assert.equal(await runOnce(p,atomic,good),"expired");
 now=slot+4;counter=0;
 const results=await Promise.all([runOnce(p,atomic,good),runOnce(p,atomic,good)]);
 assert.deepEqual(results.sort(),["completed","duplicate"]);
 assert.equal(await runOnce(p,atomic,good),"duplicate");
 assert.equal(counter,1);assert.equal((await db.query("select * from aegis_private.research_receipt")).rows.length,1);
 console.log("PASS isolated PostgreSQL · public projection, denial, rollback, finite permit, interruption, expiry, queued duplicates and lost acknowledgement");
 await db.close();
}
prove().catch(e=>{console.error(e.message);process.exitCode=1});
