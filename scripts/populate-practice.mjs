import {createApplication} from '../server/main.mjs';
import {enhanceScenario} from '../server/scenario.mjs';
const app=createApplication({databasePath:process.env.DATABASE_PATH});
try{console.log(JSON.stringify(enhanceScenario(app.store,app.service)));}finally{app.store.close();}
