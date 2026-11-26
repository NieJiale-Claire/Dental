import {readFileSync,existsSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {Store,ROOT,definitions,schema} from '../server/db.mjs';
import {forms} from '../server/forms.mjs';
import assert from 'node:assert/strict';
const read=p=>readFileSync(resolve(ROOT,p),'utf8');
assert.equal(definitions.length,46);assert.equal(new Set(definitions.map(x=>x.用例编号)).size,46);assert.ok(!definitions.find(x=>x.用例编号==='UC36'));
assert.equal(schema.length,36);assert.equal(schema.reduce((n,t)=>n+t.columns.length,0),219);
const s=new Store(':memory:');
for(const table of schema){const actual=s.all(`PRAGMA table_info("${table.name}")`);assert.deepEqual(actual.map(c=>c.name),table.columns.map(c=>c.列名));}
const extensionColumns=['care_plans','care_confirmations'].reduce((n,t)=>n+s.all('PRAGMA table_info('+t+')').length,0);
assert.equal(s.all('PRAGMA foreign_key_check').length,0);s.close();
const sourceHash=createHash('sha256').update(readFileSync(resolve(ROOT,'docs/source/design-20261030.docx'))).digest('hex');
const manifest=JSON.parse(read('docs/design/conversion-manifest.json'));assert.equal(sourceHash,manifest.source_sha256);
const md=read('docs/design/系统分析与设计说明书.md'),images=[...md.matchAll(/!\[[^\]]*\]\((assets\/[^)]+)\)/g)];assert.equal(images.length,338);for(const img of images)assert.ok(existsSync(resolve(ROOT,'docs/design',img[1])));
for(const d of definitions){assert.ok(forms[d.用例编号]);for(const k of ['执行者','前置条件','后置条件','基本路径','扩展路径','业务规则'])assert.ok(d[k]);}
const spec=read('specs/001-adc-course-system/spec.md');for(const d of definitions)assert.ok(spec.includes(d.用例编号));
const entry=JSON.parse(read('miniprogram/app.json'));for(const page of entry.pages)for(const ext of ['js','wxml','json'])assert.ok(existsSync(resolve(ROOT,'miniprogram',page+'.'+ext)));
assert.ok(!read('server/service.mjs').includes('localStorage'));assert.ok(!read('web/app.mjs').includes('eval('));
const report={date:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),source_sha256:sourceHash,usecases:49,coreUsecases:46,extensionUsecases:3,businessTables:38,coreBusinessColumns:schema.reduce((n,t)=>n+t.columns.length,0),businessColumns:schema.reduce((n,t)=>n+t.columns.length,0)+extensionColumns,mdImageReferences:images.length,mdMissingImages:0,nativeMiniPages:entry.pages.length,schemaMatches:true,foreignKeyCheck:'pass'};
mkdirSync(resolve(ROOT,'artifacts'),{recursive:true});writeFileSync(resolve(ROOT,'artifacts/structural-verification.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
