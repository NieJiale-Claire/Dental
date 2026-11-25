import {createApplication} from '../server/main.mjs';
import {reconcilePractice} from '../server/practice-reconciliation.mjs';
import {auditReconciliation} from '../server/reconciliation-audit.mjs';
const app=createApplication({databasePath:process.env.DATABASE_PATH,seedDemo:false});
try{console.log(JSON.stringify({import:reconcilePractice(app.store,app.service),audit:auditReconciliation(app.store,app.service)}));}finally{app.store.close();}
