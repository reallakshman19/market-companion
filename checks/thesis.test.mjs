import test from 'node:test';
import assert from 'node:assert/strict';
import { configuredResearch } from '../desk/server/reasoningConfig.mjs';
import { validateResponse,model } from '../desk/server/thesis.mjs';
import { readFileSync,existsSync } from 'node:fs';
test('AI requires opt-in and a self-contained worker configuration',()=>{
 assert.equal(configuredResearch({}),'verified');
 const app=configuredResearch({MARKET_AI_MODE:'thesis'});
 assert.equal(app.reasoningApi.model,model);
 assert.match(app.reasoningApi.identity,/^[a-f0-9]{64}$/);
 const manifest=JSON.parse(readFileSync(new URL('../engine/thesis/manifest.json',import.meta.url)));
 assert.ok(Object.values(manifest).every(v=>/^[a-f0-9]{64}$/.test(v)));
 for(const f of ['setup_ai.bat','run_ai.bat','engine/thesis/prepare_cpu.py','engine/thesis/embedding.py','engine/thesis/requirements.txt'])assert.ok(existsSync(new URL('../'+f,import.meta.url)));
});
test('issuer, model and disclosure references bind each review',()=>{
 const t={id:'test',fields:{Evidence:'12',Driver:'ABCD',Risk:'ABCD',Price:'ABCD',Decision:'ABC'}};
 const answer={Evidence:'1',Driver:'A',Risk:'B',Price:'B',Decision:'C',upside:'',downside:''};
 const record={id:t.id,model,answer};
 assert.deepEqual(validateResponse(t,record),answer);
 for(const bad of [{id:'other'},{model:'other'},{answer:{...answer,Evidence:'3'}},{answer:{...answer,Decision:'unknown'}}])assert.throws(()=>validateResponse(t,{...record,...bad}));
});
