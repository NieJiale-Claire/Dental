import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import vm from 'node:vm';
import {ROOT} from '../server/db.mjs';
test('native mini-program page declarations and request contract',()=>{
 const config=JSON.parse(readFileSync(resolve(ROOT,'miniprogram/app.json'),'utf8'));
 assert.equal(config.pages.length,6);
 for(const page of config.pages){assert.ok(existsSync(resolve(ROOT,'miniprogram',page+'.wxml')));assert.equal(typeof JSON.parse(readFileSync(resolve(ROOT,'miniprogram',page+'.json'),'utf8')).usingComponents,'object');new vm.Script(readFileSync(resolve(ROOT,'miniprogram',page+'.js'),'utf8'));}
 new vm.Script(readFileSync(resolve(ROOT,'miniprogram/utils/api.js'),'utf8'));
 const code=readFileSync(resolve(ROOT,'miniprogram/utils/api.js'),'utf8');assert.ok(code.includes('Authorization'));assert.ok(code.includes('request_id'));
});
