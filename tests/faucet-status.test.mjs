import {test} from 'node:test';
import assert from 'node:assert/strict';
import {faucetStatus,faucetWait} from '../src/faucet-status.js';
test('faucet cooldown uses chain time and is ready at its exact boundary',async()=>{
 const contract={nextFaucetAt:async()=>4600n};let timestamp=1000;
 const rpc={getBlock:async()=>({timestamp})};
 assert.deepEqual(await faucetStatus(rpc,contract,'wallet'),{availableAt:4600,remaining:3600});
 timestamp=4599;assert.equal((await faucetStatus(rpc,contract,'wallet')).remaining,1);
 timestamp=4600;assert.equal((await faucetStatus(rpc,contract,'wallet')).remaining,0);
 timestamp=4700;assert.equal((await faucetStatus(rpc,contract,'wallet')).remaining,0);
});
test('a first-time wallet has no cooldown and missing chain time does not allow a blind mint',async()=>{
 assert.equal((await faucetStatus({getBlock:async()=>({timestamp:1000})},{nextFaucetAt:async()=>0n},'wallet')).remaining,0);
 await assert.rejects(faucetStatus({getBlock:async()=>null},{nextFaucetAt:async()=>0n},'wallet'),/Unable to read/);
});
test('cooldown labels do not round down into an early retry',()=>{
 assert.equal(faucetWait(61),'2 min');assert.equal(faucetWait(60),'1 min');assert.equal(faucetWait(1),'1 sec');
});
