import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url));
function docker(args){const r=spawnSync('docker',args,{cwd:root,encoding:'utf8',timeout:60000,maxBuffer:1024*1024});assert.equal(r.status,0,r.stderr||String(r.error));return r.stdout.trim();}
const id=docker(['compose','ps','-q','app']),meta=JSON.parse(docker(['inspect',id]))[0];assert.equal(meta.Config.Labels['com.docker.compose.project'],'try');
const name='adc-docker-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sqlite',inside='/data/'+name;
docker(['compose','exec','-T','app','node','--input-type=module','-e',"import {DatabaseSync,backup} from 'node:sqlite';const d=new DatabaseSync('/data/adc.sqlite',{readOnly:true});await backup(d,process.argv[1]);d.close();",inside]);
mkdirSync(resolve(root,'data/backups'),{recursive:true});const target=resolve(root,'data/backups',name);docker(['compose','cp','app:'+inside,target]);
const db=new DatabaseSync(target,{readOnly:true});try{assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);console.log(JSON.stringify({backup:target,source:'Docker live SQLite backup',integrity:'ok',foreignKeys:'pass'}));}finally{db.close();}
