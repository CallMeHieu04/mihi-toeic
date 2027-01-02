const fs=require('node:fs/promises');
const path=require('node:path');
const {gzip,gunzip}=require('node:zlib');
const {promisify}=require('node:util');
const {PGlite}=require('@electric-sql/pglite');
const {schema}=require('./database');
const {vnDate}=require('../public/study');

// Fixed list, dependency order. Sessions and temporary recovery links expire independently.
const tables=['mihi_users','mihi_imports','mihi_daily_actions','mihi_social','mihi_friends',
  'mihi_sets','mihi_book','mihi_drafts','mihi_errors','mihi_reviews','mihi_content',
  'mihi_question_edits','mihi_reports','mihi_ai_usage','mihi_push_config','mihi_devices','mihi_telegram','mihi_backup_codes'];
async function restore(bytes,target){
  const snapshot=JSON.parse(await promisify(gunzip)(bytes));
  if(![1,2,3,4].includes(snapshot.format)) throw Error('Unsupported backup');
  await target.exec(schema);
  await target.transaction(async tx=>{
    for(const name of tables){
      const absent=(snapshot.format===1 && ['mihi_push_config','mihi_devices'].includes(name)) ||
        (snapshot.format<3 && name==='mihi_telegram') ||
        (snapshot.format<4 && name==='mihi_backup_codes');
      const rows=absent ? [] : snapshot.data[name];
      if(!Array.isArray(rows)) throw Error('Missing table '+name);
      const existing=await tx.query('SELECT 1 FROM '+name+' LIMIT 1');
      if(existing.rows.length) throw Error('Restore requires an empty database');
      if(rows.length) await tx.query('INSERT INTO '+name+' SELECT * FROM jsonb_populate_recordset(NULL::'+name+',$1::jsonb)',[JSON.stringify(rows)]);
      const count=await tx.query('SELECT count(*)::int AS n FROM '+name);
      if(count.rows[0].n!==rows.length) throw Error('Restore failed for '+name);
    }
  });
  return snapshot.created;
}
async function verify(bytes,db){
  // Reuse the existing engine on small hosts. Isolate the entire restore
  // in temporary tables and roll back the DDL before releasing the connection.
  if(db) return db.transaction(async tx=>{
    await tx.query('SAVEPOINT verify_backup');
    await tx.query('SET LOCAL search_path TO pg_temp');
    const created=await restore(bytes,{
      exec:async sql=>{
        const ddl=sql.replaceAll('CREATE TABLE IF NOT EXISTS','CREATE TEMP TABLE');
        if(tx.exec) await tx.exec(ddl);
        else await tx.query(ddl);
      },
      transaction:work=>work(tx)
    });
    await tx.query('ROLLBACK TO SAVEPOINT verify_backup');
    return created;
  });
  const target=new PGlite('memory://');
  try {return await restore(bytes,target);} finally {await target.close();}
}
function manager(dir){
  const folder=path.join(dir,'backups');
  let running=null;
  async function files(){
    await fs.mkdir(folder,{recursive:true,mode:0o700});
    return (await fs.readdir(folder)).filter(f=>/^mihi-\d{4}-\d\d-\d\d-\d+\.json\.gz$/.test(f)).sort().reverse();
  }
  async function status(){
    const names=await files();
    return {count:names.length,latest:names.length?Number(names[0].split('-').at(-1).split('.')[0]):null,running:!!running};
  }
  async function create(db,force,offline){
    const now=Date.now(),current=await status();
    if(!force && current.latest && vnDate(current.latest)===vnDate(now)) return;
    const data=await db.transaction(async tx=>{
      const snapshot={};
      // Read all relations in one statement for a consistent PostgreSQL snapshot.
      const preUpgrade=offline && !(await tx.query("SELECT to_regclass('mihi_telegram') AS name")).rows[0].name;
      const sql=tables.map(t=>preUpgrade && t==='mihi_telegram' ? "'[]'::jsonb AS mihi_telegram" : `(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM ${t} r) AS ${t}`);
      const result=await tx.query('SELECT '+sql.join(','));
      for(const name of tables) snapshot[name]=result.rows[0][name];
      return snapshot;
    });
    const bytes=await promisify(gzip)(JSON.stringify({format:4,created:now,data}));
    const file=path.join(folder,'mihi-'+vnDate(now)+'-'+now+'.json.gz');
    const temp=file+'.tmp';
    try {
      await fs.writeFile(temp,bytes,{mode:0o600});
      await verify(await fs.readFile(temp),offline ? null : db);
      await fs.rename(temp,file);
    } catch(error) {
      await fs.unlink(temp).catch(err=>{
        if(err.code!=='ENOENT') console.warn('Không thể dọn tệp sao lưu tạm.');
      });
      throw error;
    }
    // Retain the most recent verified snapshot for each of the last seven backup days.
    const kept=new Set();
    for(const name of await files()){
      const date=name.slice(5,15);
      if(kept.has(date)||kept.size>=7) await fs.unlink(path.join(folder,name));
      else kept.add(date);
    }
  }
  function run(db,force=false,offline=false){
    if(!running) running=create(db,force,offline).finally(()=>{running=null;});
    return running;
  }
  async function latest(){
    const [name]=await files();
    if(!name) return null;
    return {name,bytes:await fs.readFile(path.join(folder,name))};
  }
  return {run,status,latest};
}
module.exports={manager,restore,verify};
