const fs=require('node:fs/promises');
const path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const {restore}=require('../lib/backups');

async function main(){
  const [, ,source,dir]=process.argv;
  if(!source||!dir) throw Error('node scripts/restore-backup.js <backup.json.gz> <new-state-directory>');
  const bytes=await fs.readFile(source);
  await fs.mkdir(dir,{mode:0o700});
  const target=new PGlite(path.resolve(dir,'postgres'));
  try {
    const created=await restore(bytes,target);
    console.log('Restored',new Date(created).toISOString());
  } finally {await target.close();}
}
main().catch(()=>{console.error('Restore failed. Use a verified backup and a new directory.');process.exitCode=1;});
