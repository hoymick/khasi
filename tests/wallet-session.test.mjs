import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {isAddress,checksum as getAddress} from '../src/social.js';
import {createWalletSession} from '../src/wallet-session.js';
const A='0x1111111111111111111111111111111111111111',B='0x2222222222222222222222222222222222222222';
class Provider extends EventEmitter{
  accounts=[];calls=[];permission=null;
  async request({method}){this.calls.push(method);if(method==='eth_accounts')return [...this.accounts];if(method==='eth_requestAccounts'){if(this.permission)await this.permission();if(!this.accounts.length)this.accounts=[A];this.emit('accountsChanged',this.accounts);return this.accounts;}throw Error('Unexpected method '+method);}
}
const session=()=>createWalletSession({isAddress,getAddress});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('disconnect and reconnect the same wallet without reload or duplicate listeners',async()=>{
 const p=new Provider(),s=session();await s.connect(p);assert.equal(s.snapshot().address,A);
 s.disconnect();assert.equal(s.snapshot().address,null);assert.equal(p.listenerCount('accountsChanged'),0);
 await s.connect(p);assert.equal(s.snapshot().address,A);assert.equal(p.listenerCount('accountsChanged'),1);
 assert.equal(p.calls.filter(x=>x==='eth_requestAccounts').length,2);
});
test('external permission revoke and reconnect are reflected immediately',async()=>{
 const p=new Provider(),s=session();await s.connect(p);p.accounts=[];p.emit('accountsChanged',[]);assert.equal(s.snapshot().address,null);
 p.accounts=[B];p.emit('accountsChanged',[B]);assert.equal(s.snapshot().address,B);
});
test('focus refresh discovers a reauthorized account without prompting or an event',async()=>{
 const p=new Provider(),s=session();await s.connect(p);p.accounts=[];await s.refresh();assert.equal(s.snapshot().address,null);
 p.accounts=[B];await s.refresh();assert.equal(s.snapshot().address,B);assert.equal(p.calls.filter(x=>x==='eth_requestAccounts').length,1);
});
test('events from an old wallet cannot clear a newly selected wallet',async()=>{
 const old=new Provider(),current=new Provider(),s=session();await s.connect(old);current.accounts=[B];await s.connect(current);
 old.emit('accountsChanged',[]);old.emit('disconnect');assert.equal(s.snapshot().address,B);assert.equal(s.snapshot().provider,current);
 assert.equal(old.listenerCount('accountsChanged'),0);
});
test('disconnect cancels an in-flight connect result',async()=>{
 const p=new Provider(),s=session();let release;const wait=new Promise(r=>release=r);p.permission=()=>wait;
 const connecting=s.connect(p);await tick();s.disconnect();release();await connecting;assert.equal(s.snapshot().provider,null);assert.equal(s.snapshot().address,null);
});
test('rapid connect clicks share one permission request',async()=>{
 const p=new Provider(),s=session();let release;p.permission=()=>new Promise(r=>release=r);
 const first=s.connect(p),second=s.connect(p);assert.equal(first,second);await tick();release();await first;
 assert.equal(p.calls.filter(x=>x==='eth_requestAccounts').length,1);
});
test('stale refresh responses cannot overwrite a newer account event',async()=>{
 const p=new Provider(),s=session();await s.connect(p);let release;const original=p.request.bind(p);
 p.request=({method})=>method==='eth_accounts'?new Promise(r=>release=r):original({method});
 const refreshing=s.refresh();p.accounts=[B];p.emit('accountsChanged',[B]);release([A]);await refreshing;assert.equal(s.snapshot().address,B);
});
test('provider reconnect recovers accounts silently after transport disconnect',async()=>{
 const p=new Provider(),s=session();await s.connect(p);p.emit('disconnect');assert.equal(s.snapshot().address,null);
 p.accounts=[B];p.emit('connect',{chainId:'0x7a0'});await tick();assert.equal(s.snapshot().address,B);
});
test('rejected permission request remains retryable',async()=>{
 const p=new Provider(),s=session();p.permission=()=>{const e=Error('Rejected');e.code=4001;throw e};
 await assert.rejects(s.connect(p));assert.equal(s.snapshot().address,null);p.permission=null;await s.connect(p);assert.equal(s.snapshot().address,A);assert.equal(p.listenerCount('accountsChanged'),1);
});

test('explicit reconnect reauthorizes a wallet with stale cached accounts',async()=>{
 const p=new Provider(),s=session();p.accounts=[A];let grants=0;p.permission=()=>{grants++};await s.connect(p);s.disconnect();await s.connect(p);assert.equal(grants,2);assert.equal(s.snapshot().address,A);
});
test('permission errors clear stale addresses and explicit connect recovers',async()=>{
 const p=new Provider(),s=session();await s.connect(p);const original=p.request.bind(p);let revoked=true;
 p.request=args=>{if(revoked&&args.method==='eth_accounts'){const e=Error('Unauthorized');e.code=4100;return Promise.reject(e)}if(args.method==='eth_requestAccounts')revoked=false;return original(args)};
 await assert.rejects(s.refresh());assert.equal(s.snapshot().address,null);await s.connect(p);assert.equal(s.snapshot().address,A);
});

test('permission repair requests only account access then reconnects',async()=>{
 const p=new Provider(),s=session();await s.connect(p);const original=p.request.bind(p);let permissions;
 p.request=args=>{if(args.method==='wallet_requestPermissions'){permissions=args.params;return Promise.resolve([{parentCapability:'eth_accounts'}])}return original(args)};
 await s.reauthorize();assert.deepEqual(permissions,[{eth_accounts:{}}]);assert.equal(s.snapshot().address,A);assert.equal(p.listenerCount('accountsChanged'),1);
});
test('unsupported permission repair falls back to standard account authorization',async()=>{
 const p=new Provider(),s=session();await s.connect(p);const original=p.request.bind(p);
 p.request=args=>{if(args.method==='wallet_requestPermissions'){const e=Error('Unsupported');e.code=4200;return Promise.reject(e)}return original(args)};
 await s.reauthorize();assert.equal(s.snapshot().address,A);
});

test('disconnect revokes the site permission, and an explicit connect asks the wallet to pick an account', async () => {
  const calls = [];
  let accounts = ['0x1111111111111111111111111111111111111111'];
  const p = { request: async ({ method }) => { calls.push(method); if (method === 'wallet_requestPermissions') { accounts = ['0x2222222222222222222222222222222222222222']; return [{}]; } if (method === 'eth_requestAccounts' || method === 'eth_accounts') return accounts; if (method === 'wallet_revokePermissions') return null; throw Object.assign(Error('no'), { code: -32601 }); }, on() {}, removeListener() {} };
  const s = createWalletSession({ isAddress: (a) => /^0x[0-9a-f]{40}$/i.test(a), getAddress: (a) => a.toLowerCase() });
  assert.equal((await s.connect(p)).address, '0x1111111111111111111111111111111111111111');
  s.disconnect();
  assert.ok(calls.includes('wallet_revokePermissions'));
  const again = await s.connect(p, { renew: true });
  assert.ok(calls.includes('wallet_requestPermissions'));
  assert.equal(again.address, '0x2222222222222222222222222222222222222222');
});

test('a wallet that never answers the account-picker request does not hang Connect', async () => {
  const p = { request: ({ method }) => method === 'wallet_requestPermissions' ? new Promise(() => {}) : Promise.resolve(['0x3333333333333333333333333333333333333333']), on() {}, removeListener() {} };
  const s = createWalletSession({ isAddress: (a) => /^0x[0-9a-f]{40}$/i.test(a), getAddress: (a) => a.toLowerCase() });
  const r = await s.connect(p, { renew: true, renewTimeout: 50 });
  assert.equal(r.address, '0x3333333333333333333333333333333333333333');
});
