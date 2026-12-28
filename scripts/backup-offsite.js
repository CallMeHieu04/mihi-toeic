// Run on a trusted computer, independently of the web service.
const path=require('node:path');
const {Client}=require('pg');
const {manager}=require('../lib/backups');
async function main(){
  if(!process.env.DATABASE_URL || !process.env.MIHI_BACKUP_DIR) throw Error('configuration');
  const store=manager(path.resolve(process.env.MIHI_BACKUP_DIR));
  const client=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:15000});
  await client.connect();
  try {
    await store.run({transaction:async work=>{
      await client.query('BEGIN READ ONLY');
      try {return await work(client);}
      finally {await client.query('ROLLBACK');}
    }},false,true);
    console.log('Đã kiểm tra bản sao trên máy riêng.',await store.status());
  } finally {await client.end();}
}
main().catch(err=>{
  console.error('Không sao lưu được. Kiểm tra DATABASE_URL, MIHI_BACKUP_DIR và kết nối PostgreSQL.',err.code||'');
  process.exitCode=1;
});
