import { spawnSync } from "node:child_process";
for(const file of ["phase2","phase5","phase6","phase7","pose-album","packing","integrity","phase3-upgrade","document-guard","manual-expense-splits","manual-members","admin-foundation","demo-trip","feedback","admin-platform-upgrade"]){
  const result=spawnSync(process.execPath,["supabase/tests/"+file+".mjs"],{stdio:"inherit"});
  if(result.status!==0)process.exit(result.status??1);
}
const result=spawnSync(process.execPath,["supabase/learning/generate-local-types.mjs","--check"],{stdio:"inherit"});
process.exit(result.status??1);
